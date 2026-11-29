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

## S2 — segmentation of ruled notebook pages (2026-11-19)

**How it was found.** On the contributors' notebook pages, the model drafts showed whole words missing: "Explain Modulation and Multiplexing" was read as "explain". The cause was the **segmenter**, not the recogniser: complete lines read well (0.98 confidence), but many lines were cut into fragments or lost. A debug overlay of one W001 page showed about 920 ink components that belonged to no line.

**Causes and changes** (`segment.py`, `preprocess.py`):
1. A detector box taller than 2.6 line heights was discarded as "several lines merged". This dropped large or slanted titles. Now a box is kept if it is wide (width > 3 × height and height < 4 line heights).
2. The vertical margin line leans slightly in phone photos, so it was not removed. Margin labels such as "Q4)" and "Ans)" touched it, merged into one tall component, and were discarded. Now vertical rules are removed at ±2°, rule remnants are classed as rules, and the margin line is whitened inside line crops (it was read as "1" or "|").
3. Words the detector missed in the middle or at the end of a row became separate fragment lines. Now ink assignment runs in **two passes**: leftover ink is clustered, a cluster inside an existing row joins that row, and other clusters may extend a row across a short gap (≤ 2.5 line heights; detector-found boxes keep 6). Clusters at the page border or mostly dark are dropped, as before.
4. **Ink coverage** is now reported per page: the share of the page's text ink (excluding rules, figures and specks) that ended up in a returned line. It is a label-free signal that writing was seen but not read, and it drives a page-quality flag in the app.

**Development data:**
- 9 contributor pages, 3 per writer, for qualitative inspection (document/page: Da88efde7c2/3, D65a2cdb283/1, D77a6a77aef/5 for W001; D2ef97fedd4/1, D6111bef899/3, D82907b96fe/2 for W002; D332527c0e7/2, D4bf3b17e09/4, Df83c400d06/6 for W003). These pages have no ground truth yet.
- 2 GNHK validation pages (eng_NA_122, a diagram; eng_NA_040, a note on a wooden table). Change 3's limits were set after these two pages regressed in a first version.
- No test page was looked at.

**Validation results** (GNHK val, 52 pages, 474 clean lines; recognition by E1-GPU small for all rows):

| Segmenter | Predicted lines | Recall | Precision | End-to-end strict CER | Content CER |
|---|---|---|---|---|---|
| previous (S, kept variant) | 755 | 73.4% | 59.2% | 22.1% | 18.7% |
| two-pass, first version | 655 | 71.9% | 68.4% | 22.3% | 18.7% |
| **two-pass, final** | 672 | **75.9%** | **69.8%** | **21.5%** | **18.1%** |

Per page, the final version is better on 13 of 52 pages and worse on 17 (by more than 0.5 points); the total improves because the gains are larger. Mean ink coverage is 0.894.

On the 9 contributor development pages there is no ground truth. The share of their text ink inside a returned line box rose from 93.1% to 95.6% (first version), and the line count fell from 314 to 265 because fragments were joined. By visual inspection, complete lines replace fragments, for example "Q4) Explain Modulation and Multiplexing" and "Ans) Modulation is the process of placing information". The effect on CER for these writers will only be measurable once their lines are verified.

**Held-out test** (the same 60 GNHK test pages as E5, never looked at; E1-GPU small for both rows):

| Segmenter | Predicted lines | Recall | Precision | End-to-end strict CER | Content CER |
|---|---|---|---|---|---|
| previous | 923 | 74.2% | 57.4% | 19.65% | 16.90% |
| **two-pass, final** | 823 | **76.9%** | **66.5%** | **18.70%** | **15.55%** |

Corpus CER improves by 1.0 point strict and 1.35 points content, and precision by 9 points. The test pages vary a lot, though. On a page-level paired bootstrap (line-weighted, 4,000 resamples), the CER difference is −0.3 points [−2.4, +2.1], so **the CER gain on GNHK is not statistically significant**. 26 pages improve and 23 get worse. Conclusion: the new segmenter is at least as good on GNHK, with clearly fewer fragment lines, and it fixes the failures seen on ruled notebook pages. It is deployed.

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

**Re-run with the improved pipeline** (2026-11-19 evening). Same 2 pages, run through the running app. The new segmenter (S2) and the WiSE cascade (E6, threshold 0.8) were deployed:

| | E4 base, previous segmenter | WiSE cascade, segmenter S2 |
|---|---|---|
| Answers located | 3 of 5 | **5 of 5** |
| Lines (notebook headers removed) | 62 | 58 (3 headers removed) |
| Low-confidence lines | 56 (90%) | **41 (71%)** |
| Lines sent to the grader as `[illegible]` | — | 5 |

