# GradeWise AI - Literature Notes (time-boxed, verified)

Compiled 2026-11-16. Every entry below was opened at the URL listed in the Bibliography. "(abstract only)" means only the abstract/metadata page was read, so results are quoted at abstract level. Numbers are copied from what was read; nothing is inferred into the results columns. "Inferred" always marks our own reading.

Papers that could NOT be verified were dropped (see end of Verification log): Sung et al. 2019, Li et al. 2023 (EMNLP distillation), Schneider et al. 2023, Grevisse 2024, Xie et al. 2024.

## Comparison table

| # | Citation | Problem | Data | Method | Evaluation & reported result | Limitations (author-stated) | Relevance to GradeWise |
|---|---|---|---|---|---|---|---|
| 1 | Mohler, Bunescu, Mihalcea, 2011, ACL-HLT (pp. 752-762) | Short-answer grading | Texas/"Mohler" CS data (size: not verified on opened page) | Semantic similarity + dependency-graph alignment, learned scoring | Abstract not shown on page: not verified | not verified | Foundational ASAG baseline and dataset |
| 2 | Burrows, Gurevych, Stein, 2015, IJAIED 25(1):60-117 | Survey of ASAG | 35 ASAG systems reviewed (per search-result summary of abstract; metadata page opened had no abstract) | Historical analysis in 5 "eras" (concept mapping, information extraction, corpus-based, ML, evaluation) | Survey; no results | not verified | Background / definition of ASAG |
| 3 | Dzikovska et al., 2013, SemEval-2013 Task 7 (*SEM, pp. 263-274) | Student response classification (5/3/2-way) | Beetle and SciEntsBank (sizes: see Datasets) | Shared task, 8 teams / 16 runs on 5-way (per search summary) | Task description paper; abstract not shown on page | not verified | Standard benchmark with human labels |
| 4 | Funayama et al., 2022, AIED (arXiv 2206.08288) | Guarantee scoring quality at lower human cost | Several SAS datasets (abstract does not list) | Confidence estimation; high-confidence predictions kept, low-confidence sent to human graders | "Achieve the target scoring quality" (qualitative, no numbers) (abstract only) | None stated on page | Closest early text-only deferral framework |
| 5 | Singh, Karayev, Gutowski, Abbeel, 2017, L@S, pp. 81-88 | Scalable, fair grading of handwritten work | Not verified | Gradescope: rubric-based grading UI | Abstract not shown on page | not verified | Rubric-item grading UX precedent; no AI in this paper (inferred from title only) |
| 6 | Kortemeyer, 2023, PRPER 19, 020163 | Can GPT-4 grade written physics solutions | Intro physics solutions | GPT-4 grading step in AI-assisted workflow | No numbers in abstract. Useful for formative feedback; for summative use only initial sorting/flagging, humans decide (abstract only) | Exploratory study | Motivates human-in-the-loop |
| 7 | Kortemeyer, Nohl, Onishchuk, 2024, arXiv 2406.17859 | Grade handwritten thermodynamics exam | 252 students, 4 multipart problems (abstract) | 4 workflows: scan, transcribe (MathPix/GPT-4V), grade (GPT-4) | No numbers. Handwriting conversion was the main challenge; whole-problem fine-grained rubric grading often failed; part-wise more reliable; diagrams worse; failing exams still need humans (abstract only) | As listed in result column | Direct evidence that transcription and rubric granularity drive errors |
| 8 | Liu et al., 2024, arXiv 2408.11728 | Grade handwritten university math exam | Mock exam, semi-open answers | GPT-4 initial grade + human verification; proposes confidence measures to route low-confidence cases | "Surprisingly reliable and cost-effective initial grading" subject to human verification; no numbers in abstract (abstract only) | Future work: refine rules, better handwriting extraction | Handwriting + confidence routing already proposed |
| 9 | Caraeni, Scarlatos, Lan, 2025, LAK (arXiv 2411.05231) | GPT-4o grading handwritten probability exam | Real exam answers (18 consenting students per search summary; not on abstract page) | Prompting variants, with/without rubric | Rubric improved alignment; overall accuracy "still too low for real-world settings" (abstract only) | Accuracy too low | Rubrics help; vision-LLM alone insufficient |
| 10 | Baral et al., 2025, NAACL (arXiv 2501.14877) | Benchmark VLMs on handwritten K-12 math images | 2,030 images, 11,661 teacher QA pairs, 44,362 synthetic QA | VLM QA evaluation | VLMs "much room for improvement"; synthetic QA gave similar model rankings (abstract only) | English only; synthetic QAs imperfect (abstract-level) | Handwritten-image dataset (not a grading-with-marks dataset) |
| 11 | Henkel, Boxer, Hills, Roberts, 2024, arXiv 2405.02985 (listed as L@S 2024 in a search result, not verified on opened page) | GPT grading of K-12 short answers | Carousel quiz data, science and history, ages 5-16 | GPT-4 few-shot | Kappa 0.70 vs human-level 0.75 (abstract only) | Suited to low-stakes formative use | Text ASAG with LLMs is near human level on easy data |
| 12 | Chamieh, Zesch, Giebermann, 2024, BEA (pp. 309-315) | Zero/few-shot LLM short-answer scoring | 3 datasets | Zero/few-shot LLMs vs fine-tuned vs supervised bound | LLMs "perform poorly"; conclude "no basis for applying LLMs" currently (abstract summary) | Struggle with complex reasoning and domain knowledge | Counter-evidence: do not trust unaided LLM grading; supports routing |
| 13 | Sonkar et al., 2024, arXiv 2404.14316 | Long-answer grading with rubrics | RiceChem (college chemistry; size not stated on page) | Rubric-item entailment (NLI) | MNLI transfer helps; rubric formulation beats score-based; LLMs worse; harder than ASAG (abstract only) | none stated | Criterion-level grading precedent |
| 14 | Xiong et al., 2024, ICLR (arXiv 2306.13063) | Black-box LLM confidence elicitation | 5 dataset types, 5 LLMs | Verbalized, consistency, hybrid | Verbalized confidence overconfident; consistency/aggregation mitigate; hybrid best; no method consistently wins (abstract only) | All methods struggle on professional-knowledge tasks | Justifies not trusting self-reported confidence alone |
| 15 | Geifman, El-Yaniv, 2017, arXiv 1705.08500 (venue not stated on page) | Selective classification with risk control | CIFAR, ImageNet | Reject option to meet user risk | ImageNet: 2% top-5 error at ~60% coverage, 99.9% probability (abstract only) | none stated | Risk-coverage framework for our evaluation |
| 16 | Raikote et al., 2026, arXiv 2603.11957 (CHiL(L)Grader) | Calibrated HITL short-answer grading | 3 SAG datasets | Temperature scaling + selective prediction + continual learning from teacher corrections | Automates 35-65% at QWK >= 0.80; QWK gap accepted vs rejected 0.347 (abstract only) | LLMs overconfident; 35-65% range means rest still human | Closest text-only competitor to our routing; no handwriting |
| 17 | Ferrer et al., 2026, arXiv 2603.29559 | Which confidence signal is calibrated for LLM grading | RiceChem, SciEntsBank, Beetle; 7 LLMs | Self-reported vs self-consistency vs token prob | Self-reported best: avg ECE 0.166 vs 0.229 self-consistency (5x cost); scores top-skewed "confidence floor" (abstract only) | Gains vary by dataset/method | Contradicts assumption that self-consistency is the better signal |
| 18 | Korthals et al., 2026, MDPI MAKE 8(3):74 | Reliable LLM grading via consistency + selective review | 46 students' answers, 5 assignments, 3 LLMs, 20 gradings each | SURE: repeated scoring, uncertainty flag, selective human regrade | Low certainty reliably signals errors; 40-90% less manual time; single-prompt grading under-scored (abstract only; human regrading simulated per search summary) | not read | Supports self-consistency as routing signal (typed text) |
| 19 | Vanhoyweghen et al., 2026, arXiv 2603.13083 | HITL grading of handwritten math tests | 2 undergrad courses, 6 in-class tests | Scan, anonymise, rubric keys, multi-pass LLM scoring, consistency checks, mandatory human verification | ~23% grading-time reduction; agreement comparable to manual (abstract only) | "Occasional model errors occur" (contained by human check) | Handwritten + multi-pass + human verification already deployed |
| 20 | Kortemeyer, Caspar, Horica, 2025, arXiv 2510.05162 | GPT-5 on handwritten calculus exam | Large first-year exam, TA rubric | HITL filter: partial-credit threshold + IRT 2PL risk measure | Unfiltered agreement moderate; strict filter reaches human-level accuracy but ~70% items still human-graded (abstract only) | Small rubric checkpoints; answer regions mismatch where students wrote | Handwritten + calibrated routing already exists |
| 21 | Levine et al., 2026, arXiv 2605.19043 (AIED 2026 per abstract) | Vision-LLM grading handwritten math | 2 university STEM courses | Single LLM call transcribes and grades; rubric-item comparison | High overall accuracy; in best model 87% of errors came from transcription failures not rubric misapplication (abstract only) | Image quality, hallucinated content, mishandled equivalent expressions | Strongest evidence that transcription errors dominate |
| 22 | Tan, Zhang, Mu, 2024, ICCE (Computers in Education) | Effect of handwriting-recognition errors on LLM grading | Chinese elementary paper tests; ERNIE 4.0 | Compare raw OCR vs corrected text grading | "Substantial accuracy difference" raw vs corrected; LLM sometimes gives points for effort (abstract + intro read) | LLMs not yet precise with HTR errors | Direct evidence of OCR error propagation |
| 23 | Talsania, Shah, Dhage, 2026, ACL SRW (per URL aclanthology 2026.acl-srw.55; venue not otherwise verified) | Are cited evidence spans faithful to scores | 400 grading traces, 10 human tutors, 100 essays | Knowledge-graph counterfactual removal | Removing rubric info changes reconstructed scores much; removing evidence spans has minimal effect (abstract read) | Human tutors, not LLMs | Warns evidence quotes may be post-hoc; motivates verification |
| 24 | Wu et al., 2023, AIED (arXiv 2301.08771) MeNSP | Zero-shot scoring science responses | 3 argumentation tasks | Next-sentence-prediction prompt | Kappa 0.30-0.57, F1 0.54-0.81; few-shot helped one task only (abstract only) | none stated | Zero-shot scoring is modest; marginal relevance |

