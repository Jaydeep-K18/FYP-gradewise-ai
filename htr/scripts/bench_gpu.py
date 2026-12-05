"""
How fast can the DEPLOYED reading pipeline go on a GPU (Colab T4) compared with the laptop CPU, and
what does each speed-up cost in accuracy? Public GNHK data only; no student scans.

Same package code as htr-service (gradewise_htr: segment_page, Recognizer, the small -> base cascade,
calibration files). Every timing synchronises the GPU and excludes a warm-up batch.

    python scripts/bench_gpu.py fingerprint models/current models/small
        SHA-256 over the weights (sorted names, fp32 bytes), all and those used when reading: proves a copy is the deployed model.
    python scripts/bench_gpu.py lines --n 256 --batches 1,2,4,8,16,32,64 --dtypes fp32,fp16
        Each model x precision x batch size on the same GNHK test lines: lines/s, peak GPU memory, CER,
        and the share of lines read identically to the production setting (fp32, batch 8).
    python scripts/bench_gpu.py cascade --batch 32 [--half] --compare results/gnhk-test__deployed-cascade.predictions.jsonl
        The production cascade on all 1,906 GNHK test lines: lines/s, CER, main-model share, and the
        share of lines identical to the laptop's saved predictions.
    python scripts/bench_gpu.py pages --pages 60 --batch 32 [--half] [--det-cuda] [--pooled]
        Full pages exactly like htr-service (decode, line finding, cascade), timed per stage, with
        end-to-end CER on the same 60 GNHK test pages as results/e2e-test60__deployed-cascade.json.
    python scripts/bench_gpu.py segment --pages 16 --workers 1,2,4,8 [--split-threads] [--stages] [--pdf a.pdf,b.pdf | --doc dir]
        Line finding alone in N parallel processes (CPU): pages per minute; --stages also times the detector alone.
    python scripts/bench_gpu.py pdf a.pdf [b.pdf ...]
        PDF rasterisation (pages.load_pages) per page.

Results are appended as JSON lines to results/speed/gpu-bench.jsonl (or --out).
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
import platform
import random
import sys
import time
from concurrent.futures import ProcessPoolExecutor
from functools import lru_cache
from pathlib import Path

import numpy as np
import torch

HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE))
os.chdir(HERE)

from gradewise_htr.cascade import Calibration  # noqa: E402
from gradewise_htr.metrics import Sample, cer_wer  # noqa: E402
from gradewise_htr.recognize import Recognizer  # noqa: E402

CUDA = torch.cuda.is_available()


def sync():
    if CUDA:
        torch.cuda.synchronize()


def hardware() -> dict:
    return {"device": torch.cuda.get_device_name(0) if CUDA else "cpu", "cpu": platform.processor() or platform.machine(),
            "cpus": os.cpu_count(), "torch": torch.__version__, "threads": torch.get_num_threads()}


def emit(row: dict, out: str):
    row = {"at": time.strftime("%Y-%m-%dT%H:%M:%S"), **hardware(), **row}
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    with open(out, "a", encoding="utf-8") as f:
        f.write(json.dumps(row) + "\n")
    print(json.dumps({k: v for k, v in row.items() if k not in ("per_page",)}), flush=True)


# ---------------------------------------------------------------- fingerprint
# The ViT pooler is missing from Microsoft's pretrained TrOCR checkpoints, so Transformers fills it with new random
# values on every load; a WiSE-FT rebuild therefore never reproduces it bit for bit. TrOCR never uses it when
# reading (the decoder attends to the encoder's last hidden state), so the "used" fingerprint leaves it out.
UNUSED = ("encoder.pooler.",)


def fingerprint(model_dir: str) -> tuple[str, str]:
    """(all weights, weights used when reading)."""
    from transformers import VisionEncoderDecoderModel
    sd = VisionEncoderDecoderModel.from_pretrained(model_dir).state_dict()
    full, used = hashlib.sha256(), hashlib.sha256()
    for k in sorted(sd):
        b = k.encode() + sd[k].detach().to(torch.float32).contiguous().cpu().numpy().tobytes()
        full.update(b)
        if not k.startswith(UNUSED):
            used.update(b)
    return full.hexdigest(), used.hexdigest()


# ---------------------------------------------------------------- line sets
def load_lines(n: int):
    from gradewise_htr.data import load_gray, read_manifest
    from gradewise_htr.enhance import clean_line
    items = read_manifest("data/processed/gnhk/manifest.jsonl", {"test"})
    if n and n < len(items):  # evenly spaced, so the subset spans all writers
        step = len(items) / n
        items = [items[int(i * step)] for i in range(n)]
    return items, [clean_line(load_gray(it.image_path), "none") for it in items]


def timed_read(rec: Recognizer, imgs: list, bs: int):
    rec.recognize(imgs[:bs], batch_size=bs)  # warm-up (CUDA kernels, allocator)
    if CUDA:
        torch.cuda.reset_peak_memory_stats()
    sync(); t0 = time.perf_counter()
    res = rec.recognize(imgs, batch_size=bs)
    sync()
    return res, time.perf_counter() - t0


def cer(items, texts) -> float:
    return cer_wer([Sample(it.text, t) for it, t in zip(items, texts)])[0]


def cmd_lines(a):
    items, imgs = load_lines(a.n)
    for name, path in (("small", a.fast), ("base", a.main)):
        ref = None
        for dt in a.dtypes.split(","):
            rec = Recognizer(path, half=dt == "fp16")
            if ref is None:  # production setting first: fp32, batch 8
                ref = [r["text"] for r in rec.recognize(imgs, batch_size=8)] if dt == "fp32" else None
            for bs in map(int, a.batches.split(",")):
                res, sec = timed_read(rec, imgs, bs)
                texts = [r["text"] for r in res]
                emit({"bench": "lines", "model": name, "version": rec.version, "dtype": dt, "batch": bs, "lines": len(imgs),
                      "seconds": round(sec, 2), "lines_per_s": round(len(imgs) / sec, 2),
                      "peak_mem_mb": round(torch.cuda.max_memory_allocated() / 2**20) if CUDA else None,
                      "cer": round(cer(items, texts), 4),
                      "identical_to_fp32_b8": None if ref is None else round(sum(x == y for x, y in zip(texts, ref)) / len(ref), 4)}, a.out)
            del rec
            if CUDA:
                torch.cuda.empty_cache()


# ---------------------------------------------------------------- cascade (as htr-service)
class Cascade:
    def __init__(self, main: str, fast: str, threshold: float, batch: int, half: bool):
        self.rm, self.rf = Recognizer(main, half=half), Recognizer(fast, half=half)
        self.cm, self.cf = Calibration(main), Calibration(fast)
        self.t, self.bs = threshold, batch
        self.version = f"cascade[{self.rf.version}>{self.rm.version}@{threshold}]"
        self.fast_s = self.main_s = 0.0
        self.lines = self.main_lines = 0

    def read(self, images: list) -> list[dict]:
        conf = lambda cal, r: cal(r["mean_logprob"], r["min_prob"], len(r["text"]))
        sync(); t0 = time.perf_counter()
        out = [(r, conf(self.cf, r)) for r in self.rf.recognize(images, batch_size=self.bs)]
        sync(); t1 = time.perf_counter()
        need = [i for i, (_, c) in enumerate(out) if c < self.t]
        if need:
            for i, r in zip(need, self.rm.recognize([images[i] for i in need], batch_size=self.bs)):
                c = conf(self.cm, r)
                if c > out[i][1]:
                    out[i] = (r, c)
        sync(); t2 = time.perf_counter()
        self.fast_s += t1 - t0; self.main_s += t2 - t1
        self.lines += len(images); self.main_lines += len(need)
        return [r for r, _ in out]

    def stats(self) -> dict:
        return {"fast_model_s": round(self.fast_s, 2), "main_model_s": round(self.main_s, 2), "lines": self.lines,
                "main_model_share": round(self.main_lines / max(self.lines, 1), 4)}


def cmd_cascade(a):
    items, imgs = load_lines(0)
    cas = Cascade(a.main, a.fast, a.threshold, a.batch, a.half)
    cas.read(imgs[: a.batch])  # warm-up
    cas.fast_s = cas.main_s = 0.0; cas.lines = cas.main_lines = 0
    if CUDA:
        torch.cuda.reset_peak_memory_stats()
    t0 = time.perf_counter()
    texts = []
    for s in range(0, len(imgs), 512):  # same 512-line chunks as evaluate.py
        texts += [r["text"] for r in cas.read(imgs[s:s + 512])]
    sec = time.perf_counter() - t0
    row = {"bench": "cascade", "version": cas.version, "dtype": "fp16" if a.half else "fp32", "batch": a.batch,
           "seconds": round(sec, 2), "lines_per_s": round(len(imgs) / sec, 2), **cas.stats(),
           "peak_mem_mb": round(torch.cuda.max_memory_allocated() / 2**20) if CUDA else None,
           "cer": round(cer(items, texts), 4)}
    if a.compare and Path(a.compare).exists():
        saved = {json.loads(l)["id"]: json.loads(l)["hyp"] for l in open(a.compare, encoding="utf-8")}
        pairs = [(t, saved[it.id]) for it, t in zip(items, texts) if it.id in saved]
        row.update({"compared_lines": len(pairs), "identical_to_saved": round(sum(x == y for x, y in pairs) / max(len(pairs), 1), 4),
                    "saved_cer": round(cer([it for it in items if it.id in saved], [saved[it.id] for it in items if it.id in saved]), 4)})
    emit(row, a.out)


# ---------------------------------------------------------------- full pages (as htr-service)
def gnhk_pages(n: int, seed: int = 13, exclude=("eng_EU_048.jpg", "eng_EU_094.jpg")):
    """The same seeded sample as eval_pipeline.py --pages 60 --exclude ... (results/e2e-test60__*)."""
    import pyarrow.parquet as pq
    rows = []
    for f in sorted(Path("data/public/gnhk").glob("test-*.parquet")):
        rows += pq.read_table(f, columns=["image", "filename", "annotations"]).to_pylist()
    rows = [r for r in rows if r["filename"] not in set(exclude)]
    rows.sort(key=lambda r: r["filename"])
    return random.Random(seed).sample(rows, min(n, len(rows))) if n else rows


def use_cuda_detector():
    """Line finding's text detector on the GPU (onnxruntime-gpu). Production uses the CPU build."""
    from gradewise_htr import segment
    from rapidocr_onnxruntime import RapidOCR
    segment._detector = lru_cache(maxsize=1)(lambda: RapidOCR(det_box_thresh=0.4, max_side_len=2600, det_use_cuda=True))