- Questions 4 and 5 are now found, because their margin numbers stay on the same line as the question text: "4) Explain the workin d on object detection system.", "5 Design a Computer Vision based for violence systems.".
- Readings are visibly better, but many lines are still wrong ("Spalm ch Base face Recognition System Pipeline"). Every answer is still routed to *required* review, which is the intended behaviour.
- Neither page triggered the unread-writing flag: ink coverage was ≥ 0.85 on both.
- This comparison uses model confidence, not CER: these pages have no verified transcription yet.
- Processing took 809 s, because two evaluation jobs were sharing the CPU. The first attempts failed with "fetch failed": Node's `fetch` aborts any request whose response headers take more than 300 s. The worker now uses `node:http` with `HTR_TIMEOUT_MS` as the only limit (`server/tests/htr.client.test.ts`).

## E2 — writer-independent adaptation on GradeWise-HW (3 writers)

*Pending.* This needs human-verified transcriptions of the contributors' lines, entered in the app under Handwriting data, plus recorded consent and a release. Command:

```
python -m gradewise_htr.experiment lowo --release data/releases/<name> --init models/runs/e1-gnhk-small/best \
    --replay data/processed/gnhk/manifest.jsonl:train --name e2 --epochs 6
```

## E6 — unseen writers: CVL benchmark and WiSE-FT (protocol written 2026-11-19 15:25, before any sweep result)

**Why.** On an external sample of CVL test lines (283 writers never used anywhere; scanned forms), the GNHK-fine-tuned TrOCR-small is *worse* than the pretrained one: content CER 12.7% vs 7.8% (E1-GPU vs pretrained, 566 lines). Fine-tuning on GNHK's phone photos specialised the model and lost some of what it knew about other handwriting. Our users' scans will not all look like GNHK.

**Method.** WiSE-FT weight interpolation (Wortsman et al., CVPR 2022): θ(α) = (1 − α)·θ_pretrained + α·θ_fine-tuned. No training, no new labels. α ∈ {0, 0.25, 0.5, 0.75, 1} (α = 0 is the pretrained model, α = 1 the fine-tuned one). `python -m gradewise_htr.wise`; sweep `htr/wise_sweep.sh`.

**Selection data (validation only).**
- GNHK val: 474 lines, the fine-tuning domain, strict CER.
- CVL val: 216 lines, 8 per writer, from the 27 CVL *train-set* writers (`cvl.py --subset trainset`). These writers are disjoint from the 283 CVL test writers, but CVL writers copy the same texts, so CVL val is not text-disjoint from CVL test. Content CER, because CVL labels carry no punctuation.

**Selection rule (fixed now).** Choose the α with the lowest mean of (GNHK-val strict CER, CVL-val content CER). If two α are within 0.2 points of each other, prefer the larger α (closer to the fine-tuned model). The same rule is applied separately to TrOCR-small and TrOCR-base.

**Test.** The chosen α against α = 1, on GNHK test (1,906 lines, strict CER) and CVL test (566 lines, content CER), with paired bootstrap CIs. Neither test set is used for any choice.

**Addendum (16:55, before any base-sweep result).**
- For TrOCR-base, α = 0 and α = 0.25 are skipped to save CPU time (about 30 min each). On small, both were far worse on GNHK val (32.5% and 19.7%).
- If WiSE models are adopted, each is re-calibrated on its GNHK-val predictions.
- The cascade threshold is then re-chosen from {0.6, 0.7, 0.8, 0.9}, using the same averaged validation criterion. Ties within 0.2 points go to the lower threshold, which means fewer base calls and a faster service.

### E6 results

**CVL test: 566 lines, 283 unseen writers, laptop CPU, greedy decoding.** Content CER is the primary metric, because CVL labels have no punctuation.

| Model | Content CER [95% CI] | Content WER | Strict CER |
|---|---|---|---|
| TrOCR-small, pretrained | 7.8% | 15.9% | 14.0% |
| E1-GPU: small fine-tuned on GNHK | 12.7% | 25.1% | 16.0% |
| TrOCR-base, pretrained | 6.6% | 14.2% | 12.5% |
| E4: base fine-tuned on GNHK (deployed until now) | 11.0% | 22.8% | 14.5% |
| cascade E1-GPU → E4 (t = 0.9) | 10.5% | 22.1% | 13.9% |
| **WiSE small, α = 0.75** | **9.6%** | **19.9%** | 13.5% |

