#!/usr/bin/env bash
# WiSE-FT sweep (see docs/research/htr-experiments.md, E6). alpha is chosen on VALIDATION only:
# GNHK val (474 lines, fine-tuning domain) + CVL val (216 lines from 27 CVL train-set writers).
# Usage: bash wise_sweep.sh small|base   (logs to wise_sweep_<size>.log)
cd "$(dirname "$0")"
PY=.venv/Scripts/python
SIZE=${1:-small}
if [ "$SIZE" = small ]; then PRE=microsoft/trocr-small-handwritten; FT=models/runs/e1gpu-gnhk-small/best; else PRE=microsoft/trocr-base-handwritten; FT=models/runs/e4gpu-gnhk-base-8ep/best; fi
for A in ${ALPHAS:-0.00 0.25 0.50 0.75 1.00}; do
  case $A in 0.00) M=$PRE ;; 1.00) M=$FT ;; *) M=models/wise/$SIZE-a$A
     [ -f $M/config.json ] || $PY -m gradewise_htr.wise --pre $PRE --ft $FT --alpha $A --out $M ;; esac
  echo "=== $(date +%T) $SIZE alpha $A ($M)"
  $PY -m gradewise_htr.evaluate run --model $M --manifest data/processed/gnhk/manifest.jsonl:val --name gnhk-val__wise-$SIZE-a$A --batch-size 16 2>&1 | tail -1
  $PY -m gradewise_htr.evaluate run --model $M --manifest data/processed/cvl-val/manifest.jsonl:val --name cvl-val__wise-$SIZE-a$A --batch-size 16 2>&1 | tail -1
done
echo "=== $(date +%T) ALL DONE"
