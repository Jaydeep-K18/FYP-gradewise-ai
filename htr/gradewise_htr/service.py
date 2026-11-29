"""htr-service: CPU inference API used by the GradeWise worker.

    uvicorn gradewise_htr.service:app --host 127.0.0.1 --port 8100

POST /v1/transcribe  (multipart field "file": PDF or image)
  -> { model, calibrated, pages: [ { page, width, height, skewDeg, seconds,
        lines: [ { index, box:[yMin,xMin,yMax,xMax] (0-1000, ORIGINAL page),
                   text, meanLogprob, minProb, confidence, flags } ] } ] }

Environment:
  HTR_MODEL          model dir or hub id (default: models/current if present,
                     else microsoft/trocr-small-handwritten)
  HTR_SERVICE_TOKEN  optional shared secret expected in header X-HTR-Token
  HTR_MAX_MB         upload limit (default 25)
  HTR_QUANTIZE       1 = dynamic int8 quantisation (only if measured not to hurt CER)
  HTR_FAST_MODEL     first-pass model for the cascade (default models/small; "none" disables)
  HTR_CASCADE_THRESHOLD  re-read lines below this fast-model confidence with HTR_MODEL (default 0.8)
  HTR_ENHANCE        line-crop cleaning before reading (enhance.py): none (default) | flat | faint |
                     rules | both. Experimental: "flat" made full pages worse (E7). Each model needs a
                     calibration-<mode>.json fitted on crops cleaned the same way.
"""
from __future__ import annotations

import json
import math
import os
import threading
import time
from pathlib import Path

import cv2
import numpy as np
from fastapi import FastAPI, File, Header, HTTPException, UploadFile

from .enhance import MODES, calibration_file, clean_line
from .pages import load_pages
from .recognize import DEFAULT_MODEL, Recognizer
from .segment import segment_page

HERE = Path(__file__).resolve().parent.parent
_default = HERE / "models" / "current"
MODEL = os.environ.get("HTR_MODEL") or (str(_default) if (_default / "config.json").exists() else DEFAULT_MODEL)
TOKEN = os.environ.get("HTR_SERVICE_TOKEN", "")
QUANTIZE = os.environ.get("HTR_QUANTIZE", "0") == "1"
MAX_BYTES = int(float(os.environ.get("HTR_MAX_MB", "25")) * 1024 * 1024)
# Two-model cascade (chosen on GNHK validation): the fast model reads every line; the main model
# re-reads lines where the fast model's calibrated confidence is below the threshold, and the more
# confident reading wins. Disable with HTR_FAST_MODEL=none.
_fast_default = HERE / "models" / "small"
FAST = os.environ.get("HTR_FAST_MODEL") or (str(_fast_default) if (_fast_default / "config.json").exists() else "")
FAST = "" if FAST.lower() == "none" else FAST
CASCADE_T = float(os.environ.get("HTR_CASCADE_THRESHOLD", "0.8"))
# Off by default (E7): cleaning helped on ground-truth line crops but made full pages read through
# the segmenter significantly worse (GNHK test, 60 pages). Kept for experiments on contributor lines.
ENHANCE = os.environ.get("HTR_ENHANCE") or "none"
if ENHANCE not in MODES:
    raise SystemExit(f"HTR_ENHANCE must be one of {MODES}")

app = FastAPI(title="GradeWise htr-service", version="0.1.0")
_lock = threading.Lock()
_state: dict = {}


class Calibrator:
    """Maps recogniser signals to P(line is reliable). Fitted by calibrate.py on
    held-out human-verified lines; absent -> uncalibrated geometric-mean prob."""

    def __init__(self, model_dir: str, enhance: str = "none"):
        p = Path(model_dir) / calibration_file(enhance)
        self.cfg = json.loads(p.read_text()) if p.exists() else None

    @property
    def calibrated(self) -> bool:
        return self.cfg is not None

    @property
    def low_threshold(self) -> float:
        return float(self.cfg["lowThreshold"]) if self.cfg else 0.6

    def __call__(self, mean_lp: float, min_p: float, n_chars: int) -> float:
        if not self.cfg:
            return math.exp(mean_lp) if math.isfinite(mean_lp) else 0.0
        feats = {"mean_logprob": mean_lp, "min_prob": min_p, "log_len": math.log1p(n_chars)}
        z = self.cfg["intercept"] + sum(c * feats[f] for c, f in zip(self.cfg["coef"], self.cfg["features"]))
        return 1 / (1 + math.exp(-z))


