# GradeWise AI: final project report, proposed outline

Status: draft for review (6 December 2026). Nothing has been written in LaTeX yet.

- **Target length:** 50–60 pages, A4.
  - The front matter is numbered i, ii, …; the main text and bibliography 1, 2, ….
  - About 55 numbered pages are planned.
- **Source of every fact:** the repository. The "Source" lines name the file each section is written from.
- **Missing information:** anything that cannot be found in the repository is listed at the end as a question. It is not filled in by guesswork.

## Front matter (about 9 pages, roman numerals)

| Page | Content | Needs from you |
|---|---|---|
| Title page | Title, degree, names, roll numbers, guide, department, institute, university, year, logo | All details (see the questions) |
| Certificate | Guide and head-of-department signature block | Whether required; names |
| Declaration | Students' declaration of original work | Whether required |
| Acknowledgement | Thanks | Whether required; whom to thank |
| Abstract | 1 page: problem, method, measured results, limits | — |
| Contents, List of Figures, List of Tables | Generated automatically | — |
| List of Abbreviations | HTR, CER, WER, ECE, AUROC, JWT, HITL, MCQ, WiSE-FT, … | — |

## Chapter 1: Introduction (about 5 pages)

**1.1 Problem Formulation**
- Teachers mark large batches of handwritten scripts by hand, which is slow and inconsistent.
- AI graders exist, but four problems are documented in the surveyed papers:
  - reading errors and judging errors are mixed;
  - confidence is not trustworthy;
  - scans leave the institution;
  - the teacher's approval is optional.
- A formal statement:
  - **Inputs:** question paper, answer key and rubric, and scanned answer sheets.
  - **Outputs:** per-question suggested marks with evidence, review reasons, and teacher-approved final marks.
- **Research questions:**
  - Can fine-tuning a pretrained recogniser on in-the-wild handwriting improve reading without losing robustness on unseen writers?
  - How trustworthy is the reading stage's confidence?

**1.2 Scope of the Work**
- **In scope:**
  - English handwritten short answers and multiple-choice answers;
  - one student per PDF or image set;
  - a teacher-defined rubric;
  - local operation (localhost, MongoDB Atlas, Gemini API).
- **Out of scope:**
  - mathematics and diagrams;
  - reading Indic handwriting (such papers go to the teacher);
  - several students in one scan;
  - online hosting;
  - student portals.

**1.3 Objectives:** six numbered objectives (O1–O6), each matched later to a result or a limitation.

**1.4 Significant Contribution**
- **Research contributions, measured:**
  1. WiSE-FT applied to a handwriting recogniser.
  2. Splitting page error into line finding and reading.
  3. The confident-but-wrong rate, and calibration on writers from a different source.
- **Engineering contribution (an integration, not a research claim):** a reading/grading system with separate stages, verified evidence quotes, review routing and a mandatory teacher decision.

**1.5 Organization of the Thesis:** one line per chapter.

Source: `docs/PROJECT_DIFFERENTIATION.md`, `docs/GradeWise_Literature_Survey.pdf` §10, `CLAUDE.md` scope.

## Chapter 2: Literature Survey (about 12 pages)

**2.1 Introduction**
- The two research areas: handwriting recognition, and grading with large language models.
- Paper selection criteria.
- The review template used for every paper: aim, method, data, results, limitations stated by the authors, flaws we identified, relevance.

**2.2–2.7: the six core papers**, one numbered section each, in the template above. Each has a results table taken from the team survey.

| § | Paper |
|---|---|
| 2.2 | TrOCR (Li et al., AAAI 2023) |
| 2.3 | WiSE-FT (Wortsman et al., CVPR 2022) |
| 2.4 | AI grading of a handwritten thermodynamics exam (Kortemeyer et al., PRPER 2024) |
| 2.5 | GPT-4 grading of handwritten university mathematics (Liu et al., arXiv 2024) |
| 2.6 | GPT-4o grading of handwritten probability exams (Caraeni et al., LAK 2025) |
| 2.7 | Pensieve Grader (Yang et al., arXiv 2025) |

