"""Evaluate a recogniser on a manifest split and write predictions + metrics.

    python -m gradewise_htr.evaluate run --model microsoft/trocr-small-handwritten \
        --manifest data/processed/gnhk/manifest.jsonl:test --name gnhk-test__pretrained-small

    python -m gradewise_htr.evaluate compare results/A.predictions.jsonl results/B.predictions.jsonl

Metrics (all corpus-level):
- CER / WER, strict and content normalisation (see textnorm.py)
- 95% CI by resampling WRITERS (or pages for GNHK, whose writers are unpublished)
- per-group CER (GNHK region / our writer IDs)
- verbatim fidelity: word accuracy, insertion (hallucination) rate
- misspelling preservation: non-dictionary reference tokens reproduced verbatim
- confidence quality: AUROC of mean token log-prob for flagging lines with CER > 10%
- latency: mean seconds per line on this machine
"""
from __future__ import annotations

import argparse
import json
import platform
import time
from pathlib import Path

import numpy as np
import torch

from .data import load_gray, read_manifest
from .enhance import MODES, clean_line
from .metrics import Sample, cer_wer, error_counts, fidelity, misspelling_preservation, paired_bootstrap, writer_bootstrap
from .recognize import Recognizer
from .textnorm import strict

RESULTS = Path("results")
WORDLIST = Path("data/public/wordlists/words_alpha.txt")


def load_dictionary():
    if not WORDLIST.exists():
        return None
    words = set(WORDLIST.read_text(encoding="utf-8").split())
    return lambda w: w in words


def auroc(scores: list[float], positives: list[bool]) -> float | None:
    """P(score of a random positive < score of a random negative): how well LOW
    confidence ranks the bad lines first. 0.5 = no better than chance."""
    pos = [s for s, p in zip(scores, positives) if p]
    neg = [s for s, p in zip(scores, positives) if not p]
    if not pos or not neg:
        return None
    s = np.array(scores); order = s.argsort(kind="mergesort")
    ranks = np.empty(len(s)); ranks[order] = np.arange(1, len(s) + 1)
    # average ranks for ties
    for v in np.unique(s):
        m = s == v
        if m.sum() > 1:
            ranks[m] = ranks[m].mean()
    r_pos = ranks[np.array(positives)].sum()
    auc_high = (r_pos - len(pos) * (len(pos) + 1) / 2) / (len(pos) * len(neg))  # P(pos score > neg score)
    return float(1 - auc_high)


def summarise(rows: list[dict], is_word=None) -> dict:
    samples = [Sample(r["ref"], r["hyp"], r["writer"]) for r in rows]
    out = {"lines": len(rows), "writers": len({r["writer"] for r in rows})}
    for norm in ("strict", "content"):
        cer, wer = cer_wer(samples, norm)
        out[norm] = {"cer": cer, "wer": wer, **error_counts(samples, norm), **writer_bootstrap(samples, norm)}
    groups: dict[str, list[Sample]] = {}
    for r, s in zip(rows, samples):
        groups.setdefault(r.get("group", "?"), []).append(s)
    out["by_group"] = {g: {"lines": len(v), "cer": cer_wer(v, "strict")[0], "content_cer": cer_wer(v, "content")[0]}
                       for g, v in sorted(groups.items())}
    out["fidelity"] = fidelity(samples)
    if is_word:
        out["misspelling_preservation"] = misspelling_preservation(samples, is_word)
    line_cer = []
    for s in samples:
        c = error_counts([s], "strict")
        line_cer.append(c["char_edits"] / max(c["chars"], 1))
    bad = [c > 0.10 for c in line_cer]
    lp = [r.get("mean_logprob", 0.0) for r in rows]
    out["confidence"] = {"bad_line_definition": "line strict CER > 10%", "bad_lines": int(sum(bad)),
                         "auroc_mean_logprob": auroc(lp, bad),
                         "auroc_min_prob": auroc([r.get("min_prob", 0.0) for r in rows], bad)}
    secs = [r["seconds"] for r in rows if "seconds" in r]
    if secs:
        out["latency_s_per_line"] = float(np.mean(secs))
    out["exact_line_match"] = float(np.mean([strict(r["ref"]) == strict(r["hyp"]) for r in rows]))
    return out