def _get():
    if "main" not in _state:
        _state["main"] = (Recognizer(MODEL, quantize=QUANTIZE), Calibrator(MODEL, ENHANCE))
        same = FAST and Path(FAST).resolve() == Path(MODEL).resolve()
        _state["fast"] = (Recognizer(FAST, quantize=QUANTIZE), Calibrator(FAST, ENHANCE)) if FAST and not same else None
    return _state["main"], _state["fast"]


def model_version() -> str:
    (rm, _), fast = _get()
    v = f"cascade[{fast[0].version}>{rm.version}@{CASCADE_T}]" if fast else rm.version
    return v if ENHANCE == "none" else f"{v}+{ENHANCE}"


def recognise_lines(images: list) -> list[tuple[dict, float, "Calibrator", str]]:
    """(result, calibrated confidence, calibrator used, model version) per line image."""
    (rm, cm), fast = _get()
    images = [clean_line(im, ENHANCE) for im in images]
    conf = lambda cal, r: cal(r["mean_logprob"], r["min_prob"], len(r["text"]))
    if not fast:
        return [(r, conf(cm, r), cm, rm.version) for r in rm.recognize(images, batch_size=8)]
    rf, cf = fast
    out = [(r, conf(cf, r), cf, rf.version) for r in rf.recognize(images, batch_size=8)]
    need = [i for i, o in enumerate(out) if o[1] < CASCADE_T]
    if need:
        for i, r in zip(need, rm.recognize([images[i] for i in need], batch_size=8)):
            c = conf(cm, r)
            if c > out[i][1]:
                out[i] = (r, c, cm, rm.version)
    return out


def _to_original(box, skew: float, w: int, h: int) -> list[int]:
    """Deskewed-page [x,y,w,h] -> [yMin,xMin,yMax,xMax] 0-1000 on the original page."""
    x, y, bw, bh = box
    pts = np.array([[x, y], [x + bw, y], [x, y + bh], [x + bw, y + bh]], np.float32)
    if skew:
        m = cv2.getRotationMatrix2D((w / 2, h / 2), -skew, 1.0)
        pts = np.hstack([pts, np.ones((4, 1), np.float32)]) @ m.T
    x0, y0 = pts.min(0); x1, y1 = pts.max(0)
    clamp = lambda v: int(max(0, min(1000, round(v))))
    return [clamp(y0 / h * 1000), clamp(x0 / w * 1000), clamp(y1 / h * 1000), clamp(x1 / w * 1000)]


@app.get("/health")
def health():
    (_, cm), fast = _get()
    return {"status": "ok", "model": model_version(), "calibrated": cm.calibrated and (fast is None or fast[1].calibrated)}


@app.post("/v1/transcribe")
def transcribe(file: UploadFile = File(...), x_htr_token: str | None = Header(default=None)):
    if TOKEN and x_htr_token != TOKEN:
        raise HTTPException(401, "bad token")
    data = file.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "file too large")
    try:
        pages = load_pages(data, file.filename or "upload")
    except Exception as e:  # noqa: BLE001 - report unreadable uploads as a client error
        raise HTTPException(422, f"cannot read document: {e}") from e
    (_, cm), fast = _get()
    out_pages = []
    with _lock:
        for pg in pages:
            t0 = time.perf_counter()
            sp = segment_page(pg.rgb)
            h, w = sp.rgb.shape[:2]
            results = recognise_lines([ln.image for ln in sp.lines]) if sp.lines else []
            lines = []
            for ln, (r, conf, cal, version) in zip(sp.lines, results):
                lines.append({
                    "index": ln.index, "box": _to_original(ln.box, sp.skew_deg, w, h), "text": r["text"],
                    "meanLogprob": round(r["mean_logprob"], 4), "minProb": round(r["min_prob"], 4),
                    "confidence": round(conf, 4), "lowConfidence": conf < cal.low_threshold, "flags": ln.flags,
                    "model": version,
                })
            out_pages.append({"page": pg.number, "width": w, "height": h, "skewDeg": round(sp.skew_deg, 2),
                              "figures": len(sp.figures), "inkCoverage": sp.ink_coverage, "seconds": round(time.perf_counter() - t0, 2),
                              "lines": lines})
    return {"model": model_version(), "calibrated": cm.calibrated and (fast is None or fast[1].calibrated),
            "lowThreshold": cm.low_threshold, "pages": out_pages}