**2.8 Further related work.** Short numbered subsections from the 24-paper notes, which were read at abstract level and are cited as such:
- foundations of automated short-answer grading: Mohler 2011, Burrows 2015, SemEval-2013;
- grading text answers with large language models: Henkel 2024, Chamieh 2024, Sonkar 2024;
- confidence and selective prediction: Xiong 2024, Geifman 2017, Funayama 2022, CHiL(L)Grader 2026, Ferrer 2026, Korthals 2026;
- human-in-the-loop handwritten grading: Vanhoyweghen 2026, Kortemeyer 2025, Levine 2026, Tan 2024;
- faithfulness of explanations: Talsania 2026.

**2.9 Recognition models and datasets considered**
- Comparison tables:
  - **models:** TrOCR, PyLaia, HTR-VT, DTrOCR, VAN/DAN, Qwen-VL and other vision-language models, commercial OCR;
  - **datasets:** IAM, IIIT-HW-English, GNHK, CVL, ClozeForm and others.
- The rationale for the choice.

**2.10 Comparative analysis**
- The six-paper comparison table.
- The "safeguards a teacher needs" table: reading measured, confidence, calibration, mandatory teacher decision, evidence checked, data kept local.

**2.11 Research gaps** G1–G8, each with its supporting citations.

**2.12 Summary.**

Source: `docs/GradeWise_Literature_Survey.pdf`, `docs/research/literature-notes.md`, `docs/research/reports/Handwriting recognition model selection.md` and its notes folder.

## Chapter 3: Proposed Solution and System Architecture (about 9 pages)

- **3.1 Design principles:** teacher authority, separate stages, evidence-backed suggestions, visible uncertainty, privacy.
- **3.2 Proposed solution:** a table mapping each gap (G1–G8) to a design decision.
- **3.3 System architecture:**
  - Parts: browser, Express API, MongoDB, private file storage, background worker, Python handwriting service, Gemini (text only).
  - *Figure: architecture diagram.*
- **3.4 Processing pipeline:**
  - Stages: upload, then reading, answer location, grading, review routing and teacher decision.
  - *Figure: flowchart.*
- **3.5 Handwriting recognition design:**
  - line finding;
  - the small-then-base cascade;
  - calibrated line confidence;
  - ink coverage;
  - `[illegible]` for very-low-confidence lines.
  - *Figure: cascade.*
- **3.6 Answer location design:**
  - written markers;
  - copied question text;
  - headings;
  - out-of-order numbers;
  - numbered multiple-choice runs.
- **3.7 Grading and verification design:**
  - criterion-level rubric;
  - structured output;
  - marks clamped to range;
  - quotes verified;
  - two grading runs.
- **3.8 Review routing design:** the three levels, with a table of reason codes by stage.
- **3.9 Data design:**
  - the MongoDB collections and how they relate;
  - *Figure: entity diagram.*
- **3.10 Security design:**
  - JWT session cookie;
  - CSRF header;
  - ownership scoping;
  - private files;
  - secrets.
  - *Figure: sign-in and request sequence.*
- **3.11 Teacher workflow:**
  - create an assessment from papers, upload, review, approve/edit/reject, export;
  - *Figure: use-case or activity diagram.*

Source: `docs/architecture.md`, `docs/api.md`, `server/src/**`.

## Chapter 4: Implementation (about 14 pages)

**4.1 Development Environment**
- **Hardware:**
  - laptop: Ryzen 7 5700U, 15 GB RAM, no GPU;
  - Colab T4, for training only.
- **Software:** a versions table: Node, TypeScript, React/Vite, Express 5, Mongoose 9, MongoDB Atlas (M0, 8.0), Python 3.12, PyTorch, Transformers, FastAPI.
- **Tools:** Vitest, pytest, Docker.
- **Dependencies:** a table giving the purpose of each significant one.

**4.2 System Components and Modules**

