#!/usr/bin/env bash
# E6 follow-up: (1) test the validation-chosen small model (alpha 0.75) on GNHK test + CVL test;
# (2) base sweep on validation for alpha 0.75 and 0.50 (0 and 0.25 skipped for CPU time; disclosed),
#     plus CVL val for alpha 1 (GNHK val for alpha 1 already exists: gnhk-val__e4gpu-gnhk-base-8ep).
cd "$(dirname "$0")"
PY=.venv/Scripts/python
E="$PY -m gradewise_htr.evaluate run --batch-size 16"
echo "=== $(date +%T) small a0.75 test"
$E --model models/wise/small-a0.75 --manifest data/processed/gnhk/manifest.jsonl:test --name gnhk-test__wise-small-a0.75 2>&1 | tail -1
$E --model models/wise/small-a0.75 --manifest data/processed/cvl/manifest.jsonl --name cvl-test__wise-small-a0.75 2>&1 | tail -1
echo "=== $(date +%T) base a1.00 cvl val"
$E --model models/current --manifest data/processed/cvl-val/manifest.jsonl:val --name cvl-val__wise-base-a1.00 2>&1 | tail -1
ALPHAS="0.75 0.50" bash wise_sweep.sh base
echo "=== $(date +%T) FOLLOWUP DONE"