## Per-topic synthesis

**1. ASAG foundations.**
- Classic work used similarity and alignment features with supervised learning [1][2]; shared tasks standardised label sets and corpora [3].
- Reported human agreement on these corpora is modest, so "ground truth" itself is noisy (inferred from [1][3] use; not measured by us).
- Rubric-item formulations (entailment per criterion) beat whole-score prediction on long answers [13], which supports our criterion-level design.

**2. LLM grading of text answers.**
- Near-human agreement is reported on easy K-12 data [11] (kappa 0.70 vs 0.75), but zero/few-shot LLMs perform poorly on harder datasets [12], and zero-shot prompting alone is modest [24].
- Rubrics help [9]; granularity matters: whole-problem fine-grained rubrics fail more than part-wise grading [7].
- Gap (inferred): few of these papers test evidence-quote validity; they report agreement only.

**3. Handwritten responses.**
- Transcription is repeatedly the bottleneck [7][21]; in one study 87% of errors were transcription failures [21]; raw vs corrected OCR gives a substantial accuracy gap [22].
- Models hallucinate content not on the page and misjudge equivalent expressions [21]; answer-region mismatch occurs [20].
- Practical deployments recommend a human verifier [6][7][8][19][20]; vision-LLM alone is not accurate enough [9]; VLMs on handwritten images still struggle [10].
- Most work is mathematics/physics; handwritten prose short-answer grading is thin in what we found (inferred; search was limited).

