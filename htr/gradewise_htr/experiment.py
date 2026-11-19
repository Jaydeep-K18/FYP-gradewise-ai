"""Writer-independent experiment on the contributors' verified handwriting.

Leave-one-writer-out (LOWO): for each writer W, fine-tune on the OTHER writers'
approved lines (optionally mixed with GNHK replay), select the checkpoint on a
validation split drawn from the training writers' pages only, then test on
every approved line of W. W's lines never influence training or selection.

    python -m gradewise_htr.experiment lowo --release data/releases/hw-v1 \
        --init models/runs/e1-gnhk-small/best --replay data/processed/gnhk/manifest.jsonl:train \
        --name e2 --epochs 6

Compared on each held-out writer (same lines):
  A  pretrained microsoft/trocr-small-handwritten        (no adaptation)
  B  --init model (e.g. GNHK fine-tuned)                 (public data only)
  C  B fine-tuned on the other writers (+ replay)       (our data)
Results: results/<name>/summary.json (+ per-fold metrics and predictions).
"""
from __future__ import annotations

import argparse
import json
import random
import subprocess
import sys
from pathlib import Path

from .data import read_manifest
from .evaluate import load_preds, summarise, load_dictionary
from .metrics import Sample, paired_bootstrap

PRETRAINED = "microsoft/trocr-small-handwritten"


def write_manifest(items, path: Path):
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        for it in items:
            r = dict(it.raw); r["image"] = str(it.image_path.resolve())
            f.write(json.dumps(r, ensure_ascii=False) + "\n")


def run(cmd):
    print("$", " ".join(cmd), flush=True)
    subprocess.run(cmd, check=True)


def evaluate(model, manifest, name, out_dir: Path):
    run([sys.executable, "-m", "gradewise_htr.evaluate", "run", "--model", model, "--manifest", str(manifest), "--name", name])
    return Path("results") / f"{name}.predictions.jsonl"


def cmd_lowo(a):
    rel = Path(a.release)
    items = [it for it in read_manifest(rel / "manifest.jsonl") if "pii" not in it.raw.get("flags", [])]
    if a.exclude_math:
        items = [it for it in items if "math" not in it.raw.get("flags", [])]
    writers = sorted({it.writer for it in items})
    assert len(writers) >= 2, "need at least two writers"
    out = Path("results") / a.name
    out.mkdir(parents=True, exist_ok=True)
    replay = []
    if a.replay:
        p, _, sp = a.replay.partition(":")
        replay = read_manifest(p, set(sp.split(",")) if sp else None)
    rng = random.Random(a.seed)
    summary = {"release": str(rel), "writers": writers, "lines": len(items), "folds": {},
               "config": {k: v for k, v in vars(a).items() if k != "fn"}}
    preds = {"A": [], "B": [], "C": []}
    for w in writers:
        test = [it for it in items if it.writer == w]
        train_pool = [it for it in items if it.writer != w]
        assert not ({it.writer for it in train_pool} & {w}), "writer leakage"
        pages = sorted({(it.writer, it.raw["doc"], it.raw["page"]) for it in train_pool})
        rng.shuffle(pages)
        val_pages = set(pages[: max(1, round(len(pages) * a.val_fraction))])
        val = [it for it in train_pool if (it.writer, it.raw["doc"], it.raw["page"]) in val_pages]
        train = [it for it in train_pool if (it.writer, it.raw["doc"], it.raw["page"]) not in val_pages]
        rep = rng.sample(replay, min(len(replay), int(len(train) * a.replay_ratio))) if replay else []
        fold = out / f"fold-{w}"
        write_manifest(train + rep, fold / "train.jsonl"); write_manifest(val, fold / "val.jsonl"); write_manifest(test, fold / "test.jsonl")
        run([sys.executable, "-m", "gradewise_htr.train", "--run-name", f"{a.name}-{w}", "--model", a.init,
             "--train", str(fold / "train.jsonl"), "--val", str(fold / "val.jsonl"), "--epochs", str(a.epochs),
             "--batch-size", str(a.batch_size), "--lr", str(a.lr), "--exclude-writers", w]
            + (["--device", a.device] if a.device else []) + (["--fp16"] if a.fp16 else []))
        best = Path("models/runs") / f"{a.name}-{w}" / "best"
        model_c = str(best) if best.exists() else a.init  # no improvement on val -> keep init (reported)
        fold_res = {"test_lines": len(test), "train_lines": len(train), "replay_lines": len(rep), "val_lines": len(val),
                    "selected": "fine-tuned" if best.exists() else "init (fine-tuning did not improve validation CER)"}
        for key, model in (("A", PRETRAINED), ("B", a.init), ("C", model_c)):
            pp = evaluate(model, fold / "test.jsonl", f"{a.name}/{w}-{key}", out)
            rows = load_preds(pp); preds[key] += rows
            fold_res[key] = {k: v for k, v in summarise(rows).items() if k in ("strict", "content", "fidelity", "exact_line_match")}
        summary["folds"][w] = fold_res
        (out / "summary.json").write_text(json.dumps(summary, indent=2))
    is_word = load_dictionary()
    summary["pooled"] = {k: summarise(v, is_word) for k, v in preds.items()}
    to_s = lambda rows: [Sample(r["ref"], r["hyp"], r["writer"]) for r in sorted(rows, key=lambda r: r["id"])]
    summary["paired"] = {"A_vs_C": paired_bootstrap(to_s(preds["A"]), to_s(preds["C"])),
                         "B_vs_C": paired_bootstrap(to_s(preds["B"]), to_s(preds["C"]))}
    (out / "summary.json").write_text(json.dumps(summary, indent=2))
    for k in "ABC":
        s = summary["pooled"][k]["strict"]
        print(f"{k}: CER {s['cer']:.4f} WER {s['wer']:.4f}")


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    l = sub.add_parser("lowo")
    l.add_argument("--release", required=True); l.add_argument("--init", default=PRETRAINED)
    l.add_argument("--replay", default=None); l.add_argument("--replay-ratio", type=float, default=1.0)
    l.add_argument("--name", required=True); l.add_argument("--epochs", type=float, default=6)
    l.add_argument("--batch-size", type=int, default=16); l.add_argument("--lr", type=float, default=3e-5)
    l.add_argument("--val-fraction", type=float, default=0.15); l.add_argument("--seed", type=int, default=13)
    l.add_argument("--exclude-math", action="store_true"); l.add_argument("--device", default=None)
    l.add_argument("--fp16", action="store_true")
    l.set_defaults(fn=cmd_lowo)
    a = ap.parse_args(); a.fn(a)


if __name__ == "__main__":
    main()