| § | Module | Content |
|---|---|---|
| 4.2.1 | Repository structure | monorepo with `shared/`, `server/`, `client/`, `htr/` |
| 4.2.2 | Shared contracts | zod schemas used by both the API and the client |
| 4.2.3 | REST API | endpoint table |
| 4.2.4 | **Authentication with JWT, from the real code** | see below |
| 4.2.5 | **Persistence with MongoDB, from the real code** | see below |
| 4.2.6 | Upload validation and private file storage | — |
| 4.2.7 | Background worker | progress, retries, idempotency |
| 4.2.8 | Handwriting service | Python FastAPI |
| 4.2.9 | AI provider layer and Gemini | rate limiter, model fallback chain, structured output, model version pinned |
| 4.2.10 | Assessment import | from question paper and answer key |
| 4.2.11 | Frontend | pages, review workspace; screenshots of the running app |
| 4.2.12 | Teacher decisions | audit log, results, CSV export |

- **4.2.4, authentication with JWT:**
  - `jwt.sign({sub})` with a 7-day expiry;
  - the `gw_session` cookie: HttpOnly, SameSite=Lax, Secure in production;
  - `requireAuth`;
  - the `X-Requested-With` CSRF guard;
  - bcrypt cost 12, with the dummy-hash timing defence;
  - rate limits;
  - secret validation in `config.ts`.
- **4.2.5, persistence with MongoDB:**
  - the 10 collections and their key indexes;
  - owner scoping;
  - the job queue stored in MongoDB: atomic claim, lease, one live job per paper;
  - the TTL heartbeat;
  - Atlas set-up, `check:env` and `db:copy`;
  - what lives in the database and what lives in file storage.

**4.3 Algorithm.** Each is an algorithm box or flowchart, with equations:
1. Line segmentation (two-pass ink assignment).
2. Cascade recognition and confidence calibration.
3. WiSE-FT weight interpolation.
4. Answer location (`associate`).
5. Grading with evidence-quote verification (`matchQuote`).
6. Review routing rules.
7. Job claiming and lease renewal.

**4.4 Datasets.** This section keeps training data apart from test and demonstration documents:
- **4.4.1 Training and evaluation data:**
  - GNHK: 5,401 training, 474 validation and 1,906 test lines, CC BY 4.0;
  - CVL: an external test of 566 lines from 283 unseen writers; never trained on;
  - IAM: not used directly (the pretrained TrOCR was already fine-tuned on it);
  - an English word list, used only for the spelling metric.
- **4.4.2 The project's own handwriting (GradeWise-HW):**
  - 3 consenting writers, 146 pages, 5,497 candidate lines;
  - **0 lines verified**, so none is used for training or results.
- **4.4.3 Datasets examined and rejected:** user-supplied pangram word crops, IIIT-HW (no licence), IMGUR5K and others, each with its reason.
- **4.4.4 Documents used only for application testing and the demonstration**, never for training:
  - 10 answer sheets from Mendeley Data sf3kvjwknt (CC BY 4.0);
  - two real 20-question development papers (W001, W003);
  - a typed test paper and answer key;
  - 25 constructed Hindi, Marathi and Gujarati answers.
- **4.4.5 Splits and leakage controls.**

Source: `server/src/**`, `htr/gradewise_htr/**`, `docs/research/dataset-audit.md`, `docs/LOCAL_SETUP.md`.

## Chapter 5: Experimental Results (about 11 pages)

- **5.1 Evaluation protocol and metrics:**
  - equations for CER, WER, ECE, AUROC and MAE;
  - strict vs content normalisation;
  - writer/page bootstrap;
  - choices made on validation only.
- **5.2 Fine-tuning experiments:**
  - E1, E1-GPU, E3 and E4 on GNHK test;
  - *Table and bar chart.*
- **5.3 Unseen writers and WiSE-FT:**
  - the CVL regression;
  - the α curve (*figure*);
  - test results with confidence intervals.
- **5.4 Cascade threshold selection:** a table of thresholds 0.6–0.9.
- **5.5 Line finding and full pages:**
  - S vs S2;
  - 16.8% vs 9.6% CER, so about 43% of page error comes from line finding (*figure*).
- **5.6 Confidence and calibration:**
  - ECE and AUROC;
  - the confident-but-wrong rate (2.2% GNHK, 0.8% CVL);
  - calibration is over-confident on CVL (ECE 0.213).
- **5.7 Negative results:**
  - int8 quantisation (+10.7 points);
  - beam search;
  - 16 epochs;
  - crop cleaning (E7) helped on cut-out lines but hurt full pages.
