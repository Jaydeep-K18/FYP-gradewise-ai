# HTR and answer-extraction improvements

Last updated: 2026-12-05. All CER/WER figures are strict (case and punctuation count) unless marked *content*. Brackets are 95% bootstrap intervals by writer or page. Full experiment log: `docs/research/htr-experiments.md`.

## 1. The fine-tuning regression: diagnosis

**Symptom.** After fine-tuning TrOCR on GNHK (phone photos of everyday notes), the models got much better on GNHK but **worse on handwriting from other sources**.

| Model | GNHK test strict CER (1,906 lines) | CVL test strict CER (566 lines, 283 unseen writers) |
|---|---|---|
| TrOCR-small, pretrained | 36.1% | 14.0% |
| TrOCR-small, fine-tuned (E1-GPU) | 14.2% | 16.0% |
| TrOCR-base, pretrained | 31.8% | 12.5% |
| TrOCR-base, fine-tuned (E4) | 13.2% | 14.5% |

**Cause.** CVL is clean, scanned, IAM-like handwriting. The pretrained TrOCR checkpoints were themselves fine-tuned on IAM, so they already read it well. Fine-tuning on 5.4k GNHK lines specialised the weights to phone photos and overwrote part of that knowledge (catastrophic forgetting). This was confirmed by the WiSE-FT curve below: moving the weights back towards the pretrained model recovers CVL accuracy.

**Fix: WiSE-FT weight interpolation** (Wortsman et al., CVPR 2022). The deployed weights are `α·fine-tuned + (1 − α)·pretrained`, with α chosen on validation only.

| α (TrOCR-small) | 0 (pretrained) | 0.25 | 0.50 | **0.75** | 1.0 (fine-tuned) |
|---|---|---|---|---|---|
| GNHK val CER | 32.5% | 19.7% | 14.2% | **12.1%** | 12.6% |
| CVL val CER | 13.5% | 12.2% | 12.0% | **12.2%** | 14.9% |

| α (TrOCR-base) | 0.50 | **0.75** | 1.0 |
|---|---|---|---|
| GNHK val CER | 11.4% | **9.6%** | 10.4% (E4) |
| CVL val CER | 10.7% | **11.5%** | 14.3% |

- α = 0.75 keeps all of the in-domain gain and most of the out-of-domain accuracy. This was selected by a rule fixed before looking at test data.
- **Test result:** WiSE base α 0.75 is 12.1% on GNHK test (vs 13.2% for E4) and 11.7% on CVL test (vs 14.5%). On CVL content CER (11.0% → 7.9%) the gain is −3.0 points [−3.5, −2.6]; on GNHK it is −1.05 [−1.45, −0.71]. Both are significant.
- **Not done:** repeating the fine-tuning with 3 seeds (survey item 3). The owner chose to defer extra Colab runs; the result is from one seed.

## 2. Reproducible baseline

`htr/gradewise_htr/evaluate.py` scores any model on fixed, saved line sets and writes `results/<set>__<model>.metrics.json` plus per-line predictions. The **deployed cascade** baseline:

| Set | Lines | Writers | Strict CER | Strict WER | Content CER |
|---|---|---|---|---|---|
| GNHK test | 1,906 | 171 | 11.9% [9.8, 14.6] | 34.1% | — |
| CVL test (external) | 566 | 283 | 11.9% [10.8, 13.1] | 31.3% | 8.1% |
| GNHK test, 60 full pages through our own line finding | 601 GT lines | — | 16.8% | 38.3% | 13.8% |
| **Own students (W001–W003)** | — | 3 | **not measured yet** | | |

The last row is blocked: none of the 5,497 imported contributor lines has been verified yet (all *pending* on the Handwriting data page). Model drafts are never used as ground truth. As soon as about 50 lines per writer are verified, the same `evaluate.py` gives CER/WER per writer for every model on identical crops.

## 3. New analysis: page error = line finding + reading

On the same 601 ground-truth lines of 60 GNHK test pages:

| Input to the recogniser | Strict CER | Content CER |
|---|---|---|
| Ground-truth line crops (perfect line finding) | 9.6% | 7.2% |
| Our own line finding (segmenter S2) | 16.8% | 13.8% |

**About 43% of full-page error comes from line finding, not from reading.** Lines are found with 76.9% recall and 66.5% precision at IoU ≥ 0.5. A better recogniser alone cannot remove this part, so segmentation is a first-class target for further work, alongside fine-tuning on the project's own writers.

## 4. New analysis: can the teacher trust a line that is not flagged?

