# Public offline English handwriting datasets for HTR on student exam answer sheets

Date of research: 2026-11-18. Method note: the IAM host (fki.tic.heia-fr.ch) returned ECONNREFUSED from this machine for both WebFetch and curl, so IAM facts come from search-engine extracts of the official pages (labelled "via search extract") and from papers I opened. The Mendeley student-exam dataset returned HTTP 500; its facts are search-snippet only. Anything not opened is marked "not verified".

## Comparison table

| Dataset | Real/synthetic | Capture | Granularity | Size (verified) | Writers | Licence | Access | Splits | Student-exam fit (my assessment) |
|---|---|---|---|---|---|---|---|---|---|
| IAM (DB 3.0) | Real, modern, copied text (LOB corpus) | Flatbed scan | page/line/word, PNG + XML | 1,539 pages, 115,320 words, 13,353 lines | 657 | Non-commercial research only | Registration required | Writer-independent line splits (see below) | Good for line-level pretraining; scanned, clean, adult writers, no phone noise |
| IIIT-HW-English-Word | Real, modern, copied paragraphs | Phone camera or scan app | page, word boxes + transcripts (JSON) | 20,800 pages, 757,830 words | 1,215 | Not verified | Direct zip link found | 521,298 / 66,566 / 169,966 word images; writer-independence not stated | Best match for phone-photo domain; word-level only |
| GNHK | Real, modern, notes/lists/diaries | Phone camera | word polygons + line_idx | 687 images, 39,026 texts, 9,363 lines | Not stated (max 5 images per writer) | CC BY 4.0 (project/GitHub pages) | Download links on goodnotes.com/gnhk | 75% train / 25% test, by image | Small; not exam-like, but camera domain, real writers worldwide |
| CVL | Real, cursive, copied literary text | 300 dpi scanner, ruled undersheet | page, line, word boxes (XML) | 7 texts (6 English, 1 German), 311 writers | 311 | CC BY-NC 3.0 | Public, no registration (per paper) | Not verified | Good cursive variety and ruled-paper style; few words per page |
| BRESSAY | Real, student essays, Portuguese | Mixed online sources | page/paragraph/line/word, markup for strikeouts | 1,000 pages, 30,090 lines, 416,826 words | 1,000 | CC BY 4.0 | Open on Zenodo, 1.5 GB | Page-level train/val/test files (writer-disjoint because 1 page per writer) | Precedent only, wrong language; markup scheme worth copying |
| ICDAR 2015 HTRtS (Bentham) | Real, historical English | Scan | line + page region | 6.8 GB zip (counts not stated on page) | "several hands" | CC BY 4.0 | Zenodo | Train/test, sizes not stated | Historical, unsuitable except as weak pretraining |
| ClozeFormHandwriting | Real, classroom answer sheets, English single words | Not specified | cropped word images, label in filename | 3,000 word images | No writer IDs | CC BY 4.0 | Zenodo, 49.7 MB | log_train.txt / log_test.txt (sizes not verified) | Only found real English classroom-sheet set; tiny, single words |
| Digitized exam papers (Mendeley sf3kvjwknt) | Real student exam, English, Data Science exam | Digitized | page, with answer keys and teacher marks | 50 sheets, 15 short-answer questions (search snippet only) | 50 students | Not verified | Mendeley page returned 500 | None | Domain-perfect for grading, far too small for HTR training; use as test/demo |
| IIIT-HWS | Synthetic (750 fonts) | Rendered | word | ~1M (HWNet v2 paper) or ~9M (later pages) | n/a | Not verified | CVIT page, 32 GB + 229 MB GT | n/a | Fonts, not real handwriting; pretraining only |
| SCUT-EPT | Real exam papers, Chinese | Scan | line | 50,000 lines (40k/10k) | 2,986 volunteers | Not verified | GitHub (HCIILAB) | train/test | Methodological precedent only |

## 1. IAM Handwriting Database

### Takeaway
IAM is the standard benchmark: free after registration, non-commercial research use only, and it is the dataset that TrOCR-handwritten is fine-tuned on, so any IAM test line is contaminated for that model family. It is scanned, copied-text data and cannot represent phone-photographed exam sheets on its own.