- **5.8 Processing speed:**
  - CPU profile;
  - laptop vs T4;
  - grading calls sent together (30.5 s to 14.4 s).
- **5.9 Grading experiments:**
  - one vs six questions per call;
  - typed Indic answers (25/25).
- **5.10 Answer location on real papers:**
  - W001/W003: 10→20 and 5→20 of 20;
  - the Mendeley papers' fixes;
  - stated as **not held out**.
- **5.11 End-to-end demonstration** on 10 public papers:
  - AI suggestions vs the dataset teacher's marks: 124 vs 264 of 500; short answers MAE 0.76, 40% exact, 84% within 1 mark;
  - the review-level distribution;
  - why this is not evidence that routing is selective.
- **5.12 Software testing:** 102 server, 56 client and 29 HTR tests, and what they cover.
- **5.13 Discussion:** the objectives met, partly met and not met.

Source: `docs/research/htr-experiments.md`, `docs/HTR_AND_EXTRACTION_IMPROVEMENTS.md`, `docs/TESTING_AND_BENCHMARKS.md`, `docs/PERFORMANCE_OPTIMIZATION.md`, `docs/MULTILINGUAL_SUPPORT.md`, `demo/out/comparison.md`.

## Chapter 6: Conclusion and Future Work (about 4 pages)

- **6.1 Conclusions:** one point per objective, with the measured value.
- **6.2 Limitations:**
  - no CER on our own students;
  - one WiSE-FT seed;
  - line finding;
  - rules tuned on development papers;
  - calibration does not transfer;
  - CPU speed of about 2.5 minutes per paper;
  - one exam and one teacher in the demonstration;
  - not hosted;
  - no Indic or mathematics reading.
- **6.3 Future work:**
  - verify contributor lines, then E2 fine-tuning and re-calibration;
  - WiSE-FT seed repeats;
  - better line finding;
  - calibrate the thresholds against teacher decisions;
  - an agreement study;
  - a GPU host;
  - an Indic recogniser.

## Bibliography (about 3 pages)

- IEEE style, generated by BibTeX.
- Only papers and datasets already verified in the repository's notes, about 40 entries.
- Abstract-level sources are labelled as such in the text.

## Figures and tables planned

- **Figures (about 16):**
  - Drawn in LaTeX, so they stay sharp:
    - architecture;
    - pipeline flowchart;
    - cascade;
    - entity diagram;
    - authentication sequence;
    - teacher workflow;
    - the answer-location and routing flowcharts.
  - Charts drawn in LaTeX from the measured numbers:
    - model CER;
    - WiSE-FT α curve;
    - error split;
    - speed;
    - review levels.
  - Screenshots of the running app using the public-dataset papers: dashboard, assessment draft, review screen, results.
- **Tables (about 30):**
  - survey results;
  - gaps;
  - dependencies;
  - API;
  - collections;
  - datasets;
  - every result table.

## LaTeX layout

```
docs/report/latex/
  main.tex              preamble, front matter, \include of each chapter
  chapters/ch1-introduction.tex … ch6-conclusion.tex, abstract.tex, abbreviations.tex
  figures/              screenshots (PNG) and any image figures
  references.bib
```

- Compiles with pdfLaTeX, Overleaf's default.
- Uses only standard packages: geometry, setspace, titlesec, booktabs, longtable, tikz, pgfplots, algorithm2e, hyperref, cleveref, biblatex or natbib.

## Questions for you (missing information)

1. **Title page:**
   - full names and roll numbers of all team members;
   - guide (and co-guide), with designation;
   - head of department;
   - department, college and university name;
   - degree and branch;
   - academic year;
   - a college logo file, if one is wanted.
2. **Required front pages:** certificate, declaration, acknowledgement (and whom to thank).
3. **College format rules, if any:**
   - font size and line spacing;
   - margins (binding);
   - citation style. IEEE is assumed.
4. **Literature survey:** include the 24 further papers briefly (§2.8), or only the six core papers?
5. **Appendices**, which the spec does not list: an API endpoint list and the local set-up guide? Both are optional.
6. **Compiling:** no LaTeX compiler is installed on this laptop, so producing the PDF here needs one downloaded (see the chat).
