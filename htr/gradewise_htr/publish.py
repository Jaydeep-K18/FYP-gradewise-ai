"""Deploy a trained checkpoint as models/current with a model card of MEASURED results.

    python -m gradewise_htr.publish --run models/runs/e1-gnhk-small/best \
        --eval results/gnhk-test__e1.metrics.json --baseline results/gnhk-test__pretrained-small.metrics.json \
        --trained-on "GNHK train (5,401 lines)"

Add measured results of an already deployed model (no copy), e.g. on cleaned crops:

    python -m gradewise_htr.publish --add-to models/current         --eval results/gnhk-test__enh-base-flat.metrics.json --dataset "GNHK, cleaned crops"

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


def build_evals(a) -> list[dict]:
    evals = []
    for i, e in enumerate(a.eval):
        m = json.loads(Path(e).read_text())
        b = json.loads(Path(a.baseline[i]).read_text()) if i < len(a.baseline) else None
        if b:
            assert b["lines"] == m["lines"] and b["manifest"] == m["manifest"], "baseline must use the same test lines"
        name = a.dataset[i] if i < len(a.dataset) else Path(m["manifest"].split(":")[0]).parent.name
        split = m["manifest"].split(":")[1] if ":" in m["manifest"] else "all"
        evals.append(evaluation_entry(m, b, name, split))
    return evals


def add_to(dest: Path, a) -> None:
    """Append measured evaluations to a deployed model's card; an entry with the same dataset
    and split is replaced, never duplicated. The headline (first) entry is kept."""
    card_file = dest / "model_card.json"
    card = json.loads(card_file.read_text())
    new = build_evals(a)
    keys = {(e["dataset"], e["split"]) for e in new}
    card["evaluation"] = [e for e in card["evaluation"] if (e["dataset"], e["split"]) not in keys] + new
    added = card.setdefault("sources", {}).setdefault("added", [])
    added += [e for e in a.eval + a.baseline if e not in added]
    card_file.write_text(json.dumps(card, indent=2))
    print(json.dumps(card["evaluation"], indent=2))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--run", default=None, help="checkpoint to deploy (copied to --dest)")
    ap.add_argument("--add-to", default=None, help="deployed model folder whose card gets these evaluations (no copy)")
    ap.add_argument("--eval", action="append", required=True, help="metrics.json from evaluate.py (first = headline)")
    ap.add_argument("--baseline", action="append", default=[], help="baseline metrics.json, same order as --eval")
    ap.add_argument("--dataset", action="append", default=[], help="display name per --eval, e.g. GNHK")
    ap.add_argument("--trained-on", default=None)
    ap.add_argument("--dest", default="models/current")
    ap.add_argument("--latency-from", default=None, help="metrics.json of a CPU run, for cpuSecondsPerLine")
    a = ap.parse_args()
    if a.add_to:
        return add_to(Path(a.add_to), a)
    if not (a.run and a.trained_on):
        ap.error("--run and --trained-on are required unless --add-to is given")
    run, dest = Path(a.run), Path(a.dest)
    meta = json.loads((run / "gradewise_model.json").read_text())
    if dest.exists():
        shutil.rmtree(dest)
    shutil.copytree(run, dest)
    evals = build_evals(a)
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
