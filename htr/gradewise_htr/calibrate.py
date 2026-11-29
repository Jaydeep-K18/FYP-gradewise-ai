"""Calibrate line confidence on held-out VALIDATION predictions; report on TEST.

    python -m gradewise_htr.calibrate --val results/<name>-val.predictions.jsonl \
        --test results/<name>-test.predictions.jsonl --model-dir models/current

Target: P(line is reliable) where reliable := line strict CER <= 10%.
Model: logistic regression on (mean token log-prob, min token prob, log length).
Threshold: the lowest confidence t such that, on VALIDATION, lines with
confidence >= t have a bad-line rate <= --max-bad-rate (default 10%); lines
below t are flagged low-confidence and routed to the teacher.
Writes <model-dir>/calibration.json, which htr-service then uses.
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import numpy as np
from sklearn.linear_model import LogisticRegression

from .enhance import calibration_file
from .metrics import Sample, error_counts

FEATURES = ["mean_logprob", "min_prob", "log_len"]


def load(p):
    rows = [json.loads(l) for l in open(p, encoding="utf-8")]
    X, y = [], []
    for r in rows:
        X.append([r["mean_logprob"], r["min_prob"], math.log1p(len(r["hyp"]))])
        c = error_counts([Sample(r["ref"], r["hyp"])], "strict")
        y.append(int(c["char_edits"] / max(c["chars"], 1) <= 0.10))
    X = np.nan_to_num(np.array(X, dtype=float), neginf=-20.0)
    return X, np.array(y)


def ece(p, y, bins=10):
    edges = np.linspace(0, 1, bins + 1); e = 0.0
    for lo, hi in zip(edges[:-1], edges[1:]):
        m = (p >= lo) & (p < hi if hi < 1 else p <= hi)
        if m.any():
            e += m.mean() * abs(p[m].mean() - y[m].mean())
    return float(e)


def auroc(score, y):
    order = np.argsort(score); r = np.empty(len(score)); r[order] = np.arange(1, len(score) + 1)
    pos = y == 1; n1, n0 = pos.sum(), (~pos).sum()
    return float((r[pos].sum() - n1 * (n1 + 1) / 2) / (n1 * n0)) if n1 and n0 else None


def risk_coverage(p, y):
    """Bad-line rate among the most confident k lines, for every k; AURC = mean."""
    order = np.argsort(-p); bad = 1 - y[order]
    risk = np.cumsum(bad) / np.arange(1, len(bad) + 1)
    return float(risk.mean()), risk


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--val", required=True)
    ap.add_argument("--test", default=None, help="held-out predictions for the report (the fit never uses them)")
    ap.add_argument("--model-dir", required=True); ap.add_argument("--max-bad-rate", type=float, default=0.10)
    ap.add_argument("--enhance", default="none", help="crop cleaning the predictions were made with (enhance.py)")
    a = ap.parse_args()
    Xv, yv = load(a.val)
    lr = LogisticRegression(C=1.0, max_iter=1000).fit(Xv, yv)
    pv = lr.predict_proba(Xv)[:, 1]
    # threshold on validation
    t_best = 1.0
    for t in np.unique(np.round(pv, 4))[::-1]:
        keep = pv >= t
        if keep.sum() >= 10 and 1 - yv[keep].mean() <= a.max_bad_rate:
            t_best = float(t)
    report = test_report(lr, a.test, t_best, len(yv)) if a.test else {"val_lines": int(len(yv)), "test": None}
    cal = {"type": "logistic", "features": FEATURES, "coef": lr.coef_[0].tolist(), "intercept": float(lr.intercept_[0]),
           "lowThreshold": t_best, "fitOn": a.val, "report": report}
    cal["enhance"] = a.enhance
    Path(a.model_dir, calibration_file(a.enhance)).write_text(json.dumps(cal, indent=2))
    print(json.dumps(report, indent=2))


def test_report(lr, test_path: str, t_best: float, n_val: int) -> dict:
    Xt, yt = load(test_path)
    pt = lr.predict_proba(Xt)[:, 1]
    keep_t = pt >= t_best
    raw_t = np.exp(Xt[:, 0])
    aurc, _ = risk_coverage(pt, yt)
    return {
        "target": "P(line strict CER <= 10%)", "features": FEATURES,
        "val_lines": int(n_val), "test_lines": int(len(yt)),
        "test_reliable_rate": float(yt.mean()),
        "test": {
            "auroc_calibrated": auroc(pt, yt), "auroc_raw_geomean_prob": auroc(raw_t, yt),
            "ece_calibrated": ece(pt, yt), "ece_raw_geomean_prob": ece(raw_t, yt),
            "brier": float(np.mean((pt - yt) ** 2)), "aurc": aurc,
            "threshold": t_best, "coverage_at_threshold": float(keep_t.mean()),
            "bad_rate_above_threshold": float(1 - yt[keep_t].mean()) if keep_t.any() else None,
            "bad_rate_below_threshold": float(1 - yt[~keep_t].mean()) if (~keep_t).any() else None,
        },
    }


if __name__ == "__main__":
    main()
