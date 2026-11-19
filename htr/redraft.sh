#!/usr/bin/env bash
# Re-draft every annotation line with the deployed model, then load the drafts into the app.
set -uo pipefail
cd "$(dirname "$0")"
echo "=== $(date +%H:%M:%S) draft"; .venv/Scripts/python -m gradewise_htr.ingest draft --out data/work/custom --model models/current --batch-size 16 || { echo FAILED; exit 1; }
echo "=== $(date +%H:%M:%S) import"; (cd ../server && npx tsx scripts/htr-import.ts) || { echo FAILED; exit 1; }
echo "=== $(date +%H:%M:%S) ALL DONE"
