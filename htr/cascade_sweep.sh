#!/usr/bin/env bash
# Re-choose the cascade threshold on VALIDATION (E6 addendum): mean of GNHK-val strict CER and CVL-val content CER.
# Usage: bash cascade_sweep.sh <fast_tag> <fast_model_dir> <main_gnhk_val_name> <main_cvl_val_name> <main_model_dir>
cd "$(dirname "$0")"
PY=.venv/Scripts/python
FT=$1; FM=$2; MG=$3; MC=$4; MM=$5
for T in 0.6 0.7 0.8 0.9; do
  g=$($PY -m gradewise_htr.cascade --fast results/gnhk-val__$FT.predictions.jsonl --fast-model $FM --main results/$MG.predictions.jsonl --main-model $MM --threshold $T --name gnhk-val__cascade-t$T 2>/dev/null | tail -1)
  c=$($PY -m gradewise_htr.cascade --fast results/cvl-val__$FT.predictions.jsonl --fast-model $FM --main results/$MC.predictions.jsonl --main-model $MM --threshold $T --name cvl-val__cascade-t$T 2>/dev/null | tail -1)
  echo "t=$T | GNHK val: $g"
  echo "t=$T | CVL val:  $c"
done