`htr/scripts/analyse_confidence.py` recomputes each line's confidence and low-confidence flag exactly as the service does. "Bad" = line CER above 10% (the calibration target), "badly wrong" = above 30%. Output: `htr/results/confidence-analysis.json`.

| | GNHK test (unseen writers, same source) | CVL test (unseen writers, different source) |
|---|---|---|
| Lines flagged for checking | 35.3% | 32.7% |
| **Unflagged lines that are bad** (confident but wrong) | 14.2% | 28.3% |
| **Unflagged lines that are badly wrong** | **2.2%** | **0.8%** |
| Badly wrong lines that the flag catches | 90.5% | 93.5% |
| Flagged lines that really are bad | 73.4% | 84.9% |
| Calibration error (ECE, 10 bins) | 0.066 | **0.213** |
| Mean confidence vs observed reliable rate | 0.70 vs 0.65 | 0.74 vs 0.53 |
| AUROC | 0.877 | 0.863 |

- **The flag works as a filter for serious misreadings** on both sets: more than 90% of badly wrong lines are outlined for the teacher.
- **The calibration does not transfer to a different source.** It was fitted on GNHK validation lines. On CVL it is over-confident by 21 points. The app's wording was changed accordingly: confidence is described as "calibrated on one handwriting dataset … treat it as a guide", not as a probability.
- Re-calibrating on verified contributor lines is the planned fix (blocked on verification, §2).

## 5. Finding each question's answer

Real student papers often have no clearly written question number, or the recogniser misreads it ("Q1$p", "913."). Before this sprint, an answer was found only from a written number. Unmatched answers were left unassigned, so a teacher would see "not located" for answers that were on the page.

**New method** (`server/src/pipeline/htr.ts`, `associate`):

