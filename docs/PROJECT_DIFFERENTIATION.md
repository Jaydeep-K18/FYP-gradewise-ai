# How GradeWise AI differs from prior work

Last updated: 2026-12-05. Based on the team's literature survey (`docs/GradeWise_Literature_Survey.pdf`, §9–11; papers [1]–[6] below) and on what the code and experiments in this repository actually do.

Status labels are strict:
- **Implemented**: in the code, with automated tests.
- **Measured**: an experiment with saved results in this repository.
- **Under investigation**: started, with a result still missing.
- **Future work**: not started.

Combining existing components is **not** claimed as novelty. The research contribution is limited to what was measured.

## 1. Gap-by-gap

| Gap in prior work (survey §9) | What GradeWise AI does | Status | Evidence |
|---|---|---|---|
| **G1. Reading and judging are mixed.** No grading study reports a transcription error rate; when a mark is wrong, nobody can tell whether the handwriting was misread or the answer misjudged [3]–[6]. | Reading and grading are separate, stored stages. Every line keeps its text, box on the scan, confidence and the model that read it. **New:** page error is split into line finding vs reading; the teacher can correct the text and get a fresh suggestion, with the machine reading kept. | Implemented + measured | Line finding causes about 43% of page error (16.8% vs 9.6% CER on the same 601 lines). `HTR_AND_EXTRACTION_IMPROVEMENTS.md` §3, §7 |
| **G2. Handwriting models proven only on clean benchmarks** [1]. | Own TrOCR cascade fine-tuned on GNHK phone photos and tested on 283 unseen CVL writers and 60 full pages including line finding. | Measured. **Own students: under investigation** (5,497 lines loaded, none verified yet) | `HTR_AND_EXTRACTION_IMPROVEMENTS.md` §2 |
| **G3. WiSE-FT untested for text recognition** [2]. | WiSE-FT applied to an encoder–decoder handwriting model. α chosen on validation only; the full α curve (0–1) is published. | Measured (one seed; seed repeats deferred by the owner) | Fixes the fine-tuning regression: CVL content CER −3.0 points [−3.5, −2.6], GNHK −1.05 [−1.45, −0.71]. `HTR_AND_EXTRACTION_IMPROVEMENTS.md` §1 |
| **G4. Confidence is not trustworthy.** Repeated-run spread misses consistent misreadings and was confidently wrong about one time in four [4]; no paper measures calibration. | Line confidence is calibrated; doubtful lines are re-read by the larger model. **New:** the confident-but-wrong rate and calibration are measured on two unseen-writer sets. **New:** an answer with any doubtful line is never Routine, and marks resting on a doubtful line require review even when the grading runs agree. | Implemented + measured | Unflagged lines badly wrong: 2.2% (GNHK) and 0.8% (CVL); the flag catches more than 90% of badly wrong lines. **Calibration does not transfer:** ECE 0.066 on GNHK vs 0.213 on CVL. `HTR_AND_EXTRACTION_IMPROVEMENTS.md` §4 |
| **G5. Teacher authority is optional** [3], [4], [6]. | No mark becomes final without a signed-in teacher's approve, edit or reject, enforced in code. Every decision, correction and reopen is audited; exports contain approved marks only. There is no "trust the AI" mode, and bulk approval covers only Routine items as an explicit, audited action. | Implemented | `server/tests/api.integration.test.ts` |
| **G6. AI explanations are not checked.** | Every evidence quote is checked against the student's text and unverifiable quotes are flagged. Marks are clamped per criterion, totals are computed in code, and two grading runs are compared. **New:** this works in Devanagari and Gujarati (combining marks kept). | Implemented + measured | 37/37 quotes verified on typed Hindi, Marathi, Gujarati and English answers. `MULTILINGUAL_SUPPORT.md` §3 |
| **G7. Student data leaves the institution** [3]–[6]. | Handwriting is read by our own model on our own server; only typed text goes to the grading model. **New:** Indic-script papers are not misread; the teacher reads them. | Implemented | Gemini vision is only an opt-in, labelled baseline |
| **G8. Weak evaluation practice** [2]–[6]. | Model choices on validation only, bootstrap intervals, an unseen-writer test set. **New:** the exact Gemini model version, prompt version and temperature are stored with every grading run. **New:** reproducible scripts for speed, confidence, multilingual and batching experiments. | Implemented + measured | `TESTING_AND_BENCHMARKS.md` |