Paired bootstrap on CVL content CER:
- Fine-tuning on GNHK made both sizes **worse** on these unseen writers: small by 4.9 points [4.1, 5.7], base by 4.3 [3.6, 5.1].
- The GNHK models specialised to phone photos of in-the-wild notes. CVL is clean, scanned, IAM-like handwriting, which the pretrained TrOCR models were themselves fine-tuned on.

**WiSE-FT, small.**
- On validation, α = 0.75 was chosen: mean score 10.54. The other α scored 20.12 (α = 0), 13.42 (α = 0.25), 10.96 (α = 0.5) and 12.26 (α = 1).
- On test, against the fine-tuned E1-GPU:
  - **CVL content CER −3.05 points [−3.56, −2.54]**, from 12.7% to 9.6%.
  - GNHK test strict CER −0.18 points [−0.52, +0.14], from 14.2% to 14.1%: no in-domain loss.
  - GNHK content CER −0.37 points [−0.67, −0.07].
- Weight interpolation recovers about 60% of what fine-tuning lost on unseen writers, at no cost on GNHK. The interpolated model needs no training and runs at the same speed.
- Calibration refitted on its GNHK-val predictions, evaluated on test: AUROC 0.886, ECE 0.054, threshold 0.724.
- Published as `htr/models/small` (`gw-e1gpu-gnhk-small-s2704-wise0.75`).

**WiSE-FT, base.** Validation results (α = 0 and 0.25 skipped, as stated in the addendum):

| α | GNHK val strict CER | CVL val content CER | Mean |
|---|---|---|---|
| 0.5 | 11.42% | 6.37% | 8.89 |
| **0.75** | **9.62%** | **8.40%** | **9.01** |
| 1 (E4) | 10.38% | 11.53% | 10.95 |

α = 0.5 and 0.75 are 0.12 points apart, inside the 0.2 tie band, so the rule chose the larger α = **0.75**. It is also better than E4 *in-domain* (GNHK val 9.62% vs 10.38%). Calibration was refitted on its GNHK-val predictions (threshold 0.673).

**Cascade threshold for the final pair** (WiSE small → WiSE base), validation:

| Threshold | GNHK val strict CER | CVL val content CER | Mean | Lines re-read by base (GNHK / CVL) |
|---|---|---|---|---|
| 0.6 | 9.86% | 8.69% | 9.27 | 43% / 34% |
| 0.7 | 9.72% | 8.50% | 9.11 | 51% / 47% |
| **0.8** | **9.49%** | **8.46%** | **8.97** | **66% / 66%** |
| 0.9 | 9.35% | 8.28% | 8.82 | 85% / 88% |

The rule picked **0.8**, the lowest threshold within 0.2 points of the best. Its accuracy equals the WiSE base model alone on validation (mean 9.01), while the base model runs on only about two thirds of the lines.

**Held-out test results of the final choices** (computed after every choice above was fixed; the base test run was started blind and not read until α was selected):

| Model (CPU, greedy) | GNHK test strict CER [95% CI] | GNHK content CER | CVL test content CER | CVL strict CER |
|---|---|---|---|---|
| TrOCR-base, pretrained | 31.8% | — | 6.6% | 12.5% |
| E4: base fine-tuned on GNHK | 13.2% [11.0, 15.7] | 10.8% | 11.0% | 14.5% |
| **WiSE base, α 0.75** | **12.1% [10.1, 14.6]** | **9.6%** | **7.9%** | 11.7% |
| WiSE small, α 0.75 | 14.1% | 11.4% | 9.6% | 13.5% |
| **Deployed cascade** (WiSE small → WiSE base, t = 0.8) | **11.9%** | **9.4%** | **8.1%** | 11.9% |

Paired bootstrap, E4 → WiSE base:
- GNHK test: strict **−1.05 points [−1.45, −0.71]**, content −1.16 [−1.54, −0.80].
- CVL test: content **−3.02 points [−3.51, −2.55]**, strict −2.77 [−3.27, −2.33].

Weight interpolation therefore improved the base model **both** in-domain and on unseen writers. The fine-tuned model had over-specialised. The cascade sends 65% (GNHK) and 66% (CVL) of lines to the base model, and matches or beats base alone on GNHK.

Calibration of the WiSE base model (fitted on its GNHK-val predictions, evaluated on test):

| Metric | Value |
|---|---|
| ECE | 0.217 raw → **0.033** calibrated |
| AUROC | 0.880 |
| Threshold | 0.673 |
| Test coverage at the threshold | 56% |
| Bad-line rate above / below the threshold | 12.7% / 68.9% |