def cmd_run(a):
    path, _, splits = a.manifest.partition(":")
    items = read_manifest(path, set(splits.split(",")) if splits else None,
                          writers=set(a.writers.split(",")) if a.writers else None)
    if a.limit:
        items = items[: a.limit]
    rec = Recognizer(a.model, num_beams=a.beams, threads=a.threads or None, quantize=a.quantize)
    RESULTS.mkdir(exist_ok=True)
    pred_path = RESULTS / f"{a.name}.predictions.jsonl"
    rows = []
    t0 = time.time()
    with open(pred_path, "w", encoding="utf-8") as f:
        for s in range(0, len(items), 512):  # large chunks so length-sorted batching is effective
            chunk = items[s:s + 512]
            res = rec.recognize([clean_line(load_gray(it.image_path), a.enhance) for it in chunk], batch_size=a.batch_size)
            for it, r in zip(chunk, res):
                row = {"id": it.id, "writer": it.writer, "group": it.group, "ref": it.text, "hyp": r["text"],
                       "mean_logprob": r["mean_logprob"], "min_prob": r["min_prob"], "seconds": r["seconds"]}
                rows.append(row); f.write(json.dumps(row, ensure_ascii=False) + "\n")
            print(f"{len(rows)}/{len(items)} lines, {time.time() - t0:.0f}s", flush=True)
    metrics = summarise(rows, load_dictionary())
    metrics.update({"name": a.name, "model": rec.version, "manifest": a.manifest, "beams": a.beams, "enhance": a.enhance,
                    "device": str(rec.device), "gpu": torch.cuda.get_device_name(0) if rec.device.type == "cuda" else None,
                    "cpu": platform.processor(), "threads": torch.get_num_threads(),
                    "batch_size": a.batch_size, "wall_seconds": round(time.time() - t0, 1),
                    "created": time.strftime("%Y-%m-%dT%H:%M:%S")})
    (RESULTS / f"{a.name}.metrics.json").write_text(json.dumps(metrics, indent=2))
    s, c = metrics["strict"], metrics["content"]
    print(f"\n{a.name}: lines={metrics['lines']} CER={s['cer']:.4f} [{s['cer_ci95'][0]:.4f},{s['cer_ci95'][1]:.4f}] "
          f"WER={s['wer']:.4f} | content CER={c['cer']:.4f} WER={c['wer']:.4f}")


def cmd_rescore(a):
    """Recompute metrics from a saved predictions file (e.g. one produced on a cloud GPU without the
    word list). Keeps the run's recorded settings and latency; only the metric fields are refreshed."""
    pred = Path(a.predictions)
    rows = load_preds(pred)
    mpath = pred.with_name(pred.name.replace(".predictions.jsonl", ".metrics.json"))
    old = json.loads(mpath.read_text()) if mpath.exists() else {}
    new = summarise(rows, load_dictionary())
    keep = {k: v for k, v in old.items() if k not in new}
    if "latency_s_per_line" in old:
        new["latency_s_per_line"] = old["latency_s_per_line"]
    keep.update(new)
    keep["rescored"] = time.strftime("%Y-%m-%dT%H:%M:%S")
    mpath.write_text(json.dumps(keep, indent=2))
    print(f"rescored {mpath}: CER={new['strict']['cer']:.4f}")


def load_preds(p):
    return [json.loads(l) for l in open(p, encoding="utf-8")]


def cmd_compare(a):
    A, B = load_preds(a.a), load_preds(a.b)
    bi = {r["id"]: r for r in B}
    A = [r for r in A if r["id"] in bi]
    B = [bi[r["id"]] for r in A]
    out = {"a": a.a, "b": a.b, "lines": len(A)}
    for norm in ("strict", "content"):
        out[norm] = paired_bootstrap([Sample(r["ref"], r["hyp"], r["writer"]) for r in A],
                                     [Sample(r["ref"], r["hyp"], r["writer"]) for r in B], norm)
    print(json.dumps(out, indent=2))
    if a.out:
        Path(a.out).write_text(json.dumps(out, indent=2))


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run")
    r.add_argument("--model", required=True); r.add_argument("--manifest", required=True)
    r.add_argument("--name", required=True); r.add_argument("--writers", default=None)
    r.add_argument("--beams", type=int, default=1); r.add_argument("--batch-size", type=int, default=8)
    r.add_argument("--limit", type=int, default=0); r.add_argument("--threads", type=int, default=0)
    r.add_argument("--quantize", action="store_true", help="dynamic int8 (CPU)")
    r.add_argument("--enhance", choices=MODES, default="none", help="line-crop cleaning (enhance.py)")
    r.set_defaults(fn=cmd_run)
    rs = sub.add_parser("rescore"); rs.add_argument("predictions"); rs.set_defaults(fn=cmd_rescore)
    c = sub.add_parser("compare"); c.add_argument("a"); c.add_argument("b"); c.add_argument("--out", default=None)
    c.set_defaults(fn=cmd_compare)
    a = ap.parse_args(); a.fn(a)


if __name__ == "__main__":
    main()
