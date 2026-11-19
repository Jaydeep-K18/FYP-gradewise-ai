# HTR experiments — log

Every number in this file comes from a run whose logs, predictions and metrics are in `htr/results/` and `htr/models/runs/` (gitignored, kept on the project machine). Nothing is estimated or copied. Runs still pending are marked as such.

## Protocol (fixed before looking at test results)

- **Unit of recognition:** one text line. Pages are segmented by `segment.py`. Public lines are rebuilt from GNHK word polygons with the same preprocessing.
- **Metrics** (`evaluate.py`):
  - Corpus-level CER and WER on *strict* text (case, punctuation and spelling all count) and on *content* text (lower-case, punctuation removed).
  - 95% CIs by resampling writers. GNHK publishes no writer IDs, so its pages are used instead.
  - Per-group CER: GNHK region, or writer for our data.
  - Word accuracy and insertion rate, the latter as a hallucination indicator.
  - **Misspelling preservation:** the share of reference tokens not in a 370k-word English list that the model reproduces verbatim, and how often it replaces them with a dictionary word.
  - AUROC of confidence for flagging lines with CER > 10%.
  - CPU latency per line.
- **Model selection:** best validation strict CER, checked every 170 steps. The test split is never read by `train.py`.
- **Splits:**
  - GNHK: authors' train/test; validation is 10% of train pages (seed 13).
  - GradeWise-HW: leave-one-writer-out. A writer is tested only by a model that never saw their lines (`experiment.py`). Validation comes from the training writers' pages.
- **Hardware for local runs:** AMD Ryzen 7 5700U (8 cores), 15 GB RAM, no GPU, PyTorch 2.9.1 CPU, 8 threads.

## S — line segmentation, tuned on GNHK validation pages only

