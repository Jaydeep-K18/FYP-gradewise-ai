#!/usr/bin/env bash
# E7 confirmation for the mode chosen on validation (enhance_sweep.sh):
#  1. main model on GNHK val with the mode -> both models' calibration-<mode>.json (fit on GNHK val only)
#  2. both models on GNHK test and CVL test with the mode -> offline cascade at 0.8
#  3. paired bootstrap against the deployed cascade's predictions on the same lines
# Usage: E=flat bash enhance_confirm.sh   (logs to enhance_confirm.log)
cd "$(dirname "$0")"
PY=.venv/Scripts/python
E=${E:?set E to the chosen mode}
run() { $PY -m gradewise_htr.evaluate run --model $1 --manifest $2 --name $3 --enhance $E --batch-size 16 2>&1 | tail -1; }

echo "=== $(date +%T) calibration (GNHK val)"
[ -f results/gnhk-val__enh-small-$E.predictions.jsonl ] || run models/small data/processed/gnhk/manifest.jsonl:val gnhk-val__enh-small-$E
run models/current data/processed/gnhk/manifest.jsonl:val gnhk-val__enh-base-$E
$PY -m gradewise_htr.calibrate --val results/gnhk-val__enh-small-$E.predictions.jsonl --model-dir models/small --enhance $E | tail -3
$PY -m gradewise_htr.calibrate --val results/gnhk-val__enh-base-$E.predictions.jsonl --model-dir models/current --enhance $E | tail -3

for SET in gnhk cvl; do
  if [ $SET = gnhk ]; then MAN=data/processed/gnhk/manifest.jsonl:test; else MAN=data/processed/cvl/manifest.jsonl:test; fi
  echo "=== $(date +%T) $SET test"
  run models/small $MAN $SET-test__enh-small-$E
  run models/current $MAN $SET-test__enh-base-$E
  $PY -m gradewise_htr.cascade --fast results/$SET-test__enh-small-$E.predictions.jsonl --fast-model models/small \
      --main results/$SET-test__enh-base-$E.predictions.jsonl --main-model models/current --threshold 0.8 \
      --enhance $E --name $SET-test__enh-cascade-$E
  $PY -m gradewise_htr.evaluate compare results/$SET-test__deployed-cascade.predictions.jsonl \
      results/$SET-test__enh-cascade-$E.predictions.jsonl --out results/compare__$SET-test__cascade-vs-enh-$E.json \
      | $PY -c "import json,sys; d=json.load(sys.stdin); print({k: d[k] for k in ('strict','content')})"
done
echo "=== $(date +%T) ALL DONE"