**4. Confidence, uncertainty, selective prediction.**
- Verbalized LLM confidence is overconfident; consistency and hybrids help [14]; in grading, self-reported confidence was best calibrated in one study but top-skewed [17] while 20-sample self-consistency flagged errors in another [18]. These two findings conflict, so we should compare signals ourselves.
- Selective prediction with risk-coverage framing is the standard evaluation [15]; grading papers report coverage vs quality as "share automated at QWK >= 0.80" [16] or "share still human-graded" [20].

**5. Human-in-the-loop systems.**
- Confidence-based deferral to humans has been demonstrated for text [4][16][18] and handwritten math [8][19][20].
- Time saved is modest (about 23%) with mandatory verification [19]; automation share ranges widely (35-65% [16], about 30% [20]).
- Gradescope established rubric-item grading UX for handwritten work [5] (no AI evaluated in the paper, inferred from title).

**6. Fairness, consistency, faithfulness.**
- Single-prompt LLM grading under-scored; voting reduced but did not remove bias [18]; LLMs may award effort points to wrong answers [22].
- Evidence spans may be post-hoc rather than causal in human grading [23]; LLM-specific quote hallucination measured in grading was not found in our search.
- Fairness across student groups: no verified paper obtained in this time box (open item).

**7. Datasets.** See Datasets section; no public handwritten-answer dataset with marks and rubric was found.