**End to end, deployed system** (S2 segmentation + cascade), on the same 60 GNHK test pages as E5:

| Pipeline | End-to-end strict CER | Content CER | WER |
|---|---|---|---|
| previous segmenter + E1-GPU small | 19.65% | 16.9% | 42.2% |
| S2 + E1-GPU small | 18.70% | 15.6% | 42.1% |
| **S2 + deployed cascade** | **16.8%** | **13.8%** | **38.3%** |

- Line recall 76.9% and precision 66.5%; mean ink coverage 0.83; 75% of lines re-read by base.
- 63.8 s per page, measured while another job was running.

**Published:**
- `htr/models/current`: `gw-e4gpu-gnhk-base-8ep-s2704-wise0.75`.
- `htr/models/small`: `gw-e1gpu-gnhk-small-s2704-wise0.75`.
- Each model card lists GNHK test and CVL test results with the pretrained baseline.
- E4 and E1-GPU remain in `htr/models/runs/`.

**Limits.**
- CVL val shares texts with CVL test, although not writers.
- The CVL labels follow the reference text, not always what was written.
- Neither benchmark is Indian student handwriting. On the contributors' pages the models are still clearly worse; see the workflow re-run below. Only verified contributor lines (E2) can measure that.

## E7 — line-crop cleaning (protocol written 2026-11-20, before any result)

**Motivation.** Looking at contributor crops (W001), the recogniser receives things that are not writing:
- notebook rules running under and through the words;
- text showing through from the back of the sheet;
- uneven contrast.

TrOCR was pretrained on clean, white-background lines. `gradewise_htr/enhance.py` cleans each crop without binarising.

**Modes.**
- `flat`: background division at crop level and a contrast stretch.
- `faint`: `flat`, then pixels clearly lighter than the ink fade to white.
- `rules`: `flat`, then horizontal rule pixels are whitened only where no ink lies 4–8 px above or below. A first version that also erased rule pixels touching letters broke letters such as the "b" in "because", so it was discarded before any measurement.
- `both`: `faint` and `rules` together.

**Selection (validation only).**
- **Model:** the deployed first-pass model `models/small`.
- **Score:** mean of GNHK-val strict CER and CVL-val content CER. The baseline is the existing `*__wise-small-a0.75` runs.
- **Rule:** adopt the best mode only if it lowers the score by at least 0.3 points. Otherwise keep `none`.
- **Test confirmation:** a chosen mode is then checked once with the full deployed cascade on GNHK test and CVL test, using paired bootstrap against the current cascade predictions.
- **Limit:** neither benchmark has ruled notebook pages like the contributors' pages. A null result here does not show that the cleaning is useless on those pages; only verified contributor lines can show that.

### E7 validation results (model `models/small`)

| Mode | GNHK val strict CER | CVL val content CER | Score (mean) | vs none |
|---|---|---|---|---|
| none (`wise-small-a0.75`) | 12.07% | 9.02% | 10.54 | — |
| flat | 11.92% | 8.44% | **10.18** | −0.37 |
| faint | 12.02% | 8.96% | 10.49 | −0.06 |
| rules | 11.92% | 8.44% | **10.18** | −0.37 |
| both | 12.21% | 8.96% | 10.59 | +0.04 |

**Findings.**
- **Fading faint pixels to white hurts:** `faint` and `both` lose most of the gain. On these benchmarks, more real faint strokes are lost than show-through is removed.
- **Rule removal changes nothing measurable:** `rules` equals `flat` exactly on both scores. CVL has no ruled lines; on GNHK it changed a few lines' content CER only.
- **Decision: `flat`.** The protocol did not state a tie-break; it was decided after seeing the tie. `flat` and `rules` tie, and `flat` is the simpler mode with one step fewer. `rules` stays available (`HTR_ENHANCE=rules`) to test on verified contributor lines, the only data with ruled pages.

### E7 test confirmation (run once, 2026-11-20)

**Set-up.**
- Both models were re-calibrated on GNHK val crops cleaned with `flat` (`calibration-flat.json`; the fit uses validation lines only).
- The full cascade (small → base at 0.8) was run offline on cleaned test crops.
- It was compared with the deployed cascade's existing test predictions by a paired bootstrap over writers (2,000 resamples).

**Cascade (the deployed configuration).** Positive differences mean cleaning lowered the error.

