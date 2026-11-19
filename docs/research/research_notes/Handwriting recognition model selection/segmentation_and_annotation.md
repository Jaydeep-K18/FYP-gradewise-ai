# Page-to-line segmentation, preprocessing and annotation pipeline for handwritten student answer sheets

Research date: 2026-11-18. Method note: only claims from pages actually opened (WebFetch) are stated as findings. Items seen only in search snippets are marked "snippet only / not verified". Several PDF sources were extracted locally with pdftotext and grepped. WebFetch summaries are produced by a small model, so numbers quoted below were checked against extracted PDF text where noted. About 48 web calls were used (over the 25-35 target) because many fetches failed (404, binary PDFs, blocked pages).

---

## 1. Text-line segmentation: pretrained tools and methods

### Takeaway
No tool's handwriting line-segmentation quality on A4 exam sheets could be verified from primary sources. The best-documented options are Kraken's baseline segmenter (Apache-2.0, fine-tunable on PAGE XML/ALTO, but the default model's training data is not stated in any page I opened) and its new successor Orli (Apache-2.0, weights public, trained on ~200k pages, ten scripts). docTR and PaddleOCR are Apache-2.0 detectors whose handwriting suitability is undocumented in the pages opened. Surya's weights carry a restrictive licence. Because every candidate needs a local check, the dependable plan is to evaluate 2-3 candidates on about 50 of your own pages and fine-tune one.

### Cited Findings

Comparison table (only what was verified on opened pages):

| Tool | Licence (code / weights) | Public weights | Handwriting-specific evidence found | CPU speed | Notes / failure modes |
|---|---|---|---|---|---|
| Kraken blla (baseline segmenter) | Code Apache-2.0 ([GitHub](https://github.com/mittagessen/kraken)). Weight licence not stated on pages opened | Default model is bundled/used automatically with `-bl`; training data not stated ([search snippet summary of docs](https://kraken.re/main/advanced/segmentation.html), page itself returned 404 on fetch) | None found in opened pages. cBAD/READ-BAD is the standard baseline benchmark ([READ-BAD paper](https://arxiv.org/abs/1705.03311)) but I found no Kraken score on it | Not stated | Trainable with ALTO/PageXML baseline annotations; docs recommend eScriptorium for annotation ([Kraken 7.1 training docs](https://kraken.re/7.1/user_guide/training_segmentation.html)). Supports Linux/macOS only, Python 3.10-3.13 ([GitHub](https://github.com/mittagessen/kraken)) |
| Orli (Kraken author, 2026) | Apache-2.0 ([GitHub](https://github.com/mittagessen/orli)) | Yes, `kraken get 10.5281/zenodo.20558179`; trained on ~200,000 pages, ten writing systems ([GitHub](https://github.com/mittagessen/orli)) | Abstract: "marginally exceeds" previous state of the art for cBAD line detection, zero-shot; cBAD is archival, not student writing ([arXiv 2606.04166](https://arxiv.org/abs/2606.04166)) | Not stated; base model "only works in bfloat16"; expects 1920x1440 input ([GitHub](https://github.com/mittagessen/orli)) | Fine-tuning needs Arrow datasets compiled from PageXML/ALTO. Hardware needs not stated. Very new, so maturity unverified |
| docTR (mindee) | Apache-2.0 ([GitHub](https://github.com/mindee/doctr)) | `pretrained=True` used in examples; weight provenance/licence not described on page ([GitHub](https://github.com/mindee/doctr)) | README does not mention handwriting ([GitHub](https://github.com/mindee/doctr)) | No CPU figures; `assume_straight_pages=True` is "the fastest option" | Detectors listed: DBNet (db_resnet50), LinkNet, FAST. Word-level boxes, not line polygons by design (inferred, see below) |
| PaddleOCR | Apache-2.0 ([GitHub](https://github.com/PaddlePaddle/PaddleOCR)) | Models on HuggingFace/ModelScope per README | README mentions handwriting only for PaddleOCR-VL, not for PP-OCR detection/recognition ([GitHub](https://github.com/PaddlePaddle/PaddleOCR)) | Not stated | Latest numbered release seen: 3.7.0 (2026-06-11). Det model details not verified |
| Surya | Code Apache-2.0. Weights: modified AI Pubs Open Rail-M, free for research, personal use and startups under $5M funding/revenue ([GitHub](https://github.com/datalab-to/surya)) | Yes, with the licence above | Page gives no handwriting score; Limitations section suggests the hosted API for handwriting ([GitHub](https://github.com/datalab-to/surya)) | Only Apple-Silicon GPU figure: ~0.19-0.20 pages/s, ~39 s median per page (Surya 2.5 via llama.cpp). No CPU benchmark | README now describes a layout/OCR VLM (OmniParseBench 85.9); a dedicated line-detection module was NOT mentioned on the page I opened, so older "line detection" claims are not verified |
| YOLO line detectors (HF) | Varies; one found is AGPL-3.0 (`Hukyl/doclayout-yolov10-rukopys`, per search snippet only) | Several HF repos exist (snippet only): `armvectores/yolov8n_handwritten_text_detection`, `WARAJA/Tzefa-Line-Segmentation-YOLO`, `Shadowzer0/Jawi_YOLO_Line_Detector` (HF page returned 401 on fetch) | None are for English student writing; Tzefa and Jawi target manuscripts/code images (snippet only) | Not verified | Ultralytics code is AGPL-3.0 by my knowledge, NOT verified in this research. Do not ship without checking |
| YOLO-HTR (Lomov et al., FRUCT 38) | Code at github.com/nlomov/yolo-htr (licence not checked) | Not verified | Russian diaries (Korf). Instance-segmentation variant: mAP50 99.42 / mAP50-95 88.19 vs 97.23 / 73.13 for the original; CER 3.227 vs 5.680 ([FRUCT paper](https://www.fruct.org/files/publications/volume-38/acm38/Lom.pdf), table V, read from extracted PDF) | Not verified | Line shape handled as straight / OBB / curved-instance segmentation; uses Kraken to extract baselines for GT |
| CRAFT, projection profile, seam carving, A* path | Not opened | Not opened | Not opened | Not opened | NOT VERIFIED: no page on these was fetched |

Benchmarks and failure modes (from opened sources):
- ICDAR 2013 Handwriting Segmentation Contest: 150 test images with 2,649 lines, multiple writers, English/Greek/Bangla, includes cramped and skewed layouts; metrics DR/RA/FM ([Pastor-Gomis et al. probabilistic framework](https://arxiv.org/pdf/1805.02536)). A 2018 probabilistic-regression method scored 97.05% FM on it, slightly below top contest methods; top-of-table values in that paper's table run ~98.7%. I could not open the contest report itself (HAL page blocked by bot protection), so the official ranking is unverified.
- Failure modes reported in that paper: touching text lines hurt Hough-based and morphology/RLSA methods; extra detections on diacritics, underlines and separators; dense touching-character areas merging labels ([same paper](https://arxiv.org/pdf/1805.02536)).
- cBAD (ICDAR 2017): 2,035 pages from 9 archives, five teams, Track A (given regions) vs Track B (page only) ([Zenodo/IEEE record, search snippet](https://zenodo.org/record/835441)). The READ-BAD paper states 2,036 pages, 132,124 baselines, PAGE XML ground truth, 216 (simple) and 270 (complex) training pages; skipping layout analysis typically causes under-segmentation of lines ([READ-BAD, read from extracted PDF](https://arxiv.org/abs/1705.03311)). Data is historical, not modern exam sheets.
- GNHK (phone-captured modern English handwriting) notes unconstrained backgrounds, no ruled-line guides, and ascender/descender overlap complicating box assignment. Baseline Mask R-CNN localisation reached f-measure above 0.86 ([GNHK paper](https://cdn.amazon.science/38/fe/4c3105fb43129bf59cc0aadb5d78/gnhk-a-dataset-for-english-handwriting-in-the-wild.pdf), read from extracted PDF).
- HANS (2026): first dataset of scanned student answer sheets (5,213 pages, grade-8 maths), provides pixel/box annotations of strike-throughs and overwriting ([arXiv 2610.12363](https://arxiv.org/abs/2610.12363)); licence/availability not confirmed ("will be made publicly available upon publication").

### Inferences
- Kraken's baseline format is the only option verified to have an open, documented fine-tuning path on PAGE XML/ALTO, which matches the annotation tools in section 3 (eScriptorium exports that format). A reasonable plan: run blla zero-shot, measure, then fine-tune on 30-100 own annotated pages. The "30-50 pages" figure is from a blog snippet, not verified.
- docTR/PaddleOCR detectors are word- or text-box oriented; for line-level HTR you would need to merge boxes into lines. This is my reading of the architecture, not a documented fact.
- Surya weights are not freely usable beyond the stated conditions; a final-year project is likely within "research" but check with the supervisor.
- Phone-photographed pages push toward GNHK-style segmentation (instance/polygon models) rather than pure projection profiles, but this was not tested.

### Gaps
- Kraken blla default model training data and licence: not stated in any opened page (kraken.re advanced docs returned 404).
- No handwriting line-segmentation score for docTR, PaddleOCR, or CRAFT found. No CPU-speed numbers for any candidate except Surya on Apple GPU.
- Classical methods (projection profile, seam carving, A*) on ruled paper: no source opened.
- Hugging Face YOLO line models: licences and metrics not verified (pages blocked or not opened).
- Official ICDAR 2013 contest ranking not obtained.
- Teklia/DAN page-level models: not researched.

---

## 2. Preprocessing: deskew, perspective correction, binarisation, ruled-line removal

### Takeaway
The only controlled comparison found (Calamari CRNN, historical printed text) shows grayscale beat Sauvola-binarised input across architectures and line heights. No source was found for TrOCR/handwriting, for phone perspective correction, or for ruled-line removal, so those choices must be settled by your own ablation.

### Cited Findings
- On historical typefaces with bad paper, "non-binarized input reliably outperforms a high-quality (Sauvola) binarized input for CRNN architectures"; best models were grayscale at 48 px line height (min CER ~0.85-0.86%) ([Reul et al., arXiv 2008.02777](https://arxiv.org/abs/2008.02777), conclusion and tables read from extracted PDF). The authors note the literature is divided: some report binarisation helps, others argue against it.
- Same paper cites that Transkribus HTR+ applies "contrast normalization without any binarization" (as reported by Michael et al.) and that line height 48 px was not outperformed by 64 px in their grid.
- The same study skipped evaluating white-space padding and deskew effects on line images ("preliminary experiments" only mentioned).
- Search snippet only (not verified): a CodeSCAN study reported TrOCR benefits from binarised input on screencast text; this is a different domain.

### Inferences
- Default to grayscale line images with mild contrast normalisation; keep binarised variants only as an ablation arm. Evidence is from printed historical text with CRNN, so it is indirect for handwriting and for transformers.
- Perspective correction and ruled-line removal should be treated as hypotheses to test (store both raw and processed crops so the training set can be rebuilt).

### Gaps
- No source on TrOCR vs grayscale/binary for handwriting, on phone-photo perspective correction, or on ruled-line removal effects on HTR.
- Deskew impact on HTR: not quantified in anything opened.

---

## 3. Annotation tooling

### Takeaway
eScriptorium (MIT, self-hostable, Docker, PAGE XML/ALTO export, Kraken-integrated) is the best fit for line polygons plus transcription feeding Kraken training. Label Studio (Apache-2.0, self-hostable) is a flexible alternative with an OCR template, but its review workflow was not verified and its export lacks PAGE XML/ALTO. Transkribus cloud is a poor fit for identifiable student data under its own terms.

### Cited Findings

| Tool | Licence / hosting | Line polygons + transcription | Review states | Export formats |
|---|---|---|---|---|
| eScriptorium | MIT, self-hostable with Docker ([GitLab repo](https://gitlab.com/scripta/escriptorium)) | Line polygon editing and transcription (per repo page summary) | "Review and versioning" per same summary (not independently verified) | PAGE XML, ALTO ([GitLab repo](https://gitlab.com/scripta/escriptorium)); Kraken docs recommend it for segmentation annotation ([Kraken 7.1](https://kraken.re/7.1/user_guide/training_segmentation.html)) |
| Label Studio (Community) | Apache-2.0; Docker / pip install / Docker Compose with PostgreSQL ([GitHub](https://github.com/HumanSignal/label-studio)) | OCR template: rectangles and polygons, a TextArea transcript per region, labels "Text"/"Handwriting" ([template](https://labelstud.io/templates/optical_character_recognition)) | Annotation JSON has `was_cancelled`, `ground_truth` flag, drafts; predictions with optional `score` ([export docs](https://labelstud.io/guide/export)). Reviewer role in Community vs Enterprise: not stated on pages opened | JSON, JSON_MIN, CSV, TSV, COCO, YOLO, Pascal VOC, etc.; no PAGE XML/ALTO listed ([export docs](https://labelstud.io/guide/export)) |
| Transkribus (cloud) | Commercial; Free plan 50 credits/month; credits expire per cycle; on-prem exists ([T&C](https://legal.transkribus.org/terms), [privacy/help search results](https://help.transkribus.org/is-my-data-safe)) | Not opened | Not opened | Not opened |
| CVAT, doccano | Not researched | - | - | - |
| Simple custom tool | N/A | - | - | - |

Transkribus data terms (opened): you keep ownership but grant READ-COOP a worldwide, royalty-free, sublicensable licence to use content including Training Data for "providing and improving our Products and Services"; User Content must not contain Personal Data unless a Data Processing Addendum is signed; GDPR Art. 9 special categories must not be uploaded; deletion of backups is a paid service ([T&C sections 6.2, 10.3-10.4](https://legal.transkribus.org/terms)).

Related practice: HANS used a three-stage pipeline (automatic pre-annotation with YOLOv8 + DeepSeek-OCR, annotator correction at character level, expert quality inspection) and cropped all personally identifiable information before use ([arXiv 2610.12363](https://arxiv.org/pdf/2610.12363)).

### Inferences
- Pipeline suggestion: Kraken segment -> import into eScriptorium (or Label Studio) -> human fix lines and transcribe -> export PAGE XML -> crop line images and write a CSV/JSON manifest (image path, text, writer_id, page, review state). Label Studio exports JSON/CSV so a conversion script to a manifest is trivial, but you lose PAGE XML for Kraken segmentation training.
- Transkribus cloud: avoid for non-anonymised student papers given the Personal Data clause; the open question of whether anonymised crops are acceptable is for your ethics reviewer.
- A small custom tool (React review UI over your own MongoDB) is plausible but costs time; only worth it if you need review states (e.g. needs_second_pass) that the off-the-shelf tools lack.

### Gaps
- eScriptorium: licence and features come from a single fetch summary of the GitLab landing page; its docs (review states, export UI, hardware needs) were not opened.
- Label Studio reviewer role/edition split not verified; CVAT and doccano not researched.
- Transkribus export formats and tooling not opened.

---

## 4. Transcription and annotation guidelines in established datasets

### Takeaway
I found actual convention text only for GNHK's token scheme. The Transkribus conventions PDF and IAM/BRESSAY guidelines could not be retrieved, so the checklist below combines the verified GNHK rules with consistent general practice reported by transcription projects (snippet level) and clearly labelled recommendations.

### Cited Findings
- GNHK annotation format: each text unit has a polygon, `text` (ASCII printable plus the British pound sign, no whitespace in a unit), `line_idx` for grouping units into lines, and special tokens `%math%` (math not representable in ASCII), `%SC%` (illegible scribbles), `%NA%` (polygon with no characters); benchmark preprocessing removed units that were unknown, scribbles, math, or punctuation-only ([GNHK paper](https://cdn.amazon.science/38/fe/4c3105fb43129bf59cc0aadb5d78/gnhk-a-dataset-for-english-handwriting-in-the-wild.pdf), section 3.2, from extracted PDF). Collected by a data-labelling firm, mobile phone cameras, at most 5 images per writer ([same paper](https://cdn.amazon.science/38/fe/4c3105fb43129bf59cc0aadb5d78/gnhk-a-dataset-for-english-handwriting-in-the-wild.pdf)). Licence CC-BY-4.0 per [search result summary of the GNHK page](https://goodnotes.com/gnhk) (page itself not opened).
- GNHK is a word/segment-level dataset and its GT excludes whitespace within units, so it does not itself define hyphenation or line-break rules (inferred from the field definitions above).
- HANS (student answer sheets) annotates strike-throughs/overwriting as separate "noise" regions (rectangles for block erasures, other geometry for strikethroughs), and for overwriting covers both discarded content and superimposed strokes ([arXiv 2610.12363](https://arxiv.org/pdf/2610.12363)).
- Snippet only, not verified from the primary documents: Transkribus's announced conventions "How to Guide" covers punctuation, abbreviations, diacritics, strikethrough and names ([Transkribus blog](https://www.transkribus.org/blog/new-transkribus-transcription-conventions-now-available); guide PDF link returned HTTP 400). Other transcription projects (Library of Congress crowd.loc.gov, Muhlenberg, FromThePage, Greifswald) were listed in search results as keeping original spelling, tagging deleted text, and tagging illegible text rather than ellipses, but I did not open those pages.

### Inferences (my recommended checklist, not a documented standard)
1. Verbatim: keep student misspellings, grammar and punctuation exactly; never autocorrect. (Matches the snippet-level practice above and is required for the grader/HTR to be honest about student errors.)
2. Illegible: use one token (e.g. `[?]` or GNHK-style `%SC%`) per unit, never guess; flag the line `needs_review`.
3. Crossed-out text: pick one rule and apply it uniformly. Option A (recommended for HTR): exclude struck text from the target and keep a separate region/flag as in HANS; Option B: transcribe inside `<del>..</del>`.
4. Insertions (carets, arrows, margin additions): transcribe in reading order of intended text only if unambiguous; otherwise as separate line with a `insert` flag.
5. Line breaks: one transcription per physical line; do not join hyphenated words across lines; mark a trailing hyphen as written.
6. Math/diagrams: unrepresentable symbols as `%math%`-style token or LaTeX if you decide to support it; diagrams excluded from line crops.
7. Question labels (Q1, Ans 2): keep in the transcript of the line where they occur, plus a structured `question_id` field.
8. Record per line: line_id, page_id, writer_id (pseudonymous), image crop, transcript, status (auto / human_corrected / second_checked / rejected), annotator id, guideline version.

### Gaps
- Actual IAM transcription/segmentation guidelines, BRESSAY, and READ/Transkribus convention documents: not retrieved (IAM site connection refused; Transkribus PDF HTTP 400; BRESSAY not searched). All "keep verbatim / tag illegible" statements for these projects are unverified here.
- No source found for hyphenation/line-break conventions in these datasets.

---

## 5. Model-assisted pre-annotation, anchoring bias, double annotation

### Takeaway
Pre-annotation then human correction is used in a recent answer-sheet dataset pipeline, but I found no verified study quantifying time saved or anchoring bias for HTR. The one bias paper located is about syntactic annotation and its abstract reports no figures. Plan to measure these effects yourself on a subset.

### Cited Findings
- HANS applied YOLOv8 (noise regions) and DeepSeek-OCR (transcripts) as pre-annotation, then character-level human correction, then expert inspection ([arXiv 2610.12363](https://arxiv.org/pdf/2610.12363)); it reports no time or bias numbers in the sections read.
- "Quality and Efficiency of Manual Annotation: Pre-annotation Bias" (Mikulova et al., LREC 2022) studies dependency syntax annotation (not handwriting). Its abstract says pre-annotation increases the consistency of the resulting annotation without reducing its quality; it gives no numbers on the abstract page ([arXiv 2306.09307](https://arxiv.org/abs/2306.09307)). A search-snippet claim of "1.7 times less time" for that paper could NOT be confirmed from the abstract and should not be cited.
- Transkribus's grant methodology page gives a 2-5 minutes/page correction estimate at CER under 5%, which is vendor marketing without a study (search snippet only; [page](https://www.transkribus.org/htr-grant-proposal-methodology) not opened).
- Crowdsourced HTR paper reported (snippet only) ~21 minutes per full page with 64% of pages transcribed by two independent annotators ([arXiv 2306.10878](https://arxiv.org/pdf/2306.10878); not opened).

### Inferences
- Higher agreement after pre-annotation (as in that paper) may partly reflect shared bias toward the model, so agreement between annotators who both saw pre-annotations overstates ground-truth quality. Mitigation: blind double-annotate a random 10% subset without pre-annotation, compute CER between annotators and between each annotator and the pre-annotation, and adjudicate disagreements.
- Report: inter-annotator CER, share of lines changed from pre-annotation, correction time per line (measured, not borrowed).
- For fairness/privacy keep the pre-annotator local (e.g. Kraken/TrOCR) or an API only after consent terms permit it.

### Gaps
- No HTR-specific, verified evidence for time savings or anchoring bias; no verified CER-between-annotators benchmark for handwriting ground truth.

---

## 6. Consent and data protection for collecting student handwriting

### Takeaway
UK ICO research guidance supports anonymisation/pseudonymisation early, data minimisation, no use of research data for decisions about individuals, and documented necessity. Only partial primary wording was verified; consult your institution's ethics board and local law (jurisdiction of the project is not stated in the brief).

### Cited Findings
- Research exemptions require "appropriate safeguards"; anonymised published results; processing must not be likely to cause substantial damage or distress and must not be used for decisions about particular people (except approved medical research); apply exemptions case by case and document reasons; do a DPIA if providing privacy info would be disproportionate effort ([ICO, appropriate safeguards (Welsh mirror)](https://cy.ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/the-research-provisions/what-are-the-appropriate-safeguards/)).
- Search-result summaries (not opened as primary pages): consent to participate is distinct from UK GDPR consent as a lawful basis; research consent can name general research areas and should offer granular options; anonymisation or pseudonymisation should happen as early as practicable ([ICO principles page](https://ico.org.uk/for-organisations/uk-gdpr-guidance-and-resources/the-research-provisions/principles-and-grounds-for-processing)). The ICO notes its research guidance is under review after the Data (Use and Access) Act 2025.
- Dataset practice: HANS cropped all personally identifiable information before use and release ([arXiv 2610.12363](https://arxiv.org/pdf/2610.12363)). GNHK limited images per writer and used a data-labelling vendor ([GNHK paper](https://cdn.amazon.science/38/fe/4c3105fb43129bf59cc0aadb5d78/gnhk-a-dataset-for-english-handwriting-in-the-wild.pdf)).
- Transkribus cloud terms restrict uploading Personal Data without a DPA ([T&C](https://legal.transkribus.org/terms)).

### Inferences (recommendations)
- Collect only with written informed consent covering: purpose (HTR research), what is stored, who sees it, retention period, right to withdraw (state until when data can be removed from released models/datasets), and whether crops will be shared.
- Pseudonymise at ingestion: replace names/roll numbers with random writer IDs, store the key separately with restricted access, crop header/name boxes before annotation, keep originals in private storage.
- Minors: if any writers are under 18, parental/guardian consent and institutional approval are likely needed (not verified in a source here).
- Do not send raw sheets to third-party AI APIs unless consent and provider terms allow it.

### Gaps
- No authoritative source opened for: minors' consent, withdrawal after dataset release, retention periods, or non-UK regimes. Did not open university research-ethics policies or the final ICO anonymisation guidance (consultation reported open until 2026-10-19 per a secondary summary).