## Evidence on the candidate gap

Candidate: pipelines treat transcription and grading uncertainty separately or rely on self-reported confidence; few combine (a) transcription-quality signals, (b) deterministic verification that evidence quotes occur in the transcript, and (c) self-consistency into a criterion-level review-routing decision, evaluated with risk-coverage against teacher marks.

**Supports the gap (all from abstracts unless stated):**
- Transcription dominates errors [21][7][22], yet the routing mechanisms described use grading-side signals: confidence measures [8], consistency checks plus mandatory verification [19], partial-credit threshold plus IRT risk [20]. None of the abstracts mentions a transcription-quality signal feeding routing (inferred; absence in an abstract is not proof of absence in the paper).
- [21] uses a single call to transcribe and grade, so transcription and grading uncertainty are entangled.
- Evidence-quote validity: [21] reports hallucinated content; [23] questions whether evidence spans reflect real scoring. No paper found that deterministically verifies quotes against the transcript.
- Criterion-level routing: [13] is criterion-level but not routing; [16][18][20] route at response/item level (inferred from abstracts).

**Contradicts / already partly done:**
- Handwritten + routing + human verification exists: [8] (proposes confidence measures), [19] (multi-pass scoring, consistency checks, human verification), [20] (calibrated filter). Novelty cannot rest on "HITL handwritten grading".
- Self-consistency routing exists: [18] (typed answers), [19] (multi-pass, handwritten); risk-coverage-style evaluation exists in spirit [16][20].
- Calibration via teacher corrections exists for text: [16].
- Self-consistency may not beat self-reported confidence [17]; our (c) component might add cost without gain, and must be tested.
- No single paper found implementing all of (a)+(b)+(c) at criterion level.

**Still uncertain:**
- Whether [8][19][20] full texts use transcription-quality signals (only abstracts read).
- Whether criterion-level (rather than item-level) routing helps; no evidence read either way.
- Whether deterministic quote verification adds measurable routing value; untested in literature we found.
- Fairness across handwriting styles or student groups: no verified source.
- Search was about 50 web calls and may have missed relevant work (e.g., Pensieve Grader, arXiv 2507.01431, surfaced in a search result but was not opened).

## Datasets

