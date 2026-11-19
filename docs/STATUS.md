# GradeWise AI — Status

Last updated: 2026-11-19, 13:40.

## Direction

The core research component is **our own fine-tuned handwriting recogniser (HTR)**, evaluated with CER/WER on real handwriting. Gemini never reads handwriting on the default path. It only grades transcribed text, and is kept as a separately labelled vision baseline (`TRANSCRIPTION_ENGINE=gemini-vision`).

## Results so far

Details are in `docs/research/htr-experiments.md`. GNHK test set: 1,906 lines that were never used for training or model selection.

| Model | Trained where | Test CER [95% CI] | Test WER | CPU s/line |
|---|---|---|---|---|
| TrOCR-small, pretrained | — | 36.1% [31.1, 41.6] | 75.4% | 0.57 |
| TrOCR-base, pretrained | — | 31.8% [27.6, 36.3] | 69.0% | — |
| E1: small, 1 epoch | laptop CPU, 85 min | 18.6% [16.0, 21.5] | 45.9% | 0.61 |
| E1-GPU: small, 8 epochs (`models/small`) | Colab T4, 14 min | 14.2% [12.0, 17.2] | 37.7% | 0.44 |
| E3: small, 16 epochs | Colab T4, 27 min | 15.2% [12.6, 18.4] | 38.5% | — |
| **E4: base, 8 epochs — deployed (`models/current`)** | Colab T4, 47 min | **13.2% [11.0, 15.7]** | **35.2%** | 2.55 |

Other measured results:
- **Calibrated line confidence** (deployed model): ECE 0.235 → 0.058.
- **End-to-end pages** (our segmentation + E1): 22.1% CER, against 18.6% on ground-truth line crops.
- **int8 quantisation:** rejected (+10.7 CER points).
- **Real-document workflow test** (W001, 2 pages): the HTR path works end to end, and all uncertain answers go to required review. Both public-data models read this writer poorly (56–57 of 62 lines low-confidence), which motivates E2.

## Done and verified

- **Dataset audit:** `docs/research/dataset-audit.md`.
- **HTR package** (`htr/`): segmentation, recogniser, ingest, GNHK conversion, training, evaluation, calibration, leave-one-writer-out experiment, Colab notebook and bundle, `htr-service`. 16 pytest tests.
- **Annotation workspace** (app → Handwriting data): 5,497 lines with drafts, consent per writer, verbatim transcription with history, crop snapshots at decision time, immutable releases that exclude personal data.
- **Integration:** worker → htr-service, rule-based question association (including margin numbers), text-only grading, confidence-based review routing, line boxes on the scan in the review UI, and a model card on the dashboard. The app runs without a Gemini key (manual-marking fallback).
- **Tests:** server 46 and client 51 passing. Typecheck clean. Production build OK.
- **Deployment:** root `Dockerfile`, `htr/Dockerfile`, `docker-compose.yml`, `docs/deployment.md`. Both images were built and smoke-tested locally on Docker 29.8 (production mode, auth, token, real 2-page transcription).
- **Corrections from the audit:**
  - Synthetic demo files and database records deleted.
  - Mock provider allowed in tests only.
  - Second read replaced by HTR confidence.
  - No model guesses regions, question numbers or identity on the HTR path.

## Blocked on the user

1. **Verify contributor lines** (app → Handwriting data). Record consent for W001–W003, verify about 300 prose lines per writer, and create a release (e.g. `hw-v1`). This unlocks **E2**, the leave-one-writer-out fine-tune on real student handwriting, which is the main research result still missing. It runs on Colab:
   ```
   python -m gradewise_htr.bundle --release data/releases/hw-v1 --out colab_bundle.zip
   python -m gradewise_htr.experiment lowo --release data/releases/hw-v1 --init <E4 or E1-GPU best> --replay data/processed/gnhk/manifest.jsonl:train --name e2 --epochs 6 --device cuda --fp16
   ```
2. **Revoke the old Gemini key** (it was exposed in `CLAUDE.md`, and a stale worker used it on 2026-11-19). Put a new key in `server/.env` only when you want AI grading.
3. **Deploy online.** This needs a host account. The recommended setup is one 2–4 vCPU / 4 GB VM running `docker compose` (`docs/deployment.md`). Free platform tiers do not fit htr-service.
4. **Optional clean-up:**
   - `Untitled4.ipynb` (an empty scratch notebook) in your Drive.
   - The four `htr_*.zip` files in Downloads (already extracted to `htr/models/runs` and `htr/results`).
   - Two Colab tabs in Chrome with unsaved scratch edits, which can be discarded.

## Next (after E2)

E2 results → re-calibrate confidence on contributor validation lines → re-deploy the best model → grading agreement study against teacher marks (needs teacher-marked papers) → online deployment.
