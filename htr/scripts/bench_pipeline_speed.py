"""
Where does htr-service spend its time on real scanned pages, and which runtime settings are faster
WITHOUT changing a single character of output?

    htr/.venv/Scripts/python htr/scripts/bench_pipeline_speed.py <doc_dir> [--pages 2] [--out file.json]

<doc_dir> is an imported document (htr/data/work/custom/<id>) whose page-*.jpg files are real scans.
It loads the production cascade exactly as the service does (HTR_MODEL / HTR_FAST_MODEL / threshold),
then:
  1. times each stage per page: segmentation (deskew + line finding), the fast model on every line,
     the main model on the lines the cascade re-reads;
  2. re-runs both recognisers on the same line images with other batch sizes and torch thread counts.
     A setting is reported as SAFE only if every line's text is identical to the production setting
     (batch 8, torch default threads). Speed is never traded for accuracy here.
"""
import argparse
import json
import sys
import time
from pathlib import Path

import cv2
import torch

HERE = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(HERE))

from gradewise_htr import service  # noqa: E402  (same model loading as production)
from gradewise_htr.segment import segment_page  # noqa: E402


def timed(fn):
    t0 = time.perf_counter()
    out = fn()
    return out, time.perf_counter() - t0


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("doc")
    ap.add_argument("--pages", type=int, default=2)
    ap.add_argument("--batches", default="1,8,16,32")
    ap.add_argument("--threads", default="4,16", help="extra thread counts tried at the best batch size")
    ap.add_argument("--out")
    args = ap.parse_args()

    default_threads = torch.get_num_threads()
    (rm, cm), fast = service._get()
    if not fast:
        sys.exit("benchmark expects the production cascade (HTR_FAST_MODEL set)")
    rf, cf = fast
    print(f"cascade {rf.version} > {rm.version} @ {service.CASCADE_T}; torch threads {default_threads}", flush=True)

    pages = sorted(Path(args.doc).glob("page-*.jpg"))[: args.pages]
    fast_imgs, main_imgs, stages = [], [], []
    for p in pages:
        rgb = cv2.cvtColor(cv2.imread(str(p)), cv2.COLOR_BGR2RGB)
        sp, t_seg = timed(lambda: segment_page(rgb))
        imgs = [service.clean_line(ln.image, service.ENHANCE) for ln in sp.lines]
        fr, t_fast = timed(lambda: rf.recognize(imgs, batch_size=8))
        need = [i for i, r in enumerate(fr) if cf(r["mean_logprob"], r["min_prob"], len(r["text"])) < service.CASCADE_T]
        _, t_main = timed(lambda: rm.recognize([imgs[i] for i in need], batch_size=8) if need else [])
        stages.append({"page": p.name, "lines": len(imgs), "reread": len(need), "segment_s": round(t_seg, 2),
                       "fast_s": round(t_fast, 2), "main_s": round(t_main, 2)})
        print(json.dumps(stages[-1]), flush=True)
        fast_imgs += imgs
        main_imgs += [imgs[i] for i in need]

    def run(rec, imgs, batch):
        res, dt = timed(lambda: rec.recognize(imgs, batch_size=batch))
        return [r["text"] for r in res], dt

    base_fast, _ = run(rf, fast_imgs, 8)
    base_main, _ = run(rm, main_imgs, 8)
    sweep = []

    def trial(threads, batch):
        torch.set_num_threads(threads)
        tf, dtf = run(rf, fast_imgs, batch)
        tm, dtm = run(rm, main_imgs, batch)
        row = {"threads": threads, "batch": batch, "fast_s_per_line": round(dtf / max(len(fast_imgs), 1), 3),
               "main_s_per_line": round(dtm / max(len(main_imgs), 1), 3), "total_s": round(dtf + dtm, 1),
               "identical_lines": sum(a == b for a, b in zip(tf + tm, base_fast + base_main)), "lines": len(tf) + len(tm)}
        row["safe"] = row["identical_lines"] == row["lines"]
        sweep.append(row)
        print(json.dumps(row), flush=True)

    for b in [int(x) for x in args.batches.split(",")]:
        trial(default_threads, b)
    best = min((r for r in sweep if r["safe"]), key=lambda r: r["total_s"])["batch"]
    for t in [int(x) for x in args.threads.split(",") if x]:
        trial(t, best)
    torch.set_num_threads(default_threads)

    result = {"doc": Path(args.doc).name, "model": service.model_version(), "default_threads": default_threads,
              "stages": stages, "sweep": sweep}
    if args.out:
        Path(args.out).parent.mkdir(parents=True, exist_ok=True)
        Path(args.out).write_text(json.dumps(result, indent=1))


if __name__ == "__main__":
    main()
