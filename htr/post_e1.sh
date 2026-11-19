#!/usr/bin/env bash
# Evaluate, calibrate and deploy the E1 checkpoint (1 epoch on GNHK, step 340), then prepare annotation drafts.
# Every step logs to post_e1.log; numbers land in results/. Launched detached so it survives the IDE session.
set -uo pipefail
cd "$(dirname "$0")"
PY=.venv/Scripts/python
RUN=models/runs/e1-gnhk-small/best
step() { echo "=== $(date +%H:%M:%S) $*"; }
run() { "$@" || { echo "FAILED: $*"; exit 1; }; }
step "1 pretrained on GNHK test";  run $PY -m gradewise_htr.evaluate run --model microsoft/trocr-small-handwritten --manifest data/processed/gnhk/manifest.jsonl:test --name gnhk-test__pretrained-small --batch-size 16
step "2 E1 on GNHK test";          run $PY -m gradewise_htr.evaluate run --model $RUN --manifest data/processed/gnhk/manifest.jsonl:test --name gnhk-test__e1 --batch-size 16
step "3 paired comparison";        run $PY -m gradewise_htr.evaluate compare results/gnhk-test__pretrained-small.predictions.jsonl results/gnhk-test__e1.predictions.jsonl --out results/compare__gnhk-test__pretrained-vs-e1.json
step "4 E1 on GNHK val";           run $PY -m gradewise_htr.evaluate run --model $RUN --manifest data/processed/gnhk/manifest.jsonl:val --name gnhk-val__e1 --batch-size 16
step "5 calibrate";                run $PY -m gradewise_htr.calibrate --val results/gnhk-val__e1.predictions.jsonl --test results/gnhk-test__e1.predictions.jsonl --model-dir $RUN
step "6 publish";                  run $PY -m gradewise_htr.publish --run $RUN --eval results/gnhk-test__e1.metrics.json --baseline results/gnhk-test__pretrained-small.metrics.json --dataset GNHK --trained-on "GNHK train lines (5,401), 1 epoch on CPU"
step "7 re-segment contributors";  run $PY -m gradewise_htr.ingest segment --raw data/raw --out data/work/custom --force
step "8 draft contributors";       run $PY -m gradewise_htr.ingest draft --out data/work/custom --model models/current --batch-size 16
step "9 import";                   run bash -c "cd ../server && npx tsx scripts/htr-import.ts"
step "10 end-to-end GNHK test";    run $PY -m gradewise_htr.eval_pipeline --model models/current --pages 60 --exclude eng_EU_048.jpg,eng_EU_094.jpg --name e2e-gnhk-test__e1
step "11 int8 E1 on GNHK test";    run $PY -m gradewise_htr.evaluate run --model $RUN --quantize --manifest data/processed/gnhk/manifest.jsonl:test --name gnhk-test__e1-int8 --batch-size 16
step "12 int8 vs fp32";            run $PY -m gradewise_htr.evaluate compare results/gnhk-test__e1.predictions.jsonl results/gnhk-test__e1-int8.predictions.jsonl --out results/compare__gnhk-test__e1-vs-int8.json
step "ALL DONE"
