# GradeWise AI — Research Notes

> **Superseded in part (2026-11-18).** The problem statement and contributions (§3–4) are replaced by the HTR-centred contribution in [reports/Handwriting recognition model selection.md](reports/Handwriting%20recognition%20model%20selection.md) (§9). The literature findings and gaps below still hold; gap G1 is now addressed by calibrated HTR line confidence.

Status: initial direction, set 2026-11-16. Source evidence is in [literature-notes.md](literature-notes.md) (24 papers, each opened and verified; most read at abstract level only). Numbers in `[n]` refer to that file's bibliography.

## 1. What prior work establishes

| Finding | Evidence | Strength |
|---|---|---|
| Transcription, not rubric application, is the dominant error source when grading handwritten work | 87% of the best model's errors were transcription failures [21]; raw vs corrected OCR gives a substantial grading-accuracy gap [22]; handwriting conversion was the main challenge [7] | Author-reported |
| Vision-LLM grading alone is not accurate enough for summative use; a human verifier is recommended | [6][7][9][19][20] | Author-reported |
| Rubric / criterion-level formulations beat whole-score prediction, and part-wise grading is more reliable than whole-problem grading | [13][7][9] | Author-reported |
| LLM self-reported confidence is overconfident in general [14]; for grading the evidence conflicts — self-reported was better calibrated but top-skewed in one study [17], repeated-sampling consistency flagged errors in another [18] | [14][17][18] | Author-reported, conflicting |
| Confidence-based deferral to humans already exists for typed text [4][16][18] and for handwritten mathematics [8][19][20] | — | Author-reported |
| Models hallucinate content that is not on the page [21]; cited evidence spans may be post-hoc rather than causal (shown for human tutors) [23] | [21][23] | Author-reported |

## 2. Limitations and gaps

**Stated by authors**
- Handwriting extraction needs improvement; routing rules need refinement [8].
- Roughly 70% of items still go to humans under a strict filter [20]; 35–65% automation at target quality [16].
- LLMs sometimes award marks for effort on wrong or mis-recognised answers [22].

**Inferred by us (from abstracts — absence in an abstract is not proof of absence in the paper)**
- G1. Routing in handwritten pipelines is driven by grading-side signals (confidence measures [8], multi-pass consistency [19], partial-credit threshold + IRT risk [20]). We found no work that feeds an explicit *transcription-quality* signal into the review decision, even though transcription is the dominant error source.
- G2. We found no work that *deterministically verifies* that the evidence quoted in a grading rationale actually occurs in the student's transcribed answer.
- G3. Deferral is evaluated at response/item level [16][18][20]; criterion-level review reasons are not reported.
- G4. Most handwritten-grading studies are mathematics/physics; handwritten prose short answers are thin in what we found.
- G5. No public dataset of handwritten answers with teacher marks and a rubric was found.

**What is *not* a gap:** human-in-the-loop grading of handwritten work with routing and mandatory verification already exists [8][19][20]. GradeWise must not claim novelty for that combination.

## 3. Problem statement

When a vision LLM grades scanned handwritten answers against a criterion-level rubric, a suggestion can be wrong because the handwriting was mis-read, because the rubric was mis-applied, or because the rationale cites text the student never wrote. Existing pipelines mostly expose one grading-side confidence value, which cannot tell these causes apart and — where it is self-reported — is known to be overconfident. **Can a review-routing mechanism built from stage-separated, mostly deterministic signals identify the AI suggestions a teacher would change better than the model's self-reported confidence, at the same review workload?**

## 4. Proposed contributions

| # | Contribution | Type | How it differs from prior work |
|---|---|---|---|
| C1 | **Stage-separated pipeline**: transcription and grading are separate model calls with separate stored outputs, so each error is attributable to a stage | Engineering | [21] uses one call for both; separation enables C2–C4 |
| C2 | **Extraction-aware routing signals**: dual-read transcription agreement, illegible-span markers, and question-association certainty are computed per answer and fed into review routing | Evaluated research component | Addresses G1 |
| C3 | **Deterministic evidence grounding**: every quote in a criterion rationale is fuzzy-matched against the transcription; unverifiable quotes are flagged and never shown as evidence | Evaluated research component | Addresses G2; motivated by [21][23] |
| C4 | **Criterion-level review reasons** combining C2, C3, grading self-consistency and structural checks into labelled review categories (not a "confidence %") | Evaluated research component | Addresses G3; self-consistency itself is prior art [18][19] |
| C5 | **Teacher-decision log as evaluation data**: every approve / edit / reject is recorded against the AI suggestion, giving AI-vs-teacher agreement and override analysis from normal use | Engineering | Similar in spirit to [16]; here it is an audit and measurement tool, not online learning |

C1 and C5 are engineering integration. C2–C4 are the research contribution **only to the extent the evaluation below supports them**. If the composite signals do not beat self-reported confidence — which [17] makes a real possibility — that negative result is reported as such.

## 5. Evaluation plan

**Data** (G5 means we must build it)
- *Set A — real scans*: handwritten answer sheets for one or two assessments, marked by a teacher with the same rubric. Target ≥ 30 papers. Needs to be supplied by the developer/teacher.
- *Set B — controlled synthetic*: typed reference answers rendered in handwriting fonts with scan degradation, so the ground-truth text is known. Clearly labelled synthetic; used for transcription error rate and for the "perfect transcript" ablation. Not a substitute for Set A: fonts are easier than real handwriting.
- *Set C — text benchmark (optional)*: a public ASAG set with human marks, to measure the grading stage in isolation.

**Metrics**

| Question | Metric |
|---|---|
| RQ1 How close are AI suggestions to teacher marks? | MAE, exact agreement, agreement within ±1 mark, quadratic weighted kappa, criterion-level agreement |
| RQ2 Do the routing signals find the suggestions teachers change? | Risk–coverage curve and AURC [15]; AUROC for "teacher changed the mark"; error rate among non-flagged suggestions; share routed to review. **Baseline: model self-reported confidence** [17] |
| RQ3 How much error comes from transcription? | Character/word error rate on Set B; MAE when grading the extracted transcript vs the ground-truth text |
| RQ4 Is quoted evidence real? | Share of evidence quotes that fail deterministic verification; override rate with vs without a failed quote |
| Workload | Processing time per paper; teacher time per paper where observed |

**Reporting rules:** state sample size, rubric and procedure; report measured values only; treat teacher–AI disagreement as data rather than as proof either side is right; no claim that the AI is more accurate or fairer than teachers.

## 6. Known / inferred / uncertain

- **Known:** transcription is the main error source [21][22]; HITL handwritten grading with routing exists [8][19][20]; verbalised confidence is overconfident [14].
- **Inferred:** G1–G4 above, from abstracts.
- **Uncertain:** whether the full texts of [8][19][20] already use transcription-quality signals; whether self-consistency adds value over self-reported confidence ([17] vs [18]); whether quote verification improves routing. Fairness across handwriting styles and student groups is unaddressed here — no verified source was found and the project has no data to test it.