def cmd_pages(a):
    from PIL import Image, ImageOps
    from gradewise_htr.eval_pipeline import gt_lines, iou, to_original
    from gradewise_htr.pages import TARGET_LONG_SIDE
    from gradewise_htr.segment import segment_page
    if a.det_cuda:
        use_cuda_detector()
    rows = gnhk_pages(a.pages)
    cas = Cascade(a.main, a.fast, a.threshold, a.batch, a.half)
    # warm-up: detector session and both recognisers
    warm = np.full((800, 600, 3), 255, np.uint8)
    segment_page(warm)
    cas.read([np.full((64, 400), 255, np.uint8)] * 2)
    cas.fast_s = cas.main_s = 0.0; cas.lines = cas.main_lines = 0
    t_dec = t_seg = 0.0
    pages, samples, per_page, det = [], [], [], {"tp": 0, "gt": 0}
    t_all = time.perf_counter()
    for r in rows:
        t0 = time.perf_counter()
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(r["image"]["bytes"]))).convert("RGB")
        f = TARGET_LONG_SIDE / max(img.size)
        img = img.resize((round(img.width * f), round(img.height * f)), Image.LANCZOS)
        t1 = time.perf_counter()
        sp = segment_page(np.asarray(img))
        t2 = time.perf_counter()
        t_dec += t1 - t0; t_seg += t2 - t1
        pages.append((r, f, sp))
        if not a.pooled:  # production: each page is read as soon as its lines are found
            sp.texts = [x["text"] for x in cas.read([l.image for l in sp.lines])] if sp.lines else []
        per_page.append({"page": r["filename"], "lines": len(sp.lines), "seg_s": round(t2 - t1, 2)})
    if a.pooled:  # all lines of all pages in one pass: bigger GPU batches
        flat = [l.image for _, _, sp in pages for l in sp.lines]
        texts = iter(x["text"] for x in cas.read(flat))
        for _, _, sp in pages:
            sp.texts = [next(texts) for _ in sp.lines]
    total = time.perf_counter() - t_all
    for r, f, sp in pages:
        H, W = sp.rgb.shape[:2]
        preds = [to_original(l.box, sp.skew_deg, W, H) for l in sp.lines]
        for g in gt_lines(json.loads(r["annotations"]), f):
            if not g["clean"]:
                continue
            det["gt"] += 1
            ious = [iou(p, g["box"]) for p in preds]
            j = int(np.argmax(ious)) if ious else -1
            det["tp"] += int(j >= 0 and ious[j] >= 0.5)
            samples.append(Sample(g["text"], sp.texts[j] if j >= 0 and ious[j] > 0.1 else "", r["filename"]))
    n = len(rows)
    emit({"bench": "pages", "version": cas.version, "dtype": "fp16" if a.half else "fp32", "batch": a.batch,
          "pooled": a.pooled, "detector": "cuda" if a.det_cuda else "cpu", "pages": n,
          "total_s": round(total, 1), "pages_per_min": round(60 * n / total, 1),
          "decode_s": round(t_dec, 1), "segment_s": round(t_seg, 1), "segment_s_per_page": round(t_seg / n, 2),
          **cas.stats(), "recognise_lines_per_s": round(cas.lines / max(cas.fast_s + cas.main_s, 1e-9), 2),
          "detection_recall_iou50": round(det["tp"] / max(det["gt"], 1), 4),
          "e2e_cer": round(cer_wer(samples)[0], 4), "e2e_content_cer": round(cer_wer(samples, "content")[0], 4),
          "per_page": per_page}, a.out)


