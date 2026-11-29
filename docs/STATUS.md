# GradeWise AI — Status

Last updated: 2026-11-20, 13:45.

## Direction

The core research component is **our own fine-tuned handwriting recogniser (HTR)**, evaluated with CER/WER on real handwriting, including writers it has never seen. Gemini never reads handwriting on the default path. It only grades transcribed text, and is kept as a separately labelled vision baseline (`TRANSCRIPTION_ENGINE=gemini-vision`).

## Deployed recogniser (local; chosen on validation only)

- **Segmentation S2:** text detector + two-pass ink assignment. Margin lines are removed, titles and margin labels are kept on their lines, and the page reports **ink coverage**.
- **Cascade:**
  1. `models/small`, WiSE-FT TrOCR-small (α 0.75), reads every line.
  2. Where its calibrated confidence is below 0.8, `models/current`, WiSE-FT TrOCR-base (α 0.75), re-reads the line.
  3. The more confident reading is kept.
  - Both models are calibrated. Each line records which model produced it.
- **Greedy decoding:** beam search (width 4) was no better on validation (13.23% vs 13.20% CER) and is 50% slower.
- **Line-crop cleaning (E7, 2026-11-20): tried, not deployed.** Evening out each crop's background and stretching its contrast (`flat`):
  - Helped on ground-truth crops: cascade GNHK strict CER 11.94% → 11.74% (not significant), CVL content CER 8.11% → 7.66% (significant).
  - Made full pages read through the segmenter **worse**: 60 GNHK test pages, 16.8% → 17.7% CER, 1.3 points [0.5, 2.4] on a page bootstrap.
  - Off by default. `HTR_ENHANCE=flat` keeps it available for experiments on contributor lines.

## Results

Details are in `docs/research/htr-experiments.md`. No test number was used for any choice.

**Line level.** GNHK test: 1,906 lines. CVL test: 566 lines from 283 writers never used anywhere.

| Model | GNHK test strict CER | CVL test content CER (unseen writers) |
|---|---|---|
| TrOCR-small, pretrained | 36.1% | 7.8% |
| TrOCR-base, pretrained | 31.8% | 6.6% |
| E1-GPU: small fine-tuned on GNHK | 14.2% | 12.7% |
| E4: base fine-tuned on GNHK (deployed until today) | 13.2% | 11.0% |
| **WiSE small (α 0.75)** | **14.1%** | **9.6%** |
| **WiSE base (α 0.75), main model** | **12.1%** | **7.9%** |
| **Deployed cascade (small → base, t = 0.8)** | **11.9%** | **8.1%** |

- **Fine-tuning hurt on unseen writers.** It made both sizes significantly worse on CVL, by 4.9 and 4.3 points. The GNHK models had specialised to phone photos.
- **WiSE-FT fixes most of that without training.** Weight interpolation between the pretrained and fine-tuned models helps both sizes, with no in-domain loss:
  - Small: CVL −3.05 points [−3.56, −2.54].
  - Base vs E4: CVL −3.02 [−3.51, −2.55] and GNHK −1.05 [−1.45, −0.71].

**Validation (selection).**

| Configuration | GNHK val | CVL val |
|---|---|---|
| WiSE base | 9.62% | 8.40% |
| E4 | 10.38% | 11.53% |
| Cascade at 0.8 | 9.49% | 8.46% |

The cascade at 0.8 matches WiSE base while re-reading only about 66% of lines with base.

**End-to-end pages** (60 GNHK test pages, small model):

| Segmenter | Line precision | CER |
|---|---|---|
| Previous | 57.4% | 19.65% |
| S2 | 66.5% | 18.70% |

- The CER gain is not statistically significant on GNHK (page bootstrap). S2 fixes the fragmenting seen on ruled notebook pages.
- **Deployed system end to end** (S2 + cascade): **16.8% CER**, 38.3% WER. Previously 19.65% / 42.2%.

**Real paper** (W001, 2 pages, through the app):
- Answers located: 5 of 5, previously 3.
- Low-confidence lines: 71%, previously 90%.
- Every answer is still routed to required review. Many lines on this writer remain wrong.