## 2. Survey §11 improvements: what happened to each

| # | Improvement | Outcome |
|---|---|---|
| 1 | Measure our own students' handwriting | **Blocked** on line verification by the contributors (0 of 5,497 verified). The scoring pipeline is ready. |
| 2 | Split full-page error into line finding vs reading | **Done.** 9.6% reading-only vs 16.8% end to end on the same lines. |
| 3 | Full WiSE-FT curve, plus 3 seeds | **Curve done** (validation α 0–1 for small; 0.5–1 for base). **Seeds deferred** by the owner (Colab time). |
| 4 | Confident-but-wrong rate | **Done** for GNHK and CVL; own students blocked (item 1). |
| 5 | Calibration on unseen writers | **Done** for CVL (ECE 0.213, over-confident); the UI wording was corrected. Own students blocked. |
| 6 | Grade one part at a time; totals in code | Totals were already computed in code. One-question-per-call vs six: **measured** (`TESTING_AND_BENCHMARKS.md` §4); the owner decides the setting. Teacher-typed corrections already use one question per call. |
| 7 | Never Routine if reading was doubtful | **Done**, with tests (`htr.unit.test.ts`). |
| 8 | Agreement study (two teachers, blind) | **Not built: owner's decision** (2026-12-04). The workflow stays: AI suggests, teacher approves, edits or rejects. Listed as future work. |
| 9 | Accuracy per review level | **Not built** (needs the comparison study of item 8). Future work. |
| 10 | Pin model version, prompt and temperature | **Done.** Each AiSuggestion stores `runs[]` with model, model version, temperature and validity; the review screen shows them. |

## 3. What can honestly be called a contribution

1. **An empirical result on robust fine-tuning for handwriting recognition (G3).**
   - WiSE-FT interpolation removes most of the out-of-domain regression caused by fine-tuning TrOCR on in-the-wild handwriting, without in-domain loss.
   - It was measured on two test sets with writer-level bootstrap intervals. One seed.
2. **Measured trust in the reading stage (G1, G4).**
   - How much page error is line finding vs reading.
   - How often unflagged lines are wrong on unseen writers.
   - The finding that calibration fitted on one handwriting source is over-confident on another.
3. **A system design that keeps reading errors visible to the teacher (G1, G4–G7).** This is an engineering integration, not a research claim:
   - Calibrated line confidence feeds review routing.
   - Marks resting on doubtful lines require review.
   - Evidence quotes are verified in any script.
   - The teacher can correct the transcript; the machine reading is kept.
   - No mark is final without the teacher.

## 4. Future work

- CER, confident-but-wrong rate and calibration on the project's own students; then fine-tuning (E2) and re-calibration on verified lines.
- WiSE-FT seed repeats.
- Better line finding (43% of page error).
- Calibrating the review thresholds against real teacher decisions (they are provisional).
- Agreement study and per-review-level accuracy (owner deferred).
- Indic handwriting recognition (`MULTILINGUAL_SUPPORT.md` §5).

## References

[1] M. Li et al., "TrOCR: Transformer-based optical character recognition with pre-trained models," AAAI 2023, doi:10.1609/aaai.v37i11.26538.
[2] M. Wortsman et al., "Robust fine-tuning of zero-shot models," CVPR 2022, doi:10.1109/CVPR52688.2022.00780.
[3] G. Kortemeyer, J. Nöhl, D. Onishchuk, "Grading assistance for a handwritten thermodynamics exam using artificial intelligence," Phys. Rev. Phys. Educ. Res. 20, 020144, 2024.
[4] T. Liu et al., "AI-assisted automated short answer grading of handwritten university level mathematics exams," arXiv:2408.11728, 2024.
[5] A. Caraeni, A. Scarlatos, A. Lan, "Evaluating GPT-4 at grading handwritten solutions in math exams," LAK '25, 2025.
[6] Y. Yang et al., "Pensieve Grader," arXiv:2507.01431, 2025.
