"""How far can the teacher trust a line the recogniser did NOT flag? (survey items 4 and 5)

    python scripts/analyse_confidence.py results/gnhk-test__deployed-cascade.predictions.jsonl \
        results/cvl-test__deployed-cascade.predictions.jsonl --out results/confidence-analysis.json

For each saved prediction of the deployed cascade, recompute the line confidence exactly as htr-service
does (the calibrator of the model that produced the line) and the low-confidence flag. A line is "bad"
when its strict CER is above 10% (the calibration target) and "badly wrong" above 30%.

Reports, per test set:
  - confident-but-wrong rate: share of UNFLAGGED lines (shown without an amber outline) that are bad;
  - how many bad lines the flag catches (recall) and how many flagged lines are really bad (precision);
  - calibration on these writers: ECE (10 bins), Brier score and AUROC, with a reliability table.
GNHK-test writers were never seen in training or calibration; CVL is a different dataset entirely, so it
is the stricter check of whether the calibration transfers to new writers.
"""
from __future__ import annotations

import argparse
import json
import math
import sys
from pathlib import Path

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from gradewise_htr.cascade import Calibration  # noqa: E402
from gradewise_htr.metrics import Sample, error_counts  # noqa: E402


def line_cer(ref: str, hyp: str) -> float:
    c = error_counts([Sample(ref, hyp)], "strict")
    return c["char_edits"] / max(c["chars"], 1)


def ece(p: np.ndarray, y: np.ndarray, bins: int = 10) -> tuple[float, list[dict]]:
    edges = np.linspace(0, 1, bins + 1)
    total, table = 0.0, []
    for lo, hi in zip(edges[:-1], edges[1:]):
        m = (p >= lo) & (p < hi if hi < 1 else p <= hi)
        if m.any():
            total += m.mean() * abs(p[m].mean() - y[m].mean())
            table.append({"bin": f"{lo:.1f}-{hi:.1f}", "lines": int(m.sum()), "mean_confidence": round(float(p[m].mean()), 3),
                          "observed_reliable": round(float(y[m].mean()), 3)})
    return float(total), table


def auroc(score: np.ndarray, y: np.ndarray) -> float | None:
    order = np.argsort(score)
    r = np.empty(len(score))
    r[order] = np.arange(1, len(score) + 1)
    pos = y == 1
    n1, n0 = pos.sum(), (~pos).sum()
    return float((r[pos].sum() - n1 * (n1 + 1) / 2) / (n1 * n0)) if n1 and n0 else None


def analyse(path: Path, fast: Calibration, main: Calibration) -> dict:
    rows = [json.loads(l) for l in open(path, encoding="utf-8")]
    conf, low, cer, src = [], [], [], []
    for r in rows:
        cal = fast if r.get("source_model") == "fast" else main
        c = cal(r["mean_logprob"], r["min_prob"], len(r["hyp"]))
        conf.append(c)
        low.append(c < cal.low_threshold)
        cer.append(line_cer(r["ref"], r["hyp"]))
        src.append(r.get("source_model", "main"))
    p, low, cer = np.array(conf), np.array(low), np.array(cer)
    reliable = (cer <= 0.10).astype(int)
    bad, severe, trusted = cer > 0.10, cer > 0.30, ~low
    e, table = ece(p, reliable)
    frac = lambda m, of: float(m[of].mean()) if of.any() else None
    return {
        "file": str(path),
        "lines": len(rows),
        "writers": len({r.get("writer") for r in rows}),
        "from_main_model": float(np.mean([s == "main" for s in src])),
        "flagged_share": float(low.mean()),
        "bad_share": float(bad.mean()),
        "confident_but_wrong": {
            "unflagged_lines": int(trusted.sum()),
            "bad_rate": frac(bad, trusted),
            "badly_wrong_rate": frac(severe, trusted),
            "bad_lines_unflagged": int((bad & trusted).sum()),
        },
        "flag": {
            "recall_of_bad_lines": frac(low, bad),
            "recall_of_badly_wrong_lines": frac(low, severe),
            "precision": frac(bad, low),
        },
        "calibration": {
            "ece": e,
            "brier": float(np.mean((p - reliable) ** 2)),
            "auroc": auroc(p, reliable),
            "mean_confidence": float(p.mean()),
            "observed_reliable_rate": float(reliable.mean()),
            "reliability": table,
        },
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("predictions", nargs="+")
    ap.add_argument("--fast-model", default="models/small")
    ap.add_argument("--main-model", default="models/current")
    ap.add_argument("--out", default="results/confidence-analysis.json")
    a = ap.parse_args()
    fast, main_ = Calibration(a.fast_model), Calibration(a.main_model)
    out = {"thresholds": {"fast": fast.low_threshold, "main": main_.low_threshold}, "sets": [analyse(Path(p), fast, main_) for p in a.predictions]}
    for s in out["sets"]:
        cw, fl, ca = s["confident_but_wrong"], s["flag"], s["calibration"]
        print(f"{Path(s['file']).name}: {s['lines']} lines, {s['writers']} writers | flagged {s['flagged_share']:.1%} | "
              f"unflagged lines bad {cw['bad_rate']:.1%} (badly wrong {cw['badly_wrong_rate']:.1%}) | "
              f"flag catches {fl['recall_of_bad_lines']:.1%} of bad, {fl['recall_of_badly_wrong_lines']:.1%} of badly wrong; precision {fl['precision']:.1%} | "
              f"ECE {ca['ece']:.3f} Brier {ca['brier']:.3f} AUROC {ca['auroc']:.3f} (mean conf {ca['mean_confidence']:.2f} vs observed {ca['observed_reliable_rate']:.2f})")
    Path(a.out).write_text(json.dumps(out, indent=2))
    print(f"wrote {a.out}")


if __name__ == "__main__":
    main()