### Cited Findings
- Official page: 657 writers, 1,539 pages of scanned text (via search extract of the official page) — [IAM Handwriting Database](https://fki.tic.heia-fr.ch/databases/iam-handwriting-database)
- 115,320 words (Table 1 of the GNHK and IIIT papers; 10,480 unique words in the IIIT paper) and 13,353 lines — [GNHK paper](https://cdn.amazon.science/38/fe/4c3105fb43129bf59cc0aadb5d78/gnhk-a-dataset-for-english-handwriting-in-the-wild.pdf) (Table 1, read locally), [IIIT paper](https://cdn.iiit.ac.in/cdn/cvit.iiit.ac.in/images/ConferencePapers/2024/Bridging-the-Gap.pdf)
- Licence per official page (via search extract): "may be used for non-commercial research purpose only"; registration required "so we are aware of who is using our data"; publications should cite Marti and Bunke 2002; forms and extracted lines/words/sentences are PNG with XML metadata — [IAM Handwriting Database](https://fki.tic.heia-fr.ch/databases/iam-handwriting-database), [Download page](https://fki.tic.heia-fr.ch/databases/download-the-iam-handwriting-database)
- Official "Large Writer Independent Text Line Recognition Task" (via search extract): 9,862 lines total; train 6,161 lines / 283 writers; validation set 1 = 900 lines / 46 writers; validation set 2 = 940 lines / 43 writers; test 1,861 lines / 128 writers; sets mutually exclusive by writer — [IAM page](https://fki.tic.heia-fr.ch/databases/iam-handwriting-database)
- The Aachen/RWTH partition used by TrOCR: 6,161 lines (747 forms) train, 966 lines (115 forms) validation, 2,915 lines (336 forms) test — [TrOCR paper (ar5iv)](https://ar5iv.labs.arxiv.org/html/2109.10282)
- Papers use differing variants: 6,161/940/1,861, 6,161/900/2,801 (val+test merged), and 6,161/966/2,915. Papers must state which one they used — [search summary of arXiv 1807.07965, 1804.01527, 1812.11894](https://arxiv.org/pdf/1807.07965)
- Teklia/IAM-line on Hugging Face: licence field says MIT; splits train ~6.48k, validation 976, test 2.92k; lines resized to height 128; points to the IAM homepage and the Marti and Bunke paper — [Teklia/IAM-line](https://huggingface.co/datasets/Teklia/IAM-line)
- Another Hugging Face derivative (Voxel51 FineVision subset) states that IAM is for non-commercial research only — [Voxel51 card](https://docs.voxel51.com/dataset_zoo/datasets_hf/iam_handwriting_finevision.html)

### Inferences
- The Teklia "MIT" tag conflicts with the upstream non-commercial terms. My reading is that a mirror tag cannot relicense IAM, so treat mirrors as non-commercial research data and still cite the original paper. For an FYP (academic, non-commercial) use is fine, but do not redistribute IAM inside the project repo or a deployed product; have the developer register at the official site and download directly.
- The Teklia split (train 6.48k, val 976, test 2.92k) does not match the official 6,161/966/2,915 Aachen numbers exactly (train differs); check before reporting comparable CER. I did not verify the Teklia split construction.
- Known IAM issues (my knowledge, not verified in this session): copied text from a fixed corpus, so linguistic domain is narrow; adults writing on a form with fixed layout; occasional transcription and segmentation errors in lines.

### Gaps
- Could not open the IAM site (connection refused), so the current registration flow details, exact legal-conditions text, and the official page's own wording are only via search extracts.
- Known annotation error rates for IAM: no source opened.

## 2. IIIT-HW family (what actually exists for English)

### Takeaway
There is a real English set: IIIT-HW-English-Word (ICDAR 2024), camera-captured, 20,800 pages, 1,215 writers. IIIT-HWS is synthetic. IIIT-HW-Dev is Devanagari, not English, and INDIC-HW-WORDS covers Indic scripts.

### Cited Findings
- IIIT-HW-English-Word: 20,800 pages by 1,215 writers, 757,830 words, 174,701 unique words; unconstrained phone-camera or scan-app images; page-level word bounding boxes and word transcripts stored as JSON — [Mondal, Tulsyan, Jawahar, ICDAR 2024](https://cdn.iiit.ac.in/cdn/cvit.iiit.ac.in/images/ConferencePapers/2024/Bridging-the-Gap.pdf)
- Collection: writers on A4 pages copying paragraphs (max 50 words, up to 30 paragraphs each) from an English corpus; 972 female, 243 male; mostly aged 20 to 40 — same paper
- Splits: 521,298 train, 66,566 validation, 169,966 test word images; the paper does not state the split is writer-independent — same paper
- Baseline results, word-level, CRR/WRR: model trained on IAM scores 89.36/74.76 on IAM but 83.09/58.19 on IIIT-HW-English-Word; trained on IIIT-HW-English-Word scores 96.27/86.65 on itself and 80.77/53.35 on IAM. Authors state pretraining on theirs and fine-tuning on each dataset gives the best result — same paper (Table 3)
- Download link on the project page: https://cvit.iiit.ac.in/images/datasets/english_handwritten/dataset.zip (link seen in page HTML; I did not download or check size) — [project page](https://cvit.iiit.ac.in/usodi/bgroehtr.php)
- IIIT-HWS: synthetic, 750 handwriting fonts, 90K Hunspell words; HWNet v2 paper says ~1M images, the project page says nearly 9M; download 32 GB images plus 229 MB ground truth — [HWNet v2](https://arxiv.org/pdf/1802.06194), [Matching Handwritten Document Images](https://cvit.iiit.ac.in/research/projects/cvit-projects/matchdocimgs)
- IIIT-HW-Dev: Devanagari, about 70k/12k/12k train/val/test word images — [search summary of Dutta et al. 2018](https://cvit.iiit.ac.in/research/projects/cvit-projects/indic-hw-data)

### Inferences
- IIIT-HW-English-Word is the closest public match to phone-photographed paper, and probably the single most valuable public addition after IAM. Word-level labels only, no line-level text, so a line/paragraph model needs line reconstruction or a word-level recogniser.
- Participants copied given paragraphs on A4 and the cohort skews female and young adult; not students per se.
- Since splits are word-level and writer-independence is unstated, create your own writer-disjoint split if the metadata permits.

### Gaps
- Licence for IIIT-HW-English-Word not stated on any page I read (not verified). Check the zip's README/ask the authors before using in a deliverable.
- Whether train/val/test are writer-disjoint: not stated.
- Current size of IIIT-HWS (1M vs 9M): conflicting sources.

## 3. ICDAR / ICFHR competitions

### Takeaway
Few competitions give modern English HTR data. Usable: GNHK (ICDAR 2021 paper, not a competition). Historical English: Bentham via ICDAR 2015 HTRtS. BRESSAY is modern student essays but Portuguese.

### Cited Findings
- ICDAR 2015 HTRtS on the English Bentham collection; dataset on Zenodo, CC BY 4.0, 6.8 GB — [Zenodo 248733](https://zenodo.org/records/248733)
- ICFHR 2014 HTRtS used earlier Bentham data (footnote: freely available from the tranScriptorium page); later READ competitions were German (ICFHR 2016) and Swiss-German letters (ICDAR 2017); no evidence found of ICDAR 2019, 2023 or 2025 competitions on English handwriting data — [benchmark summary](https://www.bohrium.com/paper-details/a-set-of-benchmarks-for-handwritten-text-recognition-on-historical-documents/812773595762655235-2432) (search summary)
- BRESSAY: ICDAR 2024 competition with 14 participants, 3 tasks (lines, paragraphs, pages); page-level split files; strikeouts, superscripts, illegible text marked in transcripts — [Zenodo 11637681](https://zenodo.org/records/11637681), [competition summary](https://scitepress.org/Papers/2025/133537/133537.pdf)
- ICDAR 2024 "Recognition and VQA on Handwritten Documents" competition exists on the IIIT page; I did not open it and it appears to concern Indic/other scripts (not verified) — [ilocr.iiit.ac.in](https://ilocr.iiit.ac.in/icdar_2024_hwd/)

### Inferences
- BRESSAY's markup convention for crossings-out and illegible text is a useful template for our own transcription guidelines, because students cross out.
- BRESSAY's creators' precedent shows exam-style essays degrade standard HTR; expect the same for English.

### Gaps
- ICDAR 2013 Handwriting Segmentation Contest and READ 2016/2017 details were not opened; ICDAR 2013 data is a segmentation set (not verified); READ 2016/2017 are German/historical.
- No 2023-2026 English-handwriting competition with downloadable data found.

## 4. GNHK

### Takeaway
GNHK is real, CC BY 4.0, phone-camera English handwriting from four world regions, but small (687 images) and not exam text.

### Cited Findings
- 687 document images, 172,936 characters, 39,026 texts, 9,363 lines; shopping lists, sticky notes, diaries; phone cameras; regions: Europe 330, North America 146, Africa 117, Asia 94; no more than 5 images per writer — [GNHK paper (ICDAR 2021)](https://cdn.amazon.science/38/fe/4c3105fb43129bf59cc0aadb5d78/gnhk-a-dataset-for-english-handwriting-in-the-wild.pdf)
- Annotation: one JSON per image with text, quadrilateral polygon, line_idx, type (H handwritten / P printed); special tokens %math%, %SC% (scribble), %NA% — same paper
- Split: random 75% train / 25% test; users make their own validation split; not stated as writer-independent — same paper
- Benchmark: best recognition CAR 0.861 — same paper
- Licence: "free to download under a CC-BY-4.0 License" — [GNHK GitHub](https://github.com/GoodNotes/GNHK-dataset); download page goodnotes.com/gnhk (links reported password-protected; the page I fetched returned app marketing content only)

### Inferences
- A page-text mismatch: the GNHK paper has no writer count, so a random image split may leak writers (max 5 images each).
- Suitable for camera-robustness fine-tuning; too small to be the main set.

### Gaps
- Direct download link verification: the goodnotes.com/gnhk fetch did not show dataset content; search extract says archives are password-protected (password not recorded here).

## 5. CVL Database

### Takeaway
311 writers, cursive, scanned at 300 dpi on a ruled undersheet, but only 7 short copied texts, non-commercial licence.

### Cited Findings
- 7 texts (1 German, 6 English), 311 writers; 27 wrote 7 texts and 284 wrote 5 texts; RGB 300 dpi; word bounding boxes and text in XML; cropped and full versions — [Kleber et al., ICDAR 2013](https://cvl.tuwien.ac.at/wp-content/uploads/2014/12/kleber-icdar132.pdf)
- Text word counts: Text 1 to 7 are 90, 47, 74, 52, 50, 65, 73 words (Text 5 German, Text 3 is German Wikipedia) — same paper
- Public download, no registration (per paper); TU Wien page states "non-commercial research purpose only" and CC BY-NC 3.0 (via search extract); Zenodo DOI 10.5281/zenodo.1492267 — [TU Wien page](https://cvl.tuwien.ac.at/research/cvl-databases/an-off-line-database-for-writer-retrieval-writer-identification-and-word-spotting/) (page itself refused connection; extract only)
- Zenodo records I opened (1492287 ruling DB) are CC BY-SA 4.0 and a different dataset — [Zenodo 1492287](https://zenodo.org/record/1492287)

### Inferences
- English share is about 6 of 7 texts, so roughly 86% of pages. Writers wrote ~5 texts each: good for writer-style diversity but a tiny lexicon (about 450 words across all texts), so models can overfit to the passages.

### Gaps
- Official splits for recognition, current file list and sizes: not verified.

## 6. IMGUR5K

### Takeaway
8,177 images, word-level, CC BY-NC 4.0, distributed as Imgur URLs only; repository archived Feb 2025; content is noisy scene/online handwriting, unlikely to help exam sheets much.

### Cited Findings
- 8,177 page images, 230,573 word images, 49,317 lexicon entries; images are URLs plus annotations; MD5 checks drop changed images; availability controlled by Imgur or the user; repo archived 2025-02-01 and read-only; 80/10/10 split at image level; rotated box format (xc, yc, w, h, a) — [IMGUR5K GitHub](https://github.com/facebookresearch/IMGUR5K-Handwriting-Dataset)
- Licence CC BY-NC 4.0 — same page

### Inferences
- Many images will have disappeared since release (not measured). The split is image-level, so writer leakage is possible.

### Gaps
- Number of images still retrievable: not tested.

## 7. Other datasets, synthetic data, student-exam data

### Takeaway
No public English student-exam handwriting set at useful scale exists in what I found. Only two tiny ones surfaced (ClozeFormHandwriting, Mendeley 50-sheet set). Synthetic generators (TRDG fonts, diffusion) are pretraining or augmentation, not evaluation data.

### Cited Findings
- ClozeFormHandwriting v1.0: English, 3,000 cropped single-word images from classroom answer sheets, CC BY 4.0, 49.7 MB, anonymised, labels in filenames, no writer IDs; paper "How far are we from Automatic Grading of Handwritten Cloze Form Questions?" (AIED 2025) — [Zenodo 18851954](https://zenodo.org/records/18851954)
- Mendeley "Dataset of Digitized Student Examination Papers, Answer Keys, and Manual Evaluations for Automated Grading Research": 50 uncorrected student sheets from a Data Science exam, 15 short-answer questions of 2 marks; corrected sheets carry teacher annotations; dated April 2026 (search snippet; page returned HTTP 500; licence and handwriting-vs-typed not verified) — [Mendeley](https://data.mendeley.com/datasets/sf3kvjwknt/1)
- Srihari et al. 2008 scored handwritten short essays for reading comprehension; data release unconfirmed — [Srihari et al.](https://cedar.buffalo.edu/~srihari/papers/AIjournal07.pdf)
- SCUT-EPT (Chinese exam papers): 50,000 lines, 40,000 train / 10,000 test, 2,986 writers (volunteers), challenges include erasures, line insertions; CRNN performs poorly — [SCUT-EPT summary](https://doaj.org/article/86d6fb5e716645c5bf493b63cc784131)
- Kaggle "Handwriting Recognition" (landlord): >400,000 handwritten names (first names 206,799; surnames 207,024 per a Hugging Face mirror), names only, licence not found — [HF mirror](https://huggingface.co/datasets/gymprathap/Handwriting-Recognition-Dataset)
- DiffusionPen (ECCV 2024): 5-shot style diffusion; authors report generated data improves HTR on IAM; code github.com/koninik/DiffusionPen; One-DM does one-shot style mimicry — [arXiv 2409.06065](https://www.arxiv.org/pdf/2409.06065) (via search summaries)
- NIST SD19, Washington, RIMES (French), FUNSD, HierText: not researched this session; not verified.

### Inferences
- Writing our own 10 to 30 writers is genuinely needed: public data lacks ruled-paper pen answer-sheet style with exam-like content, strikeouts and phone capture at once.
- Diffusion-generated lines in the style of our consented writers could multiply a small set, but it is untested here and must not be in the evaluation set.

### Gaps
- No search found a public English student-exam handwriting dataset with line-level transcripts.

## 8. Pretrained models and data contamination

### Takeaway
Evaluating on IAM test lines with TrOCR-handwritten or models derived from it is invalid or at least not out-of-domain; use your own held-out writers as the test set.

### Cited Findings
- TrOCR handwritten pretraining stage 2: 17.9M text lines "including IIIT-HWS dataset", synthesised with 5,427 handwritten fonts via TRDG; then fine-tuned on IAM Aachen partition (6,161 / 966 / 2,915 lines) — [TrOCR (ar5iv)](https://ar5iv.labs.arxiv.org/html/2109.10282)
- microsoft/trocr-base-handwritten is "fine-tuned on the IAM dataset", MIT licence on the model; no data statement — [model card](https://huggingface.co/microsoft/trocr-base-handwritten)
- Teklia/IAM-line card lists about 10 models trained on it — [dataset card](https://huggingface.co/datasets/Teklia/IAM-line)
- Cross-dataset: model trained on IAM drops from 74.76 to 58.19 WRR on IIIT-HW-English-Word; trained on GNHK to IAM 59.61 — [IIIT paper](https://cdn.iiit.ac.in/cdn/cvit.iiit.ac.in/images/ConferencePapers/2024/Bridging-the-Gap.pdf)

### Inferences
- Other common checkpoints (e.g. Gemini or other VLMs) may have seen IAM, GNHK or similar public data; contamination status unknown. Test on the developer's own unpublished scans only.
- Suggested combination (my recommendation): start from TrOCR-handwritten (already IAM-tuned), add IIIT-HW-English-Word (camera domain, after verifying licence) and GNHK for camera robustness, use CVL for ruled-paper cursive; fine-tune with the custom data, and hold out whole writers for test.

### Gaps
- Pretraining data of non-TrOCR models: not researched.
- Whether TrOCR's IAM fine-tuning used the 6,161-line train only or also validation: not stated on the pages I read.