| Name | Content | Size | Marks scale | Availability / licence | URL |
|---|---|---|---|---|---|
| Mohler / Texas CS | CS short answers, human-graded | 81 questions, about 2,273 answers (search-result figure, not verified on opened page) | 0-5 (not verified) | Not verified | https://aclanthology.org/P11-1076/ (paper) |
| SemEval-2013 Task 7: Beetle, SciEntsBank | Student responses to science questions | Beetle 47 questions / 4,380 responses; SciEntsBank 135 / 5,509 (search-result figures from ACL page snippet; PDF unreadable) | 5/3/2-way labels | Not verified | https://aclanthology.org/S13-2045/ |
| ASAP-SAS (Hewlett Foundation, Kaggle) | Short answer essays; used in [4] (per search summary) | Not verified (page text not retrievable) | Not verified | Kaggle competition rules; not verified | https://www.kaggle.com/c/asap-sas/data |
| RiceChem | College chemistry long answers with rubric items | Not stated on abstract page | Rubric-item level | Not verified | https://arxiv.org/abs/2404.14316 |
| DrawEduMath | Handwritten K-12 math images + teacher descriptions/QA (no marks) | 2,030 images, 11,661 QA pairs | none | "Released" per abstract; licence not verified | https://arxiv.org/abs/2501.14877 |
| Carousel K-12 data [11] | Short answers, science/history | Not stated | Human labels | Availability not verified | https://arxiv.org/abs/2405.02985 |

Handwritten answers with teacher marks: none found as a public dataset. Plan assumption (ours): build a small own set of scanned papers with teacher marks and rubric.

## Bibliography

