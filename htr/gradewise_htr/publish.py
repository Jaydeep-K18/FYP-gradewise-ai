"""Deploy a trained checkpoint as models/current with a model card of MEASURED results.

    python -m gradewise_htr.publish --run models/runs/e1-gnhk-small/best \
        --eval results/gnhk-test__e1.metrics.json --baseline results/gnhk-test__pretrained-small.metrics.json \
        --trained-on "GNHK train (5,401 lines)"

The card only copies numbers from metrics files produced by evaluate.py; it
never accepts typed-in figures.
"""
from __future__ import annotations

import argparse
import json
import shutil
import time
from pathlib import Path


def evaluation_entry(m: dict, base: dict | None, dataset: str, split: str) -> dict:
    s = m["strict"]
    return {
        "dataset": dataset, "split": split, "lines": m["lines"], "cer": s["cer"], "wer": s["wer"],
        "contentCer": m["content"]["cer"], "cerCi95": s.get("cer_ci95"),
        "baselineModel": base["model"] if base else None,
        "baselineCer": base["strict"]["cer"] if base else None,
        "baselineWer": base["strict"]["wer"] if base else None,
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--run", required=True)
    ap.add_argument("--eval", action="append", required=True, help="metrics.json from evaluate.py (first = headline)")
    ap.add_argument("--baseline", action="append", default=[], help="baseline metrics.json, same order as --eval")
    ap.add_argument("--dataset", action="append", default=[], help="display name per --eval, e.g. GNHK")
    ap.add_argument("--trained-on", required=True)
    ap.add_argument("--dest", default="models/current")
    ap.add_argument("--latency-from", default=None, help="metrics.json of a CPU run, for cpuSecondsPerLine")
    a = ap.parse_args()
    run, dest = Path(a.run), Path(a.dest)
    meta = json.loads((run / "gradewise_model.json").read_text())
    if dest.exists():
        shutil.rmtree(dest)
    shutil.copytree(run, dest)
    evals = []
    for i, e in enumerate(a.eval):
        m = json.loads(Path(e).read_text())
        b = json.loads(Path(a.baseline[i]).read_text()) if i < len(a.baseline) else None
        if b:
            assert b["lines"] == m["lines"] and b["manifest"] == m["manifest"], "baseline must use the same test lines"
        name = a.dataset[i] if i < len(a.dataset) else Path(m["manifest"].split(":")[0]).parent.name
        split = m["manifest"].split(":")[1] if ":" in m["manifest"] else "all"
        evals.append(evaluation_entry(m, b, name, split))
    first = json.loads(Path(a.eval[0]).read_text())
    card = {
        "version": meta["version"], "baseModel": meta["base_model"], "trainedOn": a.trained_on,
        "createdAt": time.strftime("%Y-%m-%dT%H:%M:%S"), "calibrated": (dest / "calibration.json").exists(),
        "cpuSecondsPerLine": (json.loads(Path(a.latency_from).read_text()) if a.latency_from else first).get("latency_s_per_line")
        if (a.latency_from or first.get("device", "cpu") == "cpu") else None,
        "evaluation": evals,
        "sources": {"run": str(run), "eval": a.eval, "baseline": a.baseline},
    }
    (dest / "model_card.json").write_text(json.dumps(card, indent=2))
    print(json.dumps(card, indent=2))


if __name__ == "__main__":
    main()