1. **Written numbers first** (strong, weak or number-only markers), as before.
2. **Copied question text.** Students often copy the question before answering. A weighted, order-preserving word match (IDF weights across the paper's questions, tolerant of misread words: 5-letter prefix or ≤ 30% edit distance) over a window of up to 3 lines finds the copy.
3. **Headings worded like the question** (bag of distinct words, high precision required).
4. **Partly read numbers** ("89." for Q9) in the expected position, only when the line also shares words with that question.
5. **Order constraints.** Strong copies (≥ 7 words) are trusted anywhere. Weaker evidence is accepted only for the next two unanswered questions. A written number that contradicts a strong copy of another question is overruled. Both cases are shown to the teacher.

Every answer placed this way is marked `labelMatch: 'inferred'` with the method used, and is routed to review: *recommended* for copy/heading/number, *required* when a number was read but overruled. The review screen shows "Found by copied question text", "Number read as 9" and so on.

**Result on the two real 20-question papers** (W001 and W003, production readings; the new method compared with the one in commit 7f90cae):

| Paper | Answers located before | After | Lines not assigned to any answer, before → after |
|---|---|---|---|
| W001 | 10 / 20 | 20 / 20 | 32 → 2 |
| W003 | 5 / 20 | 20 / 20 | 110 → 4 |
| W001, alternative segmentation | 6 / 20 | 18 / 20 | 32 → 2 |
| W003, alternative segmentation | 5 / 20 | 19 / 20 | 134 → 4 |

**Caveat:** the rules were developed on these two papers, so this is not a held-out result. Unit tests (`server/tests/htr.unit.test.ts`, "locating answers") pin the behaviour on a fixture of 6 real questions.

### 5.1 Answers written out of order (added 2026-12-06)

**Problem.** In a test on papers from a public dataset (Mendeley Data sf3kvjwknt, a Data Science exam: 20 MCQs and 15 short answers), students wrote short answers out of order ("27." after Q34), numbering them with bare numbers. A bare number could only start a *later* question, so these answers were merged into the answer before them and shown as "not located".

**Rule.** A number opening a line ("27.", "28,", "30 continuous") now starts a question not yet found, earlier or later, when that line or the next line mentions that question's wording. A list item that does not mention the question ("1) fast to compute") stays answer text. Papers that use explicit markers ("Q4") are unchanged. Answers placed this way are `inferred` with method `number_and_wording` and routed for *recommended* review ("Written out of order").

**Result** (same two papers, read and graded by the app before and after the change):

| Paper | Answers located before | After | AI-suggested total before → after (dataset teacher's total) |
|---|---|---|---|
| Student_1 | 23 / 35 | 33 / 35 | 15 → 24 (33) |
| Student_2 (hard-to-read writing) | 11 / 35 | 13 / 35 | 4 → 7 (23) |

**Caveat:** found on 2 papers and checked with 4 unit tests. Not re-measured on W001/W003.

### 5.2 Multiple-choice runs and a stray "Q1" (added 2026-12-06)

**Problem.** In a batch of 10 papers from the same dataset, three papers lost most of their answers:
- **A stray "Q1".** Student 4 wrote "Q1 - 1.5 IQR" (the first quartile) inside an answer. This one explicit-looking marker switched the whole paper to explicit-marker mode, so its bare numbers were ignored and 25 lines were left unassigned.
- **MCQs at the end.** Students 5 and 6 wrote their MCQ letters ("1. A", "2, D", "3, A" …) after Q30, so a bare number could not go back to Q1 and all the letters were merged into Q30.
- **Two columns.** MCQs written in two columns are read interleaved (1, 11, 2, 12 …).

**Rules.**
- A paper uses explicit markers only when two or more questions have one, or one question has one and fewer than five questions are numbered with bare numbers.
- A **run of short numbered answers** (the number plus at most 3 characters, such as "2, D") places each answer by its number, earlier or later, but never on an answer already found. A line counts as part of a run when the next consecutive number appears as a short numbered line within the next 3 lines, or when the answer being read itself began with a short numbered line. Placed answers are `inferred` with method `number_sequence` and routed for *recommended* review ("Placed by numbered run").

**Result** (the same stored papers re-read and re-graded by the app; dataset teacher's total in brackets):

| Paper | Answers located before | After | AI-suggested total before → after |
|---|---|---|---|
| Student_4 (stray "Q1", two MCQ columns) | 2 / 35 | 31 / 35 | 0 → 23 (36) |
| Student_5 (MCQs at the end) | 7 / 35 | 23 / 35 | 1 → 9 (26) |
| Student_6 (MCQs at the end, hard-to-read writing) | 7 / 35 | 11 / 35 | 6 → 8 (29) |

**Remaining.**
- A misread number stays answer text: for example, "S.B" for "5. B" and "g. A" for "9. A".
- An unnumbered first answer stays unassigned and is shown to the teacher as unmatched writing.

**Caveat:** found on these papers and checked with 3 unit tests. It is not a held-out result.

## 6. No question is silently skipped

- Every question in the assessment gets an evaluation, whether or not an answer was found.
- **Not located:** no marks are suggested, review is *required*, and the screen says the reader may have missed it. It also shows the paper's unmatched writing so the teacher can find it.
- **Unreadable** (most lines low-confidence): no marks suggested, *required* review.
- **Script not supported** (Hindi, Marathi, Gujarati answers): not read at all, *required* review (see `docs/MULTILINGUAL_SUPPORT.md`).

## 7. Teacher correction of a transcription (new)

On the review screen the teacher can **type in** an answer that was not read, or **correct** a misreading, before deciding (`PUT /api/evaluations/:id/answer-text`).

- The teacher's text replaces the transcript. The AI then suggests marks for that one question again (one call per grading run), with the usual evidence checks and routing.
- **The recogniser's reading is kept** in `corrected.machineText`, with who corrected it and when. This is also recorded as an `evaluation.answer_corrected` audit event. It makes each correction a measurable example of recogniser error, and a candidate training example once the writer has consented.
- **Blocked:** after a decision (reopen first), while the paper is processing, or with blank text (record 0 marks instead).
- **A full re-run of the paper is refused** once the teacher has typed any answer text, because re-reading the scan would discard it.
- **Tested:** `server/tests/api.integration.test.ts`, "lets the teacher correct an answer text…".

## 8. Also fixed in extraction

- Papers seemed stuck while being read. They now show page-by-page progress (`docs/PERFORMANCE_OPTIMIZATION.md` §3).
- Answer text normalisation now keeps combining marks (`\p{M}`). Before this, Devanagari and Gujarati vowel signs were stripped, so evidence quotes in those scripts could match the wrong words (दान vs दिन).
- **Marks resting on a doubtful line now require review.** When an awarded criterion's evidence quote shares a phrase with a line the recogniser was unsure about, the answer is routed to *required* review (`EVIDENCE_ON_UNCERTAIN_READING`). An answer with any doubtful line is never *routine*.

## 9. Known limitations

- No CER yet on the project's own students (§2); every HTR number above is on public data.
- WiSE-FT result from one seed.
- Line finding causes about 43% of page error.
- The answer-location rules were tuned on two papers.
- Calibration is over-confident on a different handwriting source.
- Maths, diagrams and non-English scripts are not read.
