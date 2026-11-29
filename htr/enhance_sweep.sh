#!/usr/bin/env bash
# E7: line-crop cleaning (gradewise_htr/enhance.py). Chosen on VALIDATION only, with the deployed
# first-pass model (models/small = WiSE small a0.75): GNHK val (474 lines) + CVL val (216 lines).
# The "none" baselines are the existing *__wise-small-a0.75 runs (same model, same lines).
# Usage: bash enhance_sweep.sh   (logs to enhance_sweep.log)
cd "$(dirname "$0")"
PY=.venv/Scripts/python
M=${MODEL:-models/small}
TAG=${TAG:-small}
for E in ${MODES:-flat faint rules both}; do
  echo "=== $(date +%T) $TAG enhance=$E"
  $PY -m gradewise_htr.evaluate run --model $M --manifest data/processed/gnhk/manifest.jsonl:val --name gnhk-val__enh-$TAG-$E --enhance $E --batch-size 16 2>&1 | tail -1
  $PY -m gradewise_htr.evaluate run --model $M --manifest data/processed/cvl-val/manifest.jsonl:val --name cvl-val__enh-$TAG-$E --enhance $E --batch-size 16 2>&1 | tail -1
done
echo "=== $(date +%T) ALL DONE"
