"""Confidence-based two-model cascade (threshold chosen on GNHK val + CVL val, 2026-11-19: 0.8).

Run the fast model (TrOCR-small) on every line. Where its calibrated confidence is below `threshold`,
also run the accurate model (TrOCR-base) and keep whichever reading has the higher calibrated
confidence. Both confidences estimate the same quantity, P(line CER <= 10%), so they are comparable.

Offline (from saved predictions, e.g. to evaluate on a new test set):
    python -m gradewise_htr.cascade --fast results/X__small.predictions.jsonl --fast-model models/small \
        --main results/X__base.predictions.jsonl --main-model models/current --threshold 0.8 --name X__cascade
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path


class Calibration:
    def __init__(self, model_dir: str | Path, enhance: str = "none"):
        from .enhance import calibration_file
        p = Path(model_dir) / calibration_file(enhance)
        self.cfg = json.loads(p.read_text()) if p.exists() else None

    @property
    def low_threshold(self) -> float:
        return float(self.cfg["lowThreshold"]) if self.cfg else 0.6

    def __call__(self, mean_lp: float, min_p: float, n_chars: int) -> float:
        if not math.isfinite(mean_lp):
            mean_lp = -20.0
        if not self.cfg:
            return math.exp(mean_lp)
        feats = {"mean_logprob": mean_lp, "min_prob": min_p, "log_len": math.log1p(n_chars)}
        z = self.cfg["intercept"] + sum(c * feats[f] for c, f in zip(self.cfg["coef"], self.cfg["features"]))
        return 1 / (1 + math.exp(-z))


def choose(fast: dict, fast_conf: float, main: dict | None, main_conf: float | None) -> tuple[dict, float, str]:
    """Pick the reading with the higher calibrated confidence ("fast" wins ties)."""
    if main is None or main_conf is None or fast_conf >= main_conf:
        return fast, fast_conf, "fast"
    return main, main_conf, "main"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--fast", required=True); ap.add_argument("--fast-model", required=True)
    ap.add_argument("--main", required=True); ap.add_argument("--main-model", required=True)
    ap.add_argument("--threshold", type=float, default=0.8); ap.add_argument("--name", required=True)
    ap.add_argument("--enhance", default="none", help="crop cleaning both prediction files were made with")
    a = ap.parse_args()
    from .evaluate import load_dictionary, summarise
    load = lambda p: {r["id"]: r for r in (json.loads(l) for l in open(p, encoding="utf-8"))}
    F, M = load(a.fast), load(a.main)
    cf, cm = Calibration(a.fast_model, a.enhance), Calibration(a.main_model, a.enhance)
    rows, calls = [], 0
    for i in sorted(set(F) & set(M)):
        f = F[i]; fc = cf(f["mean_logprob"], f["min_prob"], len(f["hyp"]))
        if fc >= a.threshold:
            pick, src = f, "fast"
        else:
            calls += 1
            m = M[i]; mc = cm(m["mean_logprob"], m["min_prob"], len(m["hyp"]))
            pick, _, src = choose(f, fc, m, mc)
        r = dict(pick); r["source_model"] = src; rows.append(r)
    out = Path("results") / f"{a.name}.predictions.jsonl"
    with open(out, "w", encoding="utf-8") as fh:
        for r in rows:
            fh.write(json.dumps(r, ensure_ascii=False) + "\n")
    metrics = summarise(rows, load_dictionary())
    metrics.update({"name": a.name, "model": f"cascade({a.fast_model} -> {a.main_model} @ {a.threshold})", "enhance": a.enhance,
                    "main_model_share": calls / max(len(rows), 1)})
    Path("results", f"{a.name}.metrics.json").write_text(json.dumps(metrics, indent=2))
    s = metrics["strict"]; c = metrics["content"]
    print(f"{a.name}: CER {s['cer']:.4f} WER {s['wer']:.4f} | content CER {c['cer']:.4f} WER {c['wer']:.4f} | main model on {calls}/{len(rows)} lines")


if __name__ == "__main__":
    main()