1. M. Mohler, R. Bunescu, R. Mihalcea. Learning to Grade Short Answer Questions using Semantic Similarity Measures and Dependency Graph Alignments. ACL-HLT 2011, pp. 752-762. https://aclanthology.org/P11-1076/
2. S. Burrows, I. Gurevych, B. Stein. The Eras and Trends of Automatic Short Answer Grading. IJAIED 25(1):60-117, 2015. DOI 10.1007/s40593-014-0026-8. https://api.crossref.org/works/10.1007/s40593-014-0026-8
3. M. Dzikovska et al. SemEval-2013 Task 7: The Joint Student Response Analysis and 8th Recognizing Textual Entailment Challenge. *SEM/SemEval 2013, pp. 263-274. https://aclanthology.org/S13-2045/
4. H. Funayama, T. Sato, Y. Matsubayashi, T. Mizumoto, J. Suzuki, K. Inui. Balancing Cost and Quality: An Exploration of Human-in-the-loop Frameworks for Automated Short Answer Scoring. AIED 2022 (arXiv, 16 Jun 2022). https://arxiv.org/abs/2206.08288
5. A. Singh, S. Karayev, K. Gutowski, P. Abbeel. Gradescope: A Fast, Flexible, and Fair System for Scalable Assessment of Handwritten Work. L@S 2017, pp. 81-88. DOI 10.1145/3051457.3051466. https://api.crossref.org/works/10.1145/3051457.3051466
6. G. Kortemeyer. Can an AI-tool grade assignments in an introductory physics course? Phys. Rev. Phys. Educ. Res. 19, 020163 (2023). https://arxiv.org/abs/2304.11221
7. G. Kortemeyer, J. Nohl, D. Onishchuk. Grading Assistance for a Handwritten Thermodynamics Exam using Artificial Intelligence: An Exploratory Study. arXiv, 25 Jun 2024. https://arxiv.org/abs/2406.17859
8. T. Liu, J. Chatain, L. Kobel-Keller, G. Kortemeyer, T. Willwacher, M. Sachan. AI-assisted Automated Short Answer Grading of Handwritten University Level Mathematics Exams. arXiv, 21 Aug 2024. https://arxiv.org/abs/2408.11728
9. A. Caraeni, A. Scarlatos, A. Lan. Evaluating GPT-4 at Grading Handwritten Solutions in Math Exams. LAK 2025 (arXiv 7 Nov 2024). https://arxiv.org/abs/2411.05231
10. S. Baral, L. Lucy, R. Knight, A. Ng, L. Soldaini, N. T. Heffernan, K. Lo. DrawEduMath: Evaluating Vision Language Models with Expert-Annotated Students' Hand-Drawn Math Images. NAACL 2025 (arXiv 24 Jan 2025). https://arxiv.org/abs/2501.14877
11. O. Henkel, A. Boxer, L. Hills, B. Roberts. Can Large Language Models Make the Grade? An Empirical Study Evaluating LLMs Ability to Mark Short Answer Questions in K-12 Education. arXiv, 5 May 2024. https://arxiv.org/abs/2405.02985
12. I. Chamieh, T. Zesch, K. Giebermann. LLMs in Short Answer Scoring: Limitations and Promise of Zero-Shot and Few-Shot Approaches. BEA 2024, pp. 309-315. https://aclanthology.org/2024.bea-1.25/
13. S. Sonkar, K. Ni, L. T. Lu, K. Kincaid, J. S. Hutchinson, R. G. Baraniuk. Automated Long Answer Grading with RiceChem Dataset. arXiv, 22 Apr 2024. https://arxiv.org/abs/2404.14316
14. M. Xiong, Z. Hu, X. Lu, Y. Li, J. Fu, J. He, B. Hooi. Can LLMs Express Their Uncertainty? An Empirical Evaluation of Confidence Elicitation in LLMs. ICLR 2024 (arXiv 2306.13063). https://arxiv.org/abs/2306.13063
15. Y. Geifman, R. El-Yaniv. Selective Classification for Deep Neural Networks. arXiv 1705.08500, 2017 (NeurIPS venue not confirmed on page). https://arxiv.org/abs/1705.08500
16. P. Raikote, K. Randl, I. Miliou, A. Lakes, P. Papapetrou. CHiL(L)Grader: Calibrated Human-in-the-Loop Short-Answer Grading. arXiv, 12 Mar 2026. https://arxiv.org/abs/2603.11957
17. R. Ferrer, D. Turgut, Z. Chen, S. Sonkar. When Can We Trust LLM Graders? Calibrating Confidence for Automated Assessment. arXiv, 31 Mar 2026. https://arxiv.org/abs/2603.29559
18. L. Korthals, E. Akrong, G. Geller, H. Rosenbusch, R. Grasman, I. Visser. Towards Reliable LLM Grading Through Self-Consistency and Selective Human Review: Higher Accuracy, Less Work. Mach. Learn. Knowl. Extr. 8(3):74, 2026. https://doi.org/10.3390/MAKE8030074 (read via https://api.crossref.org/works/10.3390/MAKE8030074; MDPI page returned 403)
19. A. Vanhoyweghen et al. Human-in-the-Loop LLM Grading for Handwritten Mathematics Assessments. arXiv, 13 Mar 2026. https://arxiv.org/abs/2603.13083
20. G. Kortemeyer, A. Caspar, D. Horica. Artificial-Intelligence Grading Assistance for Handwritten Components of a Calculus Exam. arXiv, 4 Oct 2025 (v2 13 Nov 2025). https://arxiv.org/abs/2510.05162
21. J. Levine, M. Aenlle, C. Zilles, M. West, M. Silva. Automated Grading of Handwritten Mathematics Using Vision-Capable LLMs. arXiv, 18 May 2026 (AIED 2026). https://arxiv.org/abs/2605.19043
22. Z. Tan, Y. Zhang, S. Mu. Error Tolerance in Automatic Short Answer Grading with Large Language Models: The Case of Handwriting Recognition Errors. Proc. 32nd ICCE, APSCE, 2024. https://library.apsce.net/index.php/ICCE/article/download/4870/4801/6063
23. R. Talsania, D. Shah, S. Dhage. Faithfulness Beyond Plausibility: Auditing Human Explanations in Educational Assessment. ACL 2026 SRW (per URL). https://aclanthology.org/2026.acl-srw.55.pdf
24. X. Wu, X. He, T. Liu, N. Liu, X. Zhai. Matching Exemplar as Next Sentence Prediction (MeNSP): Zero-shot Prompt Learning for Automatic Scoring in Science Education. AIED 2023 (arXiv 2301.08771). https://arxiv.org/abs/2301.08771

## Verification log