# ---------------------------------------------------------------- line finding in parallel processes
def _seg_init(threads: int):
    """Give each process its share of the cores (OpenCV, torch and the ONNX detector)."""
    import cv2
    from gradewise_htr import segment
    from rapidocr_onnxruntime import RapidOCR
    cv2.setNumThreads(threads)
    torch.set_num_threads(threads)
    segment._detector = lru_cache(maxsize=1)(
        lambda: RapidOCR(det_box_thresh=0.4, max_side_len=2600, intra_op_num_threads=threads))


def _seg_one(rgb) -> int:
    from gradewise_htr.segment import segment_page
    return len(segment_page(rgb).lines)


def cmd_pdf(a):
    """PDF -> page images exactly as htr-service receives them (pages.load_pages)."""
    from gradewise_htr.pages import load_pages
    for p in a.files:
        data = Path(p).read_bytes()
        load_pages(data, Path(p).name)  # warm-up
        t0 = time.perf_counter()
        pages = load_pages(data, Path(p).name)
        sec = time.perf_counter() - t0
        emit({"bench": "pdf", "file": Path(p).name, "mb": round(len(data) / 2**20, 1), "pages": len(pages),
              "seconds": round(sec, 2), "s_per_page": round(sec / len(pages), 3), "page_px": list(pages[0].rgb.shape[:2])}, a.out)


