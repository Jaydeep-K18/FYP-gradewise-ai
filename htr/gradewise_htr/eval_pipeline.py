"""End-to-end evaluation on GNHK test PAGES: our segmentation + a recogniser,
against GNHK's ground-truth lines. Separates segmentation error from
recognition error.

    python -m gradewise_htr.eval_pipeline --model models/runs/e1-gnhk-small/best --pages 60 --name e2e__e1

Ground truth line = union box of the line's word polygons (all word types, so
detecting printed text is not counted as a false positive). Scored lines are
the 'clean' handwritten lines that the line-level test set also uses.

Reported:
- detection: recall of clean GT lines and precision of predicted lines at box IoU >= 0.5
- e2e CER/WER over clean GT lines: each GT line is paired with the predicted
  line of highest IoU (unmatched GT line = all characters deleted)
- recognition-only CER of the same model on the GT crops (from evaluate.py) is
  the lower bound; the gap is the cost of automatic segmentation.
"""
from __future__ import annotations

import argparse
import collections
import io
import json
import random
import time
from pathlib import Path

import cv2
import numpy as np
import pyarrow.parquet as pq
from PIL import Image, ImageOps

from .cascade import Calibration, choose
from .enhance import MODES, clean_line
from .metrics import Sample, cer_wer
from .pages import TARGET_LONG_SIDE
from .recognize import Recognizer
from .segment import segment_page


def iou(a, b):
    ax0, ay0, ax1, ay1 = a; bx0, by0, bx1, by1 = b
    iw = max(0, min(ax1, bx1) - max(ax0, bx0)); ih = max(0, min(ay1, by1) - max(ay0, by0))
    inter = iw * ih
    u = (ax1 - ax0) * (ay1 - ay0) + (bx1 - bx0) * (by1 - by0) - inter
    return inter / u if u > 0 else 0.0


def gt_lines(words, f):
    lines = collections.defaultdict(list)
    for w in words:
        lines[int(w["line_idx"])].append(w)
    out = []
    for li, ws in sorted(lines.items()):
        pts = np.array([[w["polygon"][f"x{i}"], w["polygon"][f"y{i}"]] for w in ws for i in range(4)], np.float32) * f
        clean = all(w["type"] == "H" and "%" not in w["text"] and w["text"].strip() for w in ws)
        ws_sorted = sorted(ws, key=lambda w: min(w["polygon"][f"x{i}"] for i in range(4)))
        out.append({"line": li, "box": (*pts.min(0), *pts.max(0)), "clean": clean,
                    "text": " ".join(w["text"] for w in ws_sorted)})
    return out