Line detection was measured with `eval_pipeline.py --split val --segmentation-only` on 52 GNHK validation pages (474 clean handwritten ground-truth lines). A predicted line counts as correct when its box has IoU ≥ 0.5 with a ground-truth line box (the union of that line's word polygons).

| Variant (validation) | Predicted lines | Recall | Precision |
|---|---|---|---|
| detector chains + ink assignment | 754 | 0.696 | 0.554 |
| + reported box = the line's own ink, not the crop band (kept) | 755 | 0.734 | 0.592 |
| + drop faint lines (rejected: costs recall, no real gain on GNHK; faint lines are only *flagged*) | 746 | 0.728 | 0.595 |

Error breakdown on 25 validation pages:
- **Predicted lines:** 249 match a true line. The false positives are 94 stray marks (drawings, edges, notebook headers), 59 fragments of a true line, and 24 boxes spanning two true lines.
- **True lines:** of the 257 counted, 195 are found, 27 missed, 21 merged with a neighbour or offset, and 14 split into pieces.

The chain-merging step (joining margin labels such as "Q." to their line) was added after looking at 2 GNHK test pages (eng_EU_048, eng_EU_094) during development. It was then checked on validation. Those 2 pages are excluded from every end-to-end test sample (`--exclude`).

## E1 — TrOCR-small fine-tuned on GNHK (public, CC BY 4.0) — CPU

**Configuration**
- Base model: `microsoft/trocr-small-handwritten` (62M parameters), full fine-tuning.
- Training data: 5,401 GNHK training lines. Validation: 474 lines from 52 held-out training pages.
- Optimiser: AdamW, lr 3e-5, linear warm-up 10% then decay, weight decay 0.01, batch 16, gradient clipping 1.0.
- Mild augmentation: slant, ±2° rotation, scale, stroke width, blur, contrast, noise.
- Planned for 2 epochs (676 steps).
- Hardware: Ryzen 7 5700U, 8 threads, no GPU. One epoch took about 85 minutes.

**What happened.** The run stopped at step 440 (1.3 epochs, 112 min) when the IDE session ended, which killed its background processes. Training jobs are now launched detached. The selected checkpoint is the best by validation strict CER at step 340, i.e. exactly 1 epoch: `models/runs/e1-gnhk-small/best` (version `gw-e1-gnhk-small-s340`).

**Validation curve** (474 GNHK validation lines, greedy decoding):

| Step | Epoch | Strict CER | Strict WER | Content CER |
|---|---|---|---|---|
| 0 (pretrained) | 0 | 32.5% | 69.2% | 25.5% |
| 170 | 0.5 | 19.7% | 45.3% | 15.8% |
| 340 (selected) | 1.0 | **16.2%** | **40.8%** | **13.4%** |

**Test results** (1,906 GNHK test lines from 172 pages, never used for training or selection; greedy decoding; CPU). 95% CIs come from resampling pages (GNHK has no writer IDs).

| Metric | Pretrained TrOCR-small | E1 fine-tuned | Change |
|---|---|---|---|
| Strict CER | 36.1% [31.1, 41.6] | **18.6%** [16.0, 21.5] | −17.5 pts [−14.3, −21.0], paired bootstrap p < 0.0005 |
| Strict WER | 75.4% | **45.9%** | −29.5 pts |
| Content CER (case and punctuation ignored) | 28.7% | **15.6%** | −13.1 pts |
| Content WER | 49.9% | **34.4%** | −15.5 pts |
| Lines read exactly | 11.3% | 26.5% | +15.2 pts |
| Inserted words per reference word (hallucination) | 0.213 | 0.072 | −66% |
| Non-dictionary tokens reproduced verbatim (misspellings, names, abbreviations; n = 333) | 8.7% (29) | 22.8% (76) | ×2.6 |
| …of these, replaced by a dictionary word | 157 | 163 | — |
| AUROC of mean token log-prob for flagging lines with CER > 10% | 0.895 | 0.907 | |
| CPU seconds per line (batch 16, length-sorted) | 0.57 | 0.61 | |

**Reading these results.**
- Fine-tuning on 5,401 in-the-wild lines for one epoch roughly halves the character error rate on held-out GNHK pages. It also cuts hallucinated insertions by two thirds.
- Spelling preservation improves but stays poor. Both models still replace about half of the non-dictionary tokens with dictionary words, because the TrOCR decoder's language prior "corrects" what was written. This is the main risk for grading evidence, and the reason calibrated line confidence is routed to the teacher.

**Confidence calibration** (`calibrate.py`): logistic regression on mean token log-prob, minimum token probability and log length, predicting "line CER ≤ 10%". It was fitted on the 474 validation lines and is reported on the 1,906 test lines.

| | Raw geometric-mean token probability | Calibrated |
|---|---|---|
| Expected calibration error (10 bins) | 0.181 | **0.024** |
| AUROC | 0.907 | 0.901 |
| Brier score | — | 0.128 |

The threshold was chosen on validation as the lowest confidence at which ≤ 10% of the lines above it are bad (threshold 0.699). On test it behaves as follows:
- 32.5% of lines are "confident", and 11.1% of those are bad.
- The other 67.5% are flagged low-confidence; 73.6% of those really are bad.
- Only 46.7% of test lines are reliable at all.

The deployed model (`htr/models/current`, version `gw-e1-gnhk-small-s340`) uses this calibration, and the app now shows confidence as *calibrated*. The calibration was fitted on GNHK; it must be re-fitted on contributor validation lines before it can be trusted on student handwriting.

## E1-GPU — same model and data, 8 epochs on a Colab T4

Identical data, hyper-parameters (batch 16, lr 3e-5, warm-up 10%, augmentation) and code as E1. Only the length differs: 8 epochs (2,704 steps), with validation after every epoch. Run on a Tesla T4 (Colab, fp16 autocast), PyTorch 2.14.1+cu130, Transformers 5.23.0. Training took **13.8 minutes**, versus about 85 minutes per epoch on the laptop CPU.

Integrity checks before training:
- The Drive copy of the data was size-checked against the source; one empty file left by an interrupted copy was found and re-copied.
- The tokenizer-format test failed on Colab's preinstalled protobuf (6.33): the TrOCR tokenizer had silently fallen back to a different tokenizer. Upgrading protobuf (≥ 7.36.1) fixed it. Training only started once all 10 tests passed.
- The pretrained model's validation CER on Colab (32.528%) equals the laptop's to every printed digit, which confirms identical data and decoding.

| Epoch | 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 (selected) |
|---|---|---|---|---|---|---|---|---|---|
| Validation strict CER | 32.5% | 20.1% | 17.2% | 15.6% | 15.6% | 13.5% | 12.6% | 12.6% | **12.6%** |

The best checkpoint is the last one, so training had not clearly converged; E3 tests 16 epochs.

| GNHK test (1,906 lines) | Pretrained | E1 (1 epoch, CPU) | **E1-GPU (8 epochs)** |
|---|---|---|---|
| Strict CER [95% CI] | 36.1% [31.1, 41.6] | 18.6% [16.0, 21.5] | **14.2% [12.0, 17.2]** |
| Strict WER | 75.4% | 45.9% | **37.7%** |
| Content CER | 28.7% | 15.6% | **11.8%** |
| Content WER | 49.9% | 34.4% | **27.3%** |

Validation (474 lines): strict CER 12.6%, WER 33.8%; content CER 10.0%, WER 24.7%. Test inference on the T4 took 56 s for 1,906 lines. The remaining E1-GPU metrics (spelling preservation, insertions, paired test against E1) will be computed locally once the results zip (`MyDrive/gradewise_htr/results/htr_gpu_results.zip`, 214 MB) is on the laptop.

## E3 — TrOCR-small, 16 epochs (T4)

Same setup as E1-GPU, but 16 epochs (5,408 steps, 27.3 minutes). Training loss fell to about 0.14, a sign the model was starting to memorise the training set.

| Epoch | 1 | 2 | 4 | 6 | 8 | 9 | 10 | 15 (selected) |
|---|---|---|---|---|---|---|---|---|
| Validation strict CER | 18.1% | 19.1% | 15.9% | 14.6% | 13.5% | 12.3% | 13.2% | **12.1%** |

| | E1-GPU (8 epochs) | E3 (16 epochs) |
|---|---|---|
| Validation strict CER (474 lines) | 12.6% | **12.1%** |
| **Test strict CER** (1,906 lines) [95% CI] | **14.2%** [12.0, 17.2] | 15.2% [12.6, 18.4] |
| Test strict WER | **37.7%** | 38.5% |
| Test content CER / WER | **11.8% / 27.3%** | 12.6% / 29.6% |

Doubling the training length improved validation CER by half a point but made test CER one point *worse*. Both differences are well inside the confidence intervals. On 5.4k lines, training beyond about 8 epochs gives no measurable gain.

The protocol selects by validation only. Choosing the deployed checkpoint by test score would leak test information, so the deployment decision is recorded in the "Deployed model" section, made by validation CER, with this observation stated.

## E4 — TrOCR-base (334M parameters), 8 epochs (T4)

Same data and hyper-parameters as E1-GPU (batch 16, lr 3e-5, fp16), with the larger `microsoft/trocr-base-handwritten`. Training took **46.6 minutes** on the T4 (about 0.8 s per step; 10.5 GB of GPU memory).

Validation CER per epoch:

| Epoch | 0 (pretrained) | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 (selected) |
|---|---|---|---|---|---|---|---|---|---|
| Validation CER | 30.6% | 19.0% | 25.3% | 14.2% | 14.6% | 12.9% | 12.7% | 14.6% | **10.4%** |

The curve is noisier than TrOCR-small's.

## Model comparison on GNHK test (1,906 lines)

| Model | Params | Test CER [95% CI] | Test WER | Content CER | Misspellings preserved | Insertions / ref word | Exact lines |
|---|---|---|---|---|---|---|---|
| TrOCR-small, pretrained | 62M | 36.1% [31.1, 41.6] | 75.4% | 28.7% | 8.7% | 0.213 | 11.3% |
| TrOCR-base, pretrained | 334M | 31.8% [27.6, 36.3] | 69.0% | 24.1% | 14.4% | 0.173 | 10.9% |
| E1: small, 1 epoch (CPU) | 62M | 18.6% [16.0, 21.5] | 45.9% | 15.6% | 22.8% | 0.072 | 26.5% |
| **E1-GPU: small, 8 epochs** | 62M | **14.2%** [12.0, 17.2] | 37.7% | 11.8% | 27.3% | 0.049 | 34.6% |
| E3: small, 16 epochs | 62M | 15.2% [12.6, 18.4] | 38.5% | 12.6% | 26.7% | 0.052 | 33.3% |
| **E4: base, 8 epochs** | 334M | **13.2%** [11.0, 15.7] | 35.2% | 10.8% | 30.0% | 0.038 | 36.5% |

Paired page-level bootstrap tests (2,000 resamples; difference in strict CER, 95% CI):

| Comparison | Test | Validation |
|---|---|---|
| Pretrained small → E1-GPU | −21.9 pts [−25.6, −18.5] | — |
| E1 (1 epoch) → E1-GPU (8 epochs) | −4.4 pts [−5.1, −3.6] | — |
| E1-GPU → E3 (16 epochs) | **+0.9 pts [+0.2, +2.0]** (worse) | −0.5 pts [−1.4, +0.2] (tie) |
| E1-GPU → E4 (base) | −1.1 pts [−1.7, −0.5] | −2.2 pts [−3.3, −1.1] |

**Findings.**
1. Fine-tuning on in-the-wild handwriting is the dominant effect. It cuts TrOCR-small's test CER by 22 points, from 36.1% to 14.2%. Training longer helps up to about 8 epochs; 16 epochs is no better on validation and slightly worse on test, which indicates overfitting on 5.4k lines.
2. **The larger model is better, but not by much.** TrOCR-base is 1.1 points better on test and 2.2 points better on validation (both significant), at 5.4× the parameters.
3. **Verbatim fidelity improves with fine-tuning but remains the main weakness.** Even the best model reproduces only 30% of non-dictionary tokens (misspellings, names, abbreviations) exactly. Roughly 40% of them are replaced by a dictionary word, which is the decoder's language prior "correcting" the student. For grading evidence, this is why per-line confidence and teacher review stay mandatory.
4. **Recognition errors vary by handwriting style and region** (E1-GPU test CER by region):

   | Africa | Asia | Europe | North America |
   |---|---|---|---|
   | 28.0% | 9.3% | 12.0% | 13.0% |

   The African-region pages are the hardest, about 2–3× the others.

**Model selection** (validation only; disclosed caveat):
- **E1-GPU vs E3:** statistically tied on validation (E3 +0.5 pts better, CI includes 0). The tie was broken in favour of the shorter training run (8 epochs). That tie-break rule was formulated *after* the test results were visible, so E1-GPU's test score is mildly optimistic as an estimate for the deployed model.
- **E1-GPU vs E4:** E4 is significantly better on validation. The deployment decision depends on CPU latency (see "Deployed model").

## E5 — end-to-end pages and deployment checks (laptop CPU, model E1)

- **End-to-end on 60 GNHK test pages** (2 development-seen pages excluded): our segmentation followed by E1 recognition, scored against the ground-truth lines.
  - Line detection: recall 74.2%, precision 57.4% (IoU ≥ 0.5).
  - End-to-end strict CER 22.1%, WER 47.4%, against 18.6% / 45.9% for E1 on ground-truth line crops. Automatic segmentation costs about 3.5 CER points.
  - Throughput: 14.0 s per page.
- **Dynamic int8 quantisation** (PyTorch, Linear layers) of E1: 33% faster (0.41 vs 0.61 s per line), but CER rose from 18.6% to 29.3% (+10.7 pts, CI [+9.5, +11.9]). **Rejected.**
- **CPU and GPU decoding are identical:** E1-GPU's predictions on the laptop CPU matched the T4's on 200/200 test lines. CPU latency: 0.41 s per line with length-sorted batching.

## Deployed model (decision, 2026-11-19)

**Rule** (pre-registered in the decision record §6): deploy the smallest model that is not significantly worse on validation; TrOCR-base is allowed if it runs under 3 s per line on the target CPU.

**Measured CPU latency** (laptop, 8 threads, length-sorted batch 16, the same 100 GNHK test lines):

| Model | Seconds per line |
|---|---|
| TrOCR-small (E1-GPU) | 0.44 |
| TrOCR-base (E4) | 2.55 (5.8× slower) |

CPU and GPU decoding produced identical text: 200/200 lines for small, 100/100 for base.

**Decision.** TrOCR-small is significantly worse than base on validation (−2.2 pts), and base meets the latency limit, so **E4 (TrOCR-base) is deployed** as `htr/models/current`, version `gw-e4gpu-gnhk-base-8ep-s2704`.
- Its confidence calibration was fitted on its validation predictions and evaluated on test: ECE 0.235 → 0.058, AUROC 0.876. At the validation-chosen threshold 0.702, test coverage is 48.3%, with 12.5% bad lines above the threshold and 66.3% bad below it.
- E1-GPU (TrOCR-small) is published as `htr/models/small` and can be selected with `HTR_MODEL` where speed matters more: about 30 s instead of about 3 min for a 2-page paper.
- The annotation drafts were generated with E1-GPU (small), before this decision. Drafts are suggestions only, so this does not affect any label.

## W — real-document workflow test (writer W001, 2 pages)

**Setup.** Pages 1–2 of W001's own handwritten ASIP assignment (questions 1–5) went through the running application:
- upload → worker → htr-service (segmentation + `gw-e1-gnhk-small-s340`, calibrated) → question association → review routing.
- The 5-question rubric was written by the assistant from the questions on the page. This is a **pipeline test, not a grading evaluation**.
- No Gemini key was configured, so grading reported "not configured" and every answer went to manual marking.
- Script: `server/scripts/workflow-test.ts`.

**Incident.** The first run was processed by a stale worker left over from 2026-11-16, which still held the old Gemini key. It read the pages with Gemini vision instead of the HTR path, so that run is excluded. The worker was stopped and the test re-run (see `gradewise-stale-processes` in the assistant's notes).

**Result (HTR path, 61 s for 2 pages on the laptop CPU):**

| Q | How the answer was located | Lines | Low-confidence lines | Review level |
|---|---|---|---|---|
| 1 | margin "1" on its own line → inferred | 10 | 10 | required |
| 2 | margin "2" → inferred | 11 | 10 | required |
| 3 | margin "3" → inferred | 15 | 13 | required |
| 4 | "4)" → inferred | 22 | 20 | required |
| 5 | not found: its number was misread | — | — | recommended |

**Findings.**
1. **Recognition quality on this writer is poor.** 57 of 62 lines fell below the calibrated confidence threshold, and many were visibly wrong, e.g. "Differentiate between image classification & object detection" → "I'll or fibrombia to believe Image Classification 2 logical beliefs". Some lines read well, e.g. "Image Classification identifies the category of an entire". The GNHK-trained model does not transfer well to this writer. This is the gap that E2, fine-tuning on verified contributor lines, has to close.
2. **The uncertainty mechanism behaved as intended.** Poor reading was not hidden: every affected answer was routed to *required* review with stage-labelled reasons, and nothing was finalised.
3. **Association needed a fix found by this test.** The segmenter puts margin question numbers on their own line ("1", "2"), which the first rules ignored, so 0 of 5 answers were found. A line that is only a number is now accepted as the *next* question in sequence. Stray digits elsewhere stay text (unit-tested). With the fix, 4 of 5 answers were found.
4. **Page furniture leaks into answers** (notebook headers such as "Date", "classmate", page numbers). This is a known limitation.

**Re-run with the deployed TrOCR-base** (same 2 pages; 177 s on the laptop CPU):
- Recognition is visibly better on some lines: "Differentiate between drugs Classification & object selectile", against small's "I'll or fibrombia to believe Image Classification 2 logical beliefs".
- It is still mostly wrong: 56 of 62 lines are low-confidence, so every answer goes to required review.
- Questions 1–3 were located; 4 and 5 were missed because their margin numbers were misread.
- **Conclusion:** on this writer, both public-data models are inadequate. Fine-tuning on verified contributor lines (E2) is the decisive next experiment.

## E2 — writer-independent adaptation on GradeWise-HW (3 writers)

*Pending.* This needs human-verified transcriptions of the contributors' lines, entered in the app under Handwriting data, plus recorded consent and a release. Command:

```
python -m gradewise_htr.experiment lowo --release data/releases/<name> --init models/runs/e1-gnhk-small/best \
    --replay data/processed/gnhk/manifest.jsonl:train --name e2 --epochs 6
```

## Limitations to state in the report

- GradeWise-HW has **three writers**. Leave-one-writer-out results describe these three writers; they are not evidence of general performance on unseen students.
- GNHK has no writer IDs, so a writer may appear in both GNHK train and test. GNHK test numbers may therefore be optimistic for unseen writers.
- Line segmentation is heuristic: a pretrained text detector plus ink grouping. End-to-end numbers include its errors; line-level numbers on ground-truth crops do not.
- Confidence is uncalibrated until `calibrate.py` has been fitted on held-out verified lines, and it is labelled as such in the app.