def cmd_segment(a):
    import cv2
    if a.pdf:
        from gradewise_htr.pages import load_pages
        imgs = [pg.rgb for p in a.pdf.split(",") for pg in load_pages(Path(p).read_bytes(), Path(p).name)][: a.pages]
        source = f"{len(a.pdf.split(','))} local PDF(s), {len(imgs)} pages"
    elif a.doc:
        files = sorted(Path(a.doc).glob("page-*.jpg"))[: a.pages]
        imgs = [cv2.cvtColor(cv2.imread(str(p)), cv2.COLOR_BGR2RGB) for p in files]
        source = f"{Path(a.doc).name} (local scans, {len(imgs)} pages)"
    else:
        from PIL import Image, ImageOps
        from gradewise_htr.pages import TARGET_LONG_SIDE
        imgs = []
        for r in gnhk_pages(a.pages):
            im = ImageOps.exif_transpose(Image.open(io.BytesIO(r["image"]["bytes"]))).convert("RGB")
            f = TARGET_LONG_SIDE / max(im.size)
            imgs.append(np.asarray(im.resize((round(im.width * f), round(im.height * f)), Image.LANCZOS)))
        source = f"GNHK test ({len(imgs)} pages)"
    if a.stages:  # one process: the text detector alone vs the whole of line finding
        if a.det_cuda:
            use_cuda_detector()
        from gradewise_htr.segment import detect_boxes, segment_page
        segment_page(imgs[0])
        det = seg = 0.0
        for im in imgs:
            t0 = time.perf_counter(); detect_boxes(im); t1 = time.perf_counter(); segment_page(im); t2 = time.perf_counter()
            det += t1 - t0; seg += t2 - t1
        emit({"bench": "segment-stages", "detector": "cuda" if a.det_cuda else "cpu", "source": source, "pages": len(imgs), "segment_s_per_page": round(seg / len(imgs), 2),
              "detector_s_per_page": round(det / len(imgs), 2), "detector_share": round(det / seg, 3)}, a.out)
    for w in [int(x) for x in a.workers.split(",") if x.strip() and int(x) > 0]:
        threads = max(1, (os.cpu_count() or 2) // w) if a.split_threads else 0
        with ProcessPoolExecutor(w, initializer=_seg_init if threads else None, initargs=(threads,) if threads else ()) as ex:
            list(ex.map(_seg_one, imgs[:w]))  # warm-up: one page per process loads the detector
            t0 = time.perf_counter()
            lines = sum(ex.map(_seg_one, imgs))
            sec = time.perf_counter() - t0
        emit({"bench": "segment", "source": source, "workers": w, "threads_per_worker": threads or "default",
              "pages": len(imgs), "lines": lines, "seconds": round(sec, 1), "pages_per_min": round(60 * len(imgs) / sec, 1),
              "s_per_page": round(sec / len(imgs), 2)}, a.out)


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    f = sub.add_parser("fingerprint"); f.add_argument("models", nargs="+")
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--main", default="models/current"); common.add_argument("--fast", default="models/small")
    common.add_argument("--threshold", type=float, default=0.8)
    common.add_argument("--out", default="results/speed/gpu-bench.jsonl")
    l = sub.add_parser("lines", parents=[common]); l.add_argument("--n", type=int, default=256)
    l.add_argument("--batches", default="1,2,4,8,16,32,64"); l.add_argument("--dtypes", default="fp32,fp16")
    c = sub.add_parser("cascade", parents=[common]); c.add_argument("--batch", type=int, default=8)
    c.add_argument("--half", action="store_true"); c.add_argument("--compare", default="results/gnhk-test__deployed-cascade.predictions.jsonl")
    p = sub.add_parser("pages", parents=[common]); p.add_argument("--pages", type=int, default=60)
    p.add_argument("--batch", type=int, default=8); p.add_argument("--half", action="store_true")
    p.add_argument("--det-cuda", action="store_true"); p.add_argument("--pooled", action="store_true")
    s = sub.add_parser("segment", parents=[common]); s.add_argument("--pages", type=int, default=16)
    s.add_argument("--workers", default="1,2,4,8"); s.add_argument("--doc", default="")
    s.add_argument("--split-threads", action="store_true", help="give each process cpu_count/workers threads")
    s.add_argument("--pdf", default="", help="comma list of PDFs, rendered as htr-service does")
    s.add_argument("--stages", action="store_true", help="also time the text detector alone (one process)")
    s.add_argument("--det-cuda", action="store_true", help="--stages with the text detector on the GPU")
    d = sub.add_parser("pdf", parents=[common]); d.add_argument("files", nargs="+")
    a = ap.parse_args()
    if a.cmd == "fingerprint":
        for m in a.models:
            full, used = fingerprint(m)
            print(f"{m}: used {used} all {full}", flush=True)
        return
    {"lines": cmd_lines, "cascade": cmd_cascade, "pages": cmd_pages, "segment": cmd_segment, "pdf": cmd_pdf}[a.cmd](a)


if __name__ == "__main__":
    main()
