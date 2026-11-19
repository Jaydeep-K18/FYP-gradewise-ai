# Handwriting recognition model selection

GradeWise AI · technical decision record · 2026-11-18

**Decision in one paragraph.** GradeWise will train its own line-level handwriting recogniser. The research model is **TrOCR-base-handwritten**, the deployable model is **TrOCR-small-handwritten**, and a **CTC recogniser (PyLaia)** is fine-tuned on the same data as the architectural control. Training runs in two stages: first public camera-captured English handwriting (GNHK, plus IIIT-HW-English-Word if its authors grant permission, with IAM replayed to limit forgetting), then a new consented, human-verified dataset of real student answer handwriting (**GradeWise-HW**) split strictly by writer. Zero-shot TrOCR, an open VLM (Qwen3-VL) and Gemini are measured as baselines on the same held-out writers. The deployed model is the smallest one that is not significantly worse than the best. It runs on CPU in a Python inference service that returns line boxes, text and a calibrated confidence. That confidence replaces the current Gemini "second read" signal in review routing. Gemini stops transcribing handwriting and remains the text-only grader and an optional, labelled baseline.

Evidence base: five research notes in `docs/research/research_notes/Handwriting recognition model selection/` (datasets, line-level HTR models, VLM and commercial OCR, segmentation and annotation, fine-tuning and compute). Every external figure below comes from those notes, which carry the source links and verification status. Figures marked **measured** were run on this project's machine on 2026-11-18. Figures marked **estimate** are my arithmetic, shown in full.

---

## 0. Audit of the current build: what is mocked, synthetic or wrong

| # | Finding | Severity | Correction |
|---|---|---|---|
| A1 | All handwriting transcription is done by **Gemini vision** (`server/src/pipeline/extract.ts`). There is no recognition model of our own. | Critical: misses the project's core objective | Replace stage 1 with our HTR service. Gemini transcription remains only as a labelled baseline or opt-in fallback. |
| A2 | The "second read agreement" signal is effectively broken. Since the 2026-11-16 config change, both reads go to the same model (`gemini-3.5-flash-lite`, temperature 0), so agreement is near 1 by construction and tells us nothing about legibility. | High: an incorrect implementation that looks like a signal | Remove it and replace with the calibrated HTR line confidence (§6). |
| A3 | `eval/synthetic/` (font-rendered "handwriting" sheets), the reference marks I assigned myself, `seed-demo.ts` and `report.ts`. The "8/8 agreement" result came from typed text in handwriting fonts and is **not evidence of anything**. | High: an artificial demonstration | Delete these files from the repository and the demo path. Font-rendered text is never used as training or evaluation data. |
| A4 | Answer **regions** are bounding boxes guessed by the vision model. Nobody has checked them against the scan. | Medium | Replace with real line boxes from segmentation, evaluated against annotated boxes. |
| A5 | **Question association and student identity** are guessed by the vision model. | Medium | Rule-based question-label detection on HTR output plus layout. Ambiguous cases go to the teacher, and identity comes from the filename or the teacher. |
| A6 | **Mock AI provider** is selectable at runtime (`AI_PROVIDER=mock`), although it is labelled. | Low | Restrict it to the automated test environment only. |
| A7 | **Routing thresholds and `riskScore`** are uncalibrated heuristics. | Medium (they are documented as provisional) | Calibrate on annotated lines (§6.4). |
| A8 | **Privacy**: real student scans sent to Gemini's free tier fall under terms that allow product improvement and human review (VLM notes). | High for real student data | No identifiable student images go to the free tier. Local HTR sends no images out at all, which is a privacy argument in its own right. |
| A9 | **`CLAUDE.md` contains the Gemini API key in plain text**, and nothing is committed yet. | High | Remove the key before the first commit. It is already in the gitignored `server/.env`. |
| A10 | **UI**: built by a sub-agent and never verified end to end in a browser for decisions, and its look is generic. | Medium | Redesign after the HTR core lands (§9, phase 5). |

**What is real and stays:** auth, assessments and rubrics, upload validation, private storage, the persistent job queue and worker, criterion-level grading with deterministic evidence-quote verification, teacher decisions, the audit trail, results/CSV and insights. These work on *any* transcription source, so swapping in our HTR leaves them intact.