**Calibration** of the deployed base model: ECE 0.217 raw → 0.033 calibrated, AUROC 0.88 on test. **int8 quantisation:** rejected (+10.7 CER points).

## Done and verified

- **HTR package** (`htr/`):
  - Segmentation (S2), cascade recogniser, calibration, WiSE-FT (`wise.py`, `select_wise.py`).
  - External CVL benchmark (`cvl.py`, HTTP range sampling), end-to-end evaluator with cascade and coverage.
  - Training (Colab T4), leave-one-writer-out experiment, `htr-service`. 20 pytest tests.
- **Grading pipeline** (server), with separately stored stages:
  1. Upload.
  2. HTR (segmentation → cascade → calibrated lines with boxes).
  3. Notebook-header filter.
  4. Question association by written markers.
  5. Grader transcript with `[illegible]` for very-low-confidence lines.
  6. Rubric grading of text only, with quote verification.
  7. Review routing with stage-labelled reasons, including the new **WRITING_NOT_READ**: writing seen on the page but not placed in any line.
  8. Teacher decision with audit trail.
  9. CSV export.
- **Reliability fix:** the worker no longer uses `fetch` for htr-service. `fetch` aborted any paper slower than 300 s; now the worker waits up to `HTR_TIMEOUT_MS`.
- **Assessment import (2026-11-20).** A new assessment is created by uploading the **question paper** and the **answer key** (PDF or photo). There is no blank manual form any more.
  - `POST /api/assessments/import` sends both documents to Gemini with a strict output schema. Code then checks the draft:
    - Question numbers are normalised to the form student answers are matched by.
    - Marks that neither document states stay empty, and the teacher must enter them.
    - Marking points that do not add up are flagged, never rescaled.
    - An answer missing from the key is flagged.
    - Splits the AI proposed itself are labelled "suggested".
  - Nothing is saved until the teacher has checked the draft in the editor, with the originals one click away, and pressed **Create assessment**.
  - **Verified:** in the browser on a typed test paper and key (6 questions, 2(a)/2(b), one answer deliberately missing), with both configured Gemini models, about 5–35 s per import. 27 server tests cover it.
- **Annotation workspace:** 5,497 contributor lines with model drafts, consent per writer, verbatim transcription with history, and immutable releases.
- **App:**
  - Line boxes on the scan; per-line confidence and the model that read the line.
  - Dashboard card showing both cascade models and every measured evaluation, including unseen writers.
  - Works without a Gemini key (manual marking).
- **Tests:** server 76, client 53, HTR 25, all passing. Typecheck clean.
- **Deployment files:** `Dockerfile`, `htr/Dockerfile` (now ships both cascade models), `docker-compose.yml`, `docs/deployment.md`. Both images were built and smoke-tested earlier.

## Blocked on the user

1. **Verify contributor lines** (app → Handwriting data). All 5,497 lines are still *pending*. Even **30–50 verified lines per writer** gives the first real CER on your own students' handwriting. About 300 per writer, plus consent and a release, unlocks **E2**: fine-tuning on real student handwriting, the main result still missing. No model output is ever used as a label.
2. **Revoke the old Gemini key** in Google AI Studio, if not already done. A new key is in `server/.env`. It was verified on 2026-11-19: both configured models are available, and `/api/health` reports `aiConfigured: true`.
   - Free-tier terms: Google may use the content and have humans read it, and personal information must not be submitted. Use real student papers only with a billed key, or with no names in the answer text.
3. **Deploy online.** This needs a host account: one 2–4 vCPU / 4 GB VM with `docker compose` (`docs/deployment.md`).
4. **Disk space:** C: is about 97% full.
   - About 20 GB of the Hugging Face cache (`%USERPROFILE%\.cache\huggingface`) belongs to other projects (CLIP, BLIP, GPT-2, Qwen, a pets dataset) and can be cleared.
   - The Docker vhdx can be compacted (about 9 GB).

## Next

1. E2 on verified lines, using WiSE base as the starting point.
2. Re-calibrate on contributor validation lines.
3. A grading agreement study against teacher marks (needs teacher-marked papers).
4. Online deployment.
5. Strong-augmentation training (`--augment strong`) on Colab, when GPU quota allows.