1. Opened aclanthology.org/P11-1076/: title, authors, ACL 2011, pp. 752-762 confirmed; no abstract displayed (metadata only).
2. Opened api.crossref.org DOI record: title, authors, IJAIED vol 25 issue 1 pp 60-117, 2015 confirmed; no abstract. Abstract-level description (35 systems, 5 eras) came from a search-result summary, not an opened page.
3. Opened aclanthology.org/S13-2045/: title, authors, venue, pp. 263-274 confirmed; no abstract. PDF unreadable (compressed); dataset counts from search snippet only.
4. Opened arxiv.org/abs/2206.08288: title, authors, 16 Jun 2022, AIED 2022 note (abstract only).
5. Opened Crossref record for 10.1145/3051457.3051466: title, authors, L@S 2017, pp. 81-88; no abstract.
6. Opened arxiv.org/abs/2304.11221: title, author, journal ref PRPER 19, 020163 (abstract only).
7. Opened arxiv.org/abs/2406.17859: authors, date, findings (abstract only). No journal ref on arXiv page (a search result cited PRPER 20, 020144; not verified).
8. Opened arxiv.org/abs/2408.11728: authors, date, no venue (abstract only).
9. Opened arxiv.org/abs/2411.05231: authors, LAK 2025 note (abstract only).
10. Opened arxiv.org/abs/2501.14877: authors, NAACL 2025 note, sizes (abstract only).
11. Opened arxiv.org/abs/2405.02985: authors, kappa 0.70/0.75 (abstract only); venue L@S 2024 appeared only in a search result (not verified).
12. Opened aclanthology.org/2024.bea-1.25/: title, authors, BEA 2024 pp. 309-315 (abstract page, paraphrased).
13. Opened arxiv.org/abs/2404.14316: authors, date, results (abstract only); no venue stated.
14. Opened arxiv.org/abs/2306.13063: authors, ICLR 2024 acceptance (abstract only).
15. Opened arxiv.org/abs/1705.08500: authors, 2017, ImageNet result (abstract only). Seed said NeurIPS; page does not state venue.
16. Opened arxiv.org/abs/2603.11957: authors, 12 Mar 2026 (abstract only).
17. Opened arxiv.org/abs/2603.29559: authors, 31 Mar 2026 (abstract only).
18. Opened Crossref record (MDPI page gave 403): authors, 16 Mar 2026, MAKE 8(3) article 74, abstract summary.
19. Opened arxiv.org/abs/2603.13083: authors, 13 Mar 2026 (abstract only).
20. Opened arxiv.org/abs/2510.05162: authors, dates (abstract only).
21. Opened arxiv.org/abs/2605.19043: authors, 18 May 2026, AIED 2026 note (abstract only).
22. Downloaded PDF and read first two pages: title, authors, ICCE 2024, abstract, intro (partial text).
23. Downloaded PDF and read first page: title, authors, abstract (partial text); venue ACL SRW inferred from URL only.
24. Opened arxiv.org/abs/2301.08771: authors, AIED 2023 ref, kappa/F1 (abstract only).

Dropped (not verified, no page opened that confirmed them): Sung et al. 2019 (AIED), Li et al. 2023 (EMNLP), Schneider et al. 2023, Grevisse 2024 (BMC Med Educ), Xie et al. 2024. Seed corrections: "Henkel et al. 2024 L@S" resolved to arXiv 2405.02985 with different author list than seed (Henkel, Boxer, Hills, Roberts); a related Henkel et al. reading-comprehension paper (arXiv 2310.18373) appeared in search results but was not opened. Liu et al. 2024 is arXiv-only, not a journal paper, and the abstract has no numbers (a secondary site's "62%" was not verified, so it is not used). Geifman and El-Yaniv's NeurIPS venue was not confirmed. Kortemeyer 2024 is an arXiv preprint on the page opened. Caraeni et al. is at LAK 2025 (seed said 2024/2025). Baral et al. 2025 is NAACL 2025. Gradescope's authors are Singh, Karayev, Gutowski, Abbeel (seed gave only Singh et al.). Mohler/Dzikovska/Burrows abstracts were not displayed by the pages opened.