| Test set | Metric | Without cleaning | With `flat` | Difference [95% CI] | p (not better) |
|---|---|---|---|---|---|
| GNHK test (1,906 lines, 171 writers) | strict CER | 11.94% | 11.74% | 0.20 [−0.21, 0.75] | 0.24 |
| GNHK test | content CER | 9.43% | 9.17% | 0.26 [−0.16, 0.82] | 0.15 |
| CVL test (566 lines, 283 unseen writers) | strict CER | 11.92% | 11.44% | **0.47 [0.08, 0.88]** | **0.011** |
| CVL test | content CER | 8.11% | 7.66% | **0.45 [0.05, 0.85]** | **0.014** |

- The base model re-read 66% of GNHK lines and 70% of CVL lines.
- **Interpretation.** On ground-truth crops, cleaning lowers the cascade's error on both test sets. The gain is significant on unseen CVL writers and within noise on GNHK. The protocol stated no numeric pass rule for this step. The full-page check below reversed the decision.

**Each model alone.** Not used for any decision; reported for completeness.

| Model | GNHK strict CER, none → flat | CVL strict CER, none → flat | CVL content CER, none → flat |
|---|---|---|---|
| WiSE small | 14.06% → 13.83% | 13.52% → 13.71% | 9.61% → 9.88% |
| WiSE base | 12.11% → 12.19% | 11.71% → 11.27% | 7.93% → 7.58% |

- Alone, cleaning is not uniformly better. The small model is slightly worse on CVL test, although it improved on CVL val (9.02% → 8.44%), and the base model is unchanged on GNHK.
- The cascade still gains: the small model's confidence on cleaned crops sends different lines to the base model, which reads cleaned CVL crops better. The cascade's gain should therefore not be read as "cleaning makes every model better".

**Calibration on cleaned crops** (fitted on GNHK val, measured on GNHK test). It stays usable for review routing:

| Model | ECE, uncalibrated → calibrated | AUROC | Same model without cleaning |
|---|---|---|---|
| Base | 0.224 → 0.047 | 0.887 | ECE 0.033, AUROC 0.880 |
| Small | 0.209 → 0.040 | 0.881 | ECE 0.054, AUROC 0.886 |

### E7 end-to-end check: full pages through the segmenter (run once)

The app does not read ground-truth crops: it reads crops cut by the S2 segmenter. The same 60 GNHK test pages as the deployed-system run were therefore read with the deployed cascade and `flat` (`results/e2e-test60__deployed-cascade-flat.json`).
- Segmentation was identical in both runs: 823 predicted lines, the same detection precision and recall, and the same ink coverage. Only the reading differs.

| 60 GNHK test pages | Without cleaning | With `flat` |
|---|---|---|
| Strict CER | 16.80% | **17.67%** |
| Strict WER | 38.3% | 39.9% |
| Content CER | 13.84% | 14.71% |
| Pages better / worse | — | 10 / 30 |

- **Page-level paired bootstrap** (line-weighted, 4,000 resamples, same method as the S2 comparison): cleaning is **1.3 points worse [0.47, 2.39]**; no resample favours cleaning.

**Decision: `flat` is not deployed; the default stays `none`.**
- The gain on ground-truth crops does not transfer to segmenter crops, which are what the app reads, and there the harm is significant.
- The cause is not established. On six GNHK *validation* pages, segmenter crops and ground-truth crops are darkened by the cleaning in the same way (about three times as many dark pixels), so a simple difference in pixel levels does not explain it.
- Not tested: segmenter crops are taller and include fragments of neighbouring lines, which the contrast stretch also darkens. No variant was designed from the test pages.
- The code and `calibration-flat.json` stay for experiments (`HTR_ENHANCE=flat`, `--enhance`). Any new variant must be chosen on validation *pages* (`eval_pipeline --split val`), not on ground-truth crops.

**Lesson for the report.** A preprocessing step was chosen on line-level validation and confirmed on line-level test, yet it made the end-to-end system worse. Line-level benchmarks on ground-truth crops are not sufficient evidence for changes to what the deployed pipeline reads.

**Still unknown.** Neither benchmark has notebook rules or show-through like the contributors' pages, where the problem was seen. Whether any cleaning helps there can only be measured on verified contributor lines.

## Limitations to state in the report

- GradeWise-HW has **three writers**. Leave-one-writer-out results describe these three writers; they are not evidence of general performance on unseen students.
- GNHK has no writer IDs, so a writer may appear in both GNHK train and test. GNHK test numbers may therefore be optimistic for unseen writers.
- Line segmentation is heuristic: a pretrained text detector plus ink grouping. End-to-end numbers include its errors; line-level numbers on ground-truth crops do not.
- Confidence is uncalibrated until `calibrate.py` has been fitted on held-out verified lines, and it is labelled as such in the app.