def to_original(box, skew, w, h):
    x, y, bw, bh = box
    pts = np.array([[x, y], [x + bw, y], [x, y + bh], [x + bw, y + bh]], np.float32)
    if skew:
        m = cv2.getRotationMatrix2D((w / 2, h / 2), -skew, 1.0)
        pts = np.hstack([pts, np.ones((4, 1), np.float32)]) @ m.T
    return (*pts.min(0), *pts.max(0))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default="data/public/gnhk")
    ap.add_argument("--model", default=None)
    ap.add_argument("--pages", type=int, default=60, help="random test pages (seeded); 0 = all")
    ap.add_argument("--seed", type=int, default=13)
    ap.add_argument("--name", required=True)
    ap.add_argument("--split", choices=["test", "val"], default="test",
                    help="val = the GNHK validation pages (use for tuning the segmenter)")
    ap.add_argument("--segmentation-only", action="store_true")
    ap.add_argument("--exclude", default="", help="comma list of page files seen during development")
    ap.add_argument("--fast-model", default=None, help="cascade: read every line with this model first")
    ap.add_argument("--cascade-threshold", type=float, default=0.9)
    ap.add_argument("--enhance", choices=MODES, default="none", help="line-crop cleaning, as HTR_ENHANCE in htr-service")
    a = ap.parse_args()
    rec = None if a.segmentation_only else Recognizer(a.model)
    fast = Recognizer(a.fast_model) if (a.fast_model and rec) else None
    cal_main, cal_fast = Calibration(a.model or ".", a.enhance), Calibration(a.fast_model or ".", a.enhance)
    main_calls = total_lines = 0

    def read(images):
        """Texts for line images: one model, or the small->base cascade used by htr-service."""
        nonlocal main_calls, total_lines
        total_lines += len(images)
        images = [clean_line(im, a.enhance) for im in images]
        if not fast:
            return [x["text"] for x in rec.recognize(images)]
        conf = lambda c, r: c(r["mean_logprob"], r["min_prob"], len(r["text"]))
        res = fast.recognize(images)
        need = [i for i, r in enumerate(res) if conf(cal_fast, r) < a.cascade_threshold]
        main_calls += len(need)
        for i, r in zip(need, rec.recognize([images[i] for i in need]) if need else []):
            res[i] = choose(res[i], conf(cal_fast, res[i]), r, conf(cal_main, r))[0]
        return [r["text"] for r in res]
    rows = []
    if a.split == "test":
        for f in sorted(Path(a.src).glob("test-*.parquet")):
            rows += pq.read_table(f, columns=["image", "filename", "annotations"]).to_pylist()
    else:
        val_docs = {json.loads(l)["doc"] for l in open("data/processed/gnhk/manifest.jsonl", encoding="utf-8") if '"split": "val"' in l}
        for f in sorted(Path(a.src).glob("train-*.parquet")):
            rows += [r for r in pq.read_table(f, columns=["image", "filename", "annotations"]).to_pylist()
                     if Path(r["filename"]).stem in val_docs]
    excluded = set(filter(None, a.exclude.split(",")))
    rows = [r for r in rows if r["filename"] not in excluded]
    rows.sort(key=lambda r: r["filename"])
    if a.pages:
        rows = random.Random(a.seed).sample(rows, min(a.pages, len(rows)))
    det_tp = det_gt = det_pred = det_pred_matched = 0
    samples, per_page, coverages = [], [], []
    t0 = time.time()
    for k, r in enumerate(rows):
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(r["image"]["bytes"]))).convert("RGB")
        f = TARGET_LONG_SIDE / max(img.size)
        img = img.resize((round(img.width * f), round(img.height * f)), Image.LANCZOS)
        gts = gt_lines(json.loads(r["annotations"]), f)
        sp = segment_page(np.asarray(img))
        H, W = sp.rgb.shape[:2]
        preds = [to_original(l.box, sp.skew_deg, W, H) for l in sp.lines]
        texts = read([l.image for l in sp.lines]) if (sp.lines and rec) else [""] * len(sp.lines)
        coverages.append(getattr(sp, "ink_coverage", None))
        det_pred += len(preds)
        det_pred_matched += sum(any(iou(p, g["box"]) >= 0.5 for g in gts) for p in preds)
        page_s = []
        for g in gts:
            if not g["clean"]:
                continue
            det_gt += 1
            ious = [iou(p, g["box"]) for p in preds]
            j = int(np.argmax(ious)) if ious else -1
            if j >= 0 and ious[j] >= 0.5:
                det_tp += 1
            hyp = texts[j] if j >= 0 and ious[j] > 0.1 else ""
            s = Sample(g["text"], hyp, r["filename"]); samples.append(s); page_s.append(s)
        per_page.append({"page": r["filename"], "gt_clean_lines": len(page_s), "pred_lines": len(preds),
                         "cer": cer_wer(page_s)[0] if page_s else None})
        print(f"{k + 1}/{len(rows)} {r['filename']} gt={len(page_s)} pred={len(preds)} {time.time() - t0:.0f}s", flush=True)
    cer, wer = cer_wer(samples, "strict"); ccer, cwer = cer_wer(samples, "content")
    cov = [c for c in coverages if c is not None]
    model = (f"cascade[{fast.version}>{rec.version}@{a.cascade_threshold}]" if fast else rec.version) if rec else None
    out = {"name": a.name, "model": model, "enhance": a.enhance, "main_model_share": (main_calls / total_lines) if (fast and total_lines) else None,
           "mean_ink_coverage": float(np.mean(cov)) if cov else None, "split": a.split, "excluded_pages": sorted(excluded), "pages": len(rows), "clean_gt_lines": det_gt,
           "pred_lines": det_pred, "detection_recall_iou50": det_tp / max(det_gt, 1),
           "detection_precision_iou50": det_pred_matched / max(det_pred, 1),
           "e2e_strict": {"cer": cer, "wer": wer}, "e2e_content": {"cer": ccer, "wer": cwer},
           "seconds_per_page": (time.time() - t0) / max(len(rows), 1), "per_page": per_page}
    Path("results").mkdir(exist_ok=True)
    Path("results", f"{a.name}.json").write_text(json.dumps(out, indent=2))
    print(json.dumps({k: v for k, v in out.items() if k != "per_page"}, indent=2))


if __name__ == "__main__":
    main()
