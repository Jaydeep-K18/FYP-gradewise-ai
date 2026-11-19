#!/usr/bin/env bash
# Unseen-writer benchmark: every model on the same 566 CVL test lines (CPU). Logs to eval_cvl.log.
cd "$(dirname "$0")"
PY=.venv/Scripts/python
M=data/processed/cvl/manifest.jsonl
for spec in "pretrained-small microsoft/trocr-small-handwritten" "e1gpu-small models/runs/e1gpu-gnhk-small/best" "pretrained-base microsoft/trocr-base-handwritten" "e4gpu-base models/runs/e4gpu-gnhk-base-8ep/best"; do
  set -- $spec
  echo "=== $(date +%T) $1"
  $PY -m gradewise_htr.evaluate run --model $2 --manifest $M --name cvl-test__$1 --batch-size 16 2>&1 | tail -1
done
$PY -m gradewise_htr.evaluate compare results/cvl-test__pretrained-small.predictions.jsonl results/cvl-test__e1gpu-small.predictions.jsonl --out results/compare__cvl__pretrained-small-vs-e1gpu.json > /dev/null
$PY -m gradewise_htr.evaluate compare results/cvl-test__pretrained-base.predictions.jsonl results/cvl-test__e4gpu-base.predictions.jsonl --out results/compare__cvl__pretrained-base-vs-e4gpu.json > /dev/null
$PY -m gradewise_htr.evaluate compare results/cvl-test__e1gpu-small.predictions.jsonl results/cvl-test__e4gpu-base.predictions.jsonl --out results/compare__cvl__e1gpu-vs-e4gpu.json > /dev/null
echo "=== $(date +%T) ALL DONE"
