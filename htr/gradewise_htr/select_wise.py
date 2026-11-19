"""Apply the pre-registered E6 selection rule (docs/research/htr-experiments.md) to validation metrics.

Score(alpha) = mean(GNHK-val strict CER, CVL-val content CER). Lowest score wins; when two alphas are
within 0.2 CER points, the larger alpha (closer to the fine-tuned model) is preferred.

    python -m gradewise_htr.select_wise --size small --alphas 0.00 0.25 0.50 0.75 1.00
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

GNHK_VAL_ALIAS = {("base", "1.00"): "gnhk-val__e4gpu-gnhk-base-8ep"}


def score(size: str, alpha: str) -> tuple[float, float, float]:
    g_name = GNHK_VAL_ALIAS.get((size, alpha), f"gnhk-val__wise-{size}-a{alpha}")
    g = json.loads(Path("results", f"{g_name}.metrics.json").read_text())["strict"]["cer"]
    c = json.loads(Path("results", f"cvl-val__wise-{size}-a{alpha}.metrics.json").read_text())["content"]["cer"]
    return (g + c) / 2, g, c


def choose(scores: dict[str, float], tol: float = 0.002) -> str:
    best = min(scores.values())
    return max(a for a, s in scores.items() if s - best <= tol)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--size", choices=["small", "base"], required=True)
    ap.add_argument("--alphas", nargs="+", required=True)
    a = ap.parse_args()
    rows = {al: score(a.size, al) for al in a.alphas}
    for al, (s, g, c) in rows.items():
        print(f"alpha {al}: GNHK-val strict {g:.4f}  CVL-val content {c:.4f}  mean {s:.4f}")
    pick = choose({al: r[0] for al, r in rows.items()})
    print(f"chosen alpha: {pick}")


if __name__ == "__main__":
    main()