---

## 1. Public datasets: verified comparison

| Dataset | What it is | Size | Capture | Labels | Licence / access | Role in GradeWise |
|---|---|---|---|---|---|---|
| **IAM** (FKI, Bern) | Modern English, adults copying LOB-corpus text | 657 writers, 1,539 pages, 13,353 lines, 115,320 words | Flatbed scan | page / line / word | Non-commercial research only; **registration required** (our access checks to fki.tic.heia-fr.ch timed out, so these figures come from search extracts of the official page) | **Replay set** to limit forgetting, and a forgetting check. *Not* a valid test for TrOCR: TrOCR-handwritten was fine-tuned on IAM (Aachen split). |
| **IIIT-HW-English-Word** (ICDAR 2024) | Modern English, phone or scan-app captures, 1,215 writers (972 F / 243 M, mostly 20-40) copying paragraphs | 20,800 pages, 757,830 words; splits 521,298 / 66,566 / 169,966 words | Phone camera | word boxes + transcripts (JSON) | **No licence stated** ("Copyright ©2020 All rights reserved" footer). Zip verified live: 12.7 GB, HTTP 200 on 2026-11-18. **Written permission needed.** | **Stage-1 domain adaptation** (camera domain, most writers), if permission is granted. Its own paper shows IAM-trained word accuracy dropping from 74.8 to 58.2 WRR on this set, which demonstrates the domain gap. |
| **GNHK** (ICDAR 2021) | Modern English in the wild: notes, lists, diaries | 687 images, 9,363 lines, 39,026 text units | Phone camera | word polygons + `line_idx`; tokens `%math%`, `%SC%`, `%NA%` | **CC BY 4.0** (GitHub `GoodNotes/GNHK-dataset`, verified) | **Stage-1** (line crops rebuilt from `line_idx`). Not exam-like, and its split is by image rather than writer, so it is used for training only. |
| **CVL** (TU Wien) | 311 writers, 7 short texts (6 English), ruled undersheet | ~1,600 pages | 300 dpi scan | word boxes (XML) | CC BY-NC 3.0, no registration (from a search extract; the site was unreachable) | Optional low-weight addition for ruled-paper cursive; the vocabulary is tiny. |
| **ClozeFormHandwriting** (AIED 2025) | Real classroom answer sheets, English single words | 3,000 word crops, no writer IDs | n/s | word label in filename | CC BY 4.0, Zenodo | **External out-of-domain test** (words). |
| Mendeley digitized exam papers (2026) | 50 student exam sheets with answer keys and teacher marks | 50 sheets | n/s | page + marks | Not verified (page returned HTTP 500) | Candidate external test for *grading*, once verified. |
| HANS (arXiv 2610.12363) | 5,213 scanned student answer-sheet pages, grade-8 **maths** | — | scan | char-level + strike-through regions | Not yet released | Precedent for annotating crossed-out text and for its annotation pipeline. |
| BRESSAY (ICDAR 2024) | 1,000 Brazilian student essays (**Portuguese**) | 1,000 pages / writers | scan | lines + markup | CC BY 4.0 | Precedent for transcription guidelines only. |
| **Rejected** | IIIT-HWS (synthetic fonts, already inside TrOCR's pretraining); IMGUR5K (repository archived Feb 2025, ships Imgur URLs, NC); Bentham/READ (historical); IIIT-HW-Dev and Indic sets (not English); RIMES (French) | | | | | |

**Conclusion.** We found **no public English, line-level dataset of student answer-sheet handwriting**. ClozeForm is 3k single words and HANS is unreleased maths. That gap is why GradeWise-HW (§5) is a contribution and not just a data chore. The public sets are useful mainly to move a pretrained model towards *camera-captured, modern, many-writer* handwriting before the student data does the final adaptation.

---

## 2. Pretrained recognisers: verified comparison

| Model | Architecture | Size | Weights & licence | Reported accuracy (protocol) | CPU speed | Fine-tune cost | Verbatim risk | Confidence signal | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| **TrOCR-small-handwritten** | ViT encoder + transformer decoder, autoregressive | 62M | HF; MIT per the unilm repo (card has no licence field) | IAM CER 4.22 (Aachen, case-sensitive, beam 10, no LM) | **Measured: 1.66 s/line greedy, 3.45 s beam-4** | T4-friendly | Decoder is a language model; tendency to auto-correct **not measured anywhere**. Indirect evidence is mixed. | Token log-probs (overconfident in attention decoders generally) | **Deployment candidate** |
| **TrOCR-base-handwritten** | same | 334M | HF, MIT | IAM CER 3.42 (same protocol) | **Measured: 8.47 s/line greedy, 20.97 s beam-4** | fp16 full fine-tune: 10k lines × 10 epochs in 2 h 40 min on an 8 GB laptop RTX 5060 (tutorial, non-peer-reviewed) | as above | as above | **Research model** |
| TrOCR-large-handwritten | same | 558M | HF, no licence field | IAM CER 2.89 | estimate ≥ 2× base → impractical on CPU | A100-class preferable | | | Excluded (CPU budget) |
| **PyLaia** `Teklia/pylaia-iam` | CNN + BiLSTM + CTC | not stated | HF, MIT | IAM CER 8.44 without LM / 7.50 with 6-gram LM (RWTH split) | 0.03 s/line (no LM) per its card | Light | No LM unless added, so it should preserve misspellings | CTC posteriors; temperature scaling documented (T≈2) | **Architectural control** |
| HTR-VT | ViT + CTC | 53.5M | Apache-2.0; weights on Google Drive (not reachable) | 4.7 own / 5.8 independent | fast (not measured) | From scratch ≈ 16 h on an RTX 4090 | low | CTC | Not chosen: weight access and retraining cost |
| DTrOCR | decoder-only | — | **no public weights** | 2.38 | — | — | | | Excluded |
| VAN / DAN | attention, line or page | — | Zenodo, CeCILL-C; DAN covers RIMES/READ only | VAN IAM line 4.97 | — | — | | | Not chosen: licence and English coverage |
| Kraken | CTC | — | Apache-2.0; **Linux/macOS only**; no English handwriting model | — | — | — | | | Excluded |
| **Qwen3-VL-2B / 4B** | Vision-language model, page or line | 2B / 4B | Apache-2.0 (2B card read) | No handwriting number for Qwen3-VL. Predecessor Qwen2-VL-7B scored **IAM page CER 2.30** zero-shot (Crosilla et al., arXiv 2503.15195) but 6.47 on French RIMES. | Not measured; a 2B VLM decoding a full page on this CPU is a poor fit (estimate) | QLoRA on a T4 reported feasible (secondary sources) | **Measured rewriting in VLMs:** perturbed-word studies show up to 14 F1 points lost, and WildHandBench (arXiv 2608.22959) attributes 63-91% of model handwriting errors to language priors | token log-probs | **Zero-shot baseline**; QLoRA arm only if time allows |
| Florence-2, PaddleOCR-VL, DeepSeek-OCR, GOT-OCR2, dots.ocr, olmOCR | document OCR VLMs | 0.2-3B | MIT / Apache-2.0 | **No verified handwriting numbers**; DeepSeek-OCR falls from ~90% to ~20% without linguistic support (arXiv 2601.03714) | — | — | high | — | Not chosen |
| Gemini 3.x (API) | proprietary VLM | — | API; free tier may use data and allow human review | No independent handwriting CER found | network | n/a | VLM rewrite risk | none calibrated | **Baseline** + text-only **grader** |
| Google Vision / Azure Read / AWS Textract | commercial OCR | — | paid; Textract may train on data unless opted out | No independent numeric handwriting comparison found | network | n/a | lower (pipeline OCR) | per-word confidence | Optional baseline (needs billing) |

### Why TrOCR is the primary, and why it was not picked by default

1. **Best accuracy among line models with usable public weights.** TrOCR has 3.42 / 4.22 IAM CER. The best alternatives with reachable weights are PyLaia at 8.44 and VAN at 4.97 (CeCILL-C), while DTrOCR and HTR-VT weights are unavailable or unreachable. Its 17.9M-line synthetic pretraining plus IAM fine-tuning is the strongest starting point for a **small** custom dataset.
2. **Mature tooling.** Hugging Face `VisionEncoderDecoderModel` and Seq2Seq training, existing ONNX exports (`Xenova/trocr-small-handwritten`), and an MIT licence.
3. **Its known weaknesses are measurable, and measuring them is part of our contribution:**
   - The language-model decoder may "correct" student misspellings or invent fluent text for illegible lines. Nobody has measured this for TrOCR, so we measure it (§6.3).
   - The 384×384 input squashes long lines. We measure CER by line length and split over-long lines at word gaps.
   - Token probabilities are overconfident, so we calibrate them (§6.4).
4. **CTC is kept as a controlled comparison, not discarded.** The evidence cuts both ways:
   - *For CTC:* models trained from scratch generalise better across datasets with CTC (arXiv 2411.17332). Writer adaptation gains are larger for CTC: about 25% relative CER at 16 lines and 50% at 256 lines, against about 10% and 40% for autoregressive models (Kohut & Hradis, arXiv 2302.06308 and 2503.19546).
   - *For TrOCR:* PyLaia's absolute IAM error is 2.5× TrOCR-base's.
   - Fine-tuning both on identical data settles the question for our domain.
5. **The VLM route is not primary**, for four reasons:
   - VLMs rewrite text measurably, which is exactly the wrong failure for grading evidence.
   - They produce page-level outputs with weaker line traceability.
   - CPU inference is impractical at our scale.
   - A fine-tuned 2B VLM would blur the research claim.

   Qwen3-VL zero-shot stays as a strong baseline, so if a VLM beats our model we will report it.

### Measured CPU latency on this laptop (Ryzen 7 5700U, 8 threads, PyTorch 2.9.1 fp32)

One IAM test line (3,278×128 px); median of 3 runs after a warm-up; script `htr/scripts/bench_cpu_latency.py`. This is a latency probe only: the line belongs to IAM, so the printed text is not an accuracy result.

| Model | Greedy | Beam 4 | Est. one 20-line page | Est. 30 papers × 2 pages |
|---|---|---|---|---|
| TrOCR-small | 1.66 s/line | 3.45 s/line | 33 s | 33 min |
| TrOCR-base | 8.47 s/line | 20.97 s/line | 2.8 min | 2.8 h |

Estimates use greedy decoding: 20 lines × s/line, then × 60 pages. TrOCR-base in PyTorch on this CPU is too slow for a batch of 30 papers. ONNX Runtime with int8 quantisation will be measured, and the deployment rule in §6.5 decides.

---

## 3. Recommended model and data combination

- **Research model:** TrOCR-base-handwritten → Stage 1 (public camera handwriting) → Stage 2 (GradeWise-HW + replay).
- **Deployed model:** TrOCR-small-handwritten trained the same way, unless base is significantly better (§6.5).
- **Control:** PyLaia-IAM fine-tuned on identical data with identical splits.
- **Baselines (zero-shot, same test writers):** TrOCR-small/base, PyLaia-IAM, Qwen3-VL-2B (line crops), Gemini (line crops and whole page), and optionally one commercial OCR.
- **Data:**
  - Stage 1 is GNHK lines (CC BY 4.0), plus a writer-stratified ~100k-word subset of IIIT-HW-English-Word (only with permission), plus IAM replay. CVL is optional.
  - Stage 2 is GradeWise-HW training writers mixed 1:1 with Stage-1 replay.
  - IIIT-HWS and all font-rendered text are excluded.

---

## 4. Combining public data with your handwriting

1. **Stage 1: domain adaptation.** One pass over public camera-captured handwriting moves the IAM-tuned model towards phone photos, uneven lighting and many writing styles. This is justified by the cross-domain collapse reported for IAM-trained models: 28-49% CER on other datasets (arXiv 2411.17332).
2. **Stage 2: in-domain fine-tuning.** Train on GradeWise-HW training writers, mixing each batch about 1:1 with replayed public lines. The replay limits catastrophic forgetting; there is no controlled study of mixing ratios, so 1:1 is a starting choice and an ablation.
   - Use full fine-tuning: LoRA/DoRA did not beat it on TrOCR in Huttner et al., WACV 2025 workshop (abstract-level).
   - Apply realistic augmentation on the fly: small rotation and shear, elastic distortion, blur, noise, brightness/contrast, JPEG artefacts, stroke erode/dilate. Augmented full fine-tuning gave about 1.5× the gain of no augmentation (Kohut & Hradis).
   - **No synthetic text images.**
3. **Ablations:**
   - Stage 1 on vs off.
   - Public-only vs custom-only vs both.
   - A learning curve over the number of custom training writers (25 / 50 / 100%), which tells us how many writers are actually needed.
   - Augmentation on vs off.
   - small vs base vs CTC.

---

## 5. GradeWise-HW: dataset preparation and annotation pipeline

**Target.** 30 writers (minimum 15), 6-10 pages each of genuine answer-style writing, about 20 lines per page.
- Target: ≈ 4,800 lines.
- Minimum: 15 × 5 × 20 ≈ 1,500 lines.
- Optionally, each writer also copies one fixed **probe page** containing known deliberate misspellings, digits and punctuation, which lets us measure misspelling preservation exactly.

**Pipeline.**
1. **Consent and intake.** Each writer signs a consent form (purpose, uses, anonymisation, right to withdraw, retention) and gets a pseudonymous writer ID (`W001`…). Record capture device (phone or scanner), paper type, and print vs cursive. Scan at 300 dpi, or use phone document mode.
2. **Redaction first.** Blank out names, roll numbers and signatures before any annotation, model call or backup, as HANS did for its release.
3. **Preprocessing.** Perspective correction for phone photos, deskew, and **grayscale (not binarised)**: Reul et al. found grayscale beat binarised input for CRNN models (arXiv 2008.02777, printed text, indirect evidence). Binarisation stays as an ablation.
4. **Line proposals.** Automatic line boxes from docTR's DBNet word detector (Apache-2.0, runs on Windows) grouped into lines. Kraken's segmenter is Linux/macOS-only. The annotator fixes, merges or splits the boxes. The corrected boxes become segmentation ground truth, and if docTR proves poor we fine-tune a line detector on them.
5. **Transcription.** The draft comes from zero-shot TrOCR running locally; no student images go to external APIs. **The writer corrects their own lines** (they know what they wrote) to exact verbatim text, following the guidelines:
   - Keep misspellings and punctuation exactly as written.
   - Exclude crossed-out text and flag it, following HANS practice.
   - Write `[?]` for an illegible word and flag the line.
   - Flag maths and diagrams (`%math%`, as in GNHK) and exclude them from text CER.
   - Put insertions in reading order only when unambiguous.
6. **Verification.** A second person checks every line. Only lines in state `verified` enter training or test. **About 10% of lines are blind double-transcribed without the draft** to measure inter-annotator CER (the noise floor) and to check whether the draft biased annotators.
7. **Export.** Grayscale line PNGs plus a JSONL manifest: `line_id, writer_id, page_id, image, text, flags, box, source, dataset_version`. Releases are versioned (v0.1, v0.2, …) and the test-writer list is frozen.

**Tool decision.** Build a lean **Annotation workspace inside GradeWise** rather than use eScriptorium (MIT, but a Docker deployment), Label Studio (no PAGE XML export), or Transkribus (its terms licence uploaded content and restrict personal data without a data-processing agreement). The in-app workspace:
- keeps student data in our private storage;
- reuses the PDF viewer, auth and audit trail;
- enforces consent and verification states;
- lets teacher transcription corrections in the review screen become opt-in training lines later (a data flywheel).

---

## 6. Training, validation, testing and integration

### 6.1 Writer-independent splits
- All GradeWise-HW writers are assigned once, with a fixed seed, to **5 folds**. Folds are stratified by capture device and by print vs cursive, and the assignment is recorded in the repository.
- **Development split:** folds 1-3 train, fold 4 validation, fold 5 test. The test fold is not inspected until the final run.
- **Reported results:** 5-fold leave-writers-out cross-validation for zero-shot baselines (evaluated on every writer), fine-tuned TrOCR-small and PyLaia. TrOCR-base runs on the fixed split plus as many folds as compute allows, and the report states how many.
- Public-data writers never overlap custom writers. IAM is used only for replay and for a forgetting check, never as the headline test.

### 6.2 Metrics
- **CER and WER:** corpus-level (total edits over total reference characters or words), computed with `jiwer` in two normalisations:
  - *strict:* case-sensitive, punctuation kept.
  - *content:* lower-cased, punctuation removed, whitespace collapsed; this is what grading cares about.
- **Breakdowns:** per-writer CER distribution, and CER by line length.
- **Statistics:** 95% confidence intervals by bootstrap over **writers**; paired bootstrap for model-vs-model differences.
- **Speed:** latency per line on CPU, measured on this machine.

### 6.3 Verbatim-fidelity metrics (our grading-specific addition)
- **Misspelling preservation:** the share of annotated student misspellings that are reproduced exactly (from natural misspellings and the probe page).
- **Hallucinated insertions:** characters output on lines marked illegible, struck out or blank.

These test the main risk of language-model decoders and VLMs for grading. We found no published measurement of either on handwritten student text.

### 6.4 Confidence and calibration (feeds review routing)
- **Line confidence:** TrOCR uses mean and minimum token log-probability; PyLaia uses the CTC posterior.
- **Calibration:** temperature scaling on the validation fold, then report:
  - **AUROC** for detecting lines with CER > 10%;
  - **ECE**;
  - the **risk-coverage curve and AURC**, meaning how much error remains if the teacher reviews the lowest-confidence k% of lines.
- **Comparison:** evaluated against the model's self-reported confidence and against Gemini as a second reader.
- This closes gap G1 from `research-notes.md`: transcription quality as an explicit, *calibrated* review signal.

### 6.5 Deployment rule
Deploy the smallest model whose content-CER is not significantly worse than the best model (paired bootstrap over writers, 95%). If base wins significantly, deploy base exported to ONNX with int8, provided its measured CPU latency is under 3 s per line; otherwise deploy small and report the trade-off.

### 6.6 Integration into GradeWise
```
Node worker ──page image──▶ htr-service (Python 3.12, FastAPI, ONNX Runtime, CPU)
                              1 preprocess: perspective, deskew, grayscale
                              2 line detection: docTR DBNet → line grouping
                              3 recognition: fine-tuned TrOCR → text + token log-probs
                              4 calibrated line confidence
◀── lines [{page, box, text, confidence, modelVersion}] ──
Node: question association (labels "Q1", "1.", "1)", "Ans 2", "(a)" at line starts + left-margin x)
      → ExtractedAnswer.text from lines; regions = real line boxes; legibility from calibrated confidence
Grading: Gemini, text only, on our transcription (paid tier or anonymised text)
Routing: HTR line confidence replaces "second read agreement"
Review UI: teacher sees the line crop, our text, and the confidence; transcription corrections are stored (opt-in → future training data)
```
**Why Python, given CLAUDE.md's preference for MERN.** Training, ONNX export and segmentation are Python-native, and running beam search and detection in Node would be engineering without research value. The service is small, stateless and versioned. Every extraction records the model version.

---

## 7. Compute plan

**Local machine (measured).** Ryzen 7 5700U, 15 GB RAM, **no CUDA GPU**. It is good enough for annotation, preprocessing, evaluation, CPU inference and PyLaia experiments, but not for TrOCR training.

**Training on a cloud GPU (needs your account):**
- **Kaggle** (free T4×2 / P100). The weekly quota (about 30 h) and session limits come only from conflicting secondary sources, so check your account.
- **Colab** with compute units: a T4 is about 1.19 units per hour, roughly $0.12/h (third-party measurement, March 2026).

**Throughput basis (estimate).** The one verified data point is TrOCR-base fine-tuning at 100k samples in 2 h 40 min ≈ **10.4 samples/s** on an 8 GB laptop RTX 5060. I assume a T4 reaches about 50-70% of that, so ≈ 5-7 samples/s. TrOCR-small is assumed ≈ 3× faster. **This must be confirmed with a 200-step benchmark before committing GPU hours.**

| Run | Samples | TrOCR-base on T4 (est.) | TrOCR-small (est.) |
|---|---|---|---|
| Stage 1: 100k public words/lines × 1 epoch | 100k | 4-5.5 h | 1.5-2 h |
| Stage 2: 6k lines (3k custom + 3k replay) × 15 epochs | 90k | 3.5-5 h per run | 1.2-1.7 h per run |
| 5-fold cross-validation of Stage 2 | 450k | 18-25 h | 6-8 h |
| Ablations (4-6 runs, small model) | — | — | 5-10 h |
| PyLaia runs | — | ≈ 1-3 h total | — |

**Plan total ≈ 35-50 T4-hours**: roughly 1.5-2 weeks of Kaggle's free quota, or about $5-8 of Colab units. This is why cross-validation runs on small and PyLaia, while base runs on the fixed split plus as many folds as the budget allows.

**Inference.** On CPU in the app (§2 table). No GPU is needed at deployment.

---

## 8. Expected limitations and mitigations

| Limitation | Mitigation |
|---|---|
| Few writers, so wide confidence intervals | Leave-writers-out cross-validation; writer-level bootstrap intervals; learning curve; recruit beyond 30 writers if possible; never report a single-split number alone |
| Writers are university students writing assignments, not school exams under time pressure | Include real past exam scripts where you have them; report the domain clearly |
| Errors in line segmentation propagate to recognition | Evaluate segmentation separately against annotated boxes; flag uncertain lines for review; let the teacher fix boxes |
| TrOCR squashes long lines into 384×384 | Split at word gaps above an aspect-ratio threshold; report CER by line length |
| Language-model decoder auto-corrects or hallucinates | Measure misspelling preservation and insertions (§6.3); the CTC control; low-confidence lines go to the teacher |
| Maths, diagrams and symbols | Out of scope for text HTR: detect, flag `%math%`, route to the teacher |
| Licences: IAM and CVL are non-commercial, IIIT has no licence | Fine for academic research; get IIIT permission in writing; GNHK (CC BY) fallback; do not ship IAM-derived weights commercially |
| Contamination: TrOCR saw IAM; VLMs may have seen IAM or GNHK | Headline results only on our own unpublished writers |
| Annotation errors and draft bias | Writer self-transcription, second-person verification, 10% blind double transcription with inter-annotator CER |
| Privacy of student data | Consent, pseudonyms, redaction before processing, local inference, no free-tier API on identifiable images |
| GPU quota and session limits | Frequent checkpoints, resumable training, small model first |
| CPU latency | Measured choice of small vs ONNX-int8 base; recognition runs in the background worker |

---

## 9. Execution plan

| Phase | Work | Needs from you |
|---|---|---|
| **P0: start now** | `htr/` Python package: manifest schema, `jiwer`-based evaluation with tests, baseline runner, ONNX latency test. Annotation workspace in GradeWise (line boxes, transcription, verification states, writer IDs, consent tracking). Delete the synthetic demo (A3). Restrict the mock provider (A6). Download GNHK. Consent form and annotation guidelines. | — |
| **P1: first data** | Scans from the first 5 writers; segmentation evaluation; annotation; **zero-shot baseline CER/WER on real student handwriting** (first go/no-go evidence) | Scans and consent from 5 writers |
| **P2: training** | Kaggle notebooks: Stage 1, Stage 2, ablations, PyLaia control | Kaggle (or Colab) account; IAM registration; IIIT permission |
| **P3: integration** | `htr-service`, calibrated confidence, routing replaces A2, question association replaces A5 | — |
| **P4: final evaluation** | 5-fold results, confidence intervals, fidelity metrics, risk-coverage, downstream effect of transcription errors on grading | All writers annotated |
| **P5: UI redesign** | Review workspace built around line crops, recognised text and confidence; dashboard and visual system | — |

**Revised research contribution** (replaces the LLM-routing framing in `research-notes.md` §3-4):
1. **GradeWise-HW:** a consented, human-verified, writer-labelled, line-level dataset of real English student answer handwriting, with documented annotation guidelines and inter-annotator agreement.
2. **A writer-independent comparison** of pretrained vs fine-tuned recognisers (TrOCR-small/base, CTC, open VLM, Gemini) on this data, including *verbatim-fidelity* metrics that matter for grading.
3. **A calibrated recognition confidence** evaluated as a review-routing signal with risk-coverage analysis.
4. **Engineering:** integration into a human-in-the-loop grading system with traceable line boxes and teacher corrections.

Novelty claims are limited to what the experiments support.
