# Dataset audit (2026-11-18)

Every number below was measured on the files in this repository on 2026-11-18. Nothing was copied from a dataset card without checking.

## Summary

| Dataset | Location | Unit | Size | Labels | Writer IDs | Licence / permission | Used for |
|---|---|---|---|---|---|---|---|
| Pangram word crops (user-supplied) | `htr/data/public/data/` (+ `data.rar`) | word image, 146×80 px | 4,355 images, 12 classes | Folder name only (class label) | No | **Unknown**: no README, licence or source | **Not used** |
| GNHK (Lee, Chung & Lee, ICDAR 2021) | `htr/data/public/gnhk/` → `htr/data/processed/gnhk/` | text line (rebuilt from word polygons) | 687 pages → 7,781 lines | Original GNHK word transcriptions | No (page used as unit) | CC BY 4.0 | Training (stage 1), validation, public test |
| GradeWise-HW (our contributors) | `htr/data/raw/writer{1,2,3}/` → `htr/data/work/custom/` | text line (our segmentation) | 12 PDFs, 146 pages → 5,497 candidate lines | **None yet**; human verification in the app | Yes (W001–W003, pseudonymous) | Contributors' consent (record in app) | Training/test after verification |
| English word list (dwyl/english-words) | `htr/data/public/wordlists/` | words | 370,105 | n/a | n/a | Public domain (Unlicense) | Spelling-preservation metric only |

## 1. Pangram word crops (user-supplied public dataset)

- **Contents:** 4,355 JPEG files, all exactly 146×80 px, 8-bit grayscale. There are 12 folders, one per word of the pangram "the five boxing wizards jump quickly", in lower and upper case. Each folder has 239–438 images.
- **Annotations:** the only label is the folder name. There are no transcription files and no bounding boxes.
- **Label accuracy:** the assistant inspected a random sample of 96 images (8 per class). Many crops cut the word short ("QUICK", "WIZAR", "boxin") or include fragments of neighbouring words, so the folder label is often **not** an exact transcription of the visible ink. Roughly a third of the sample was affected, but that is an estimate, not a human-verified count.
- **Duplicates:** none. All 4,355 MD5 hashes are unique.
- **Writers:** no identifiers. Files are named `1.jpg … N.jpg` per class, and the counts differ between classes, so file numbers cannot link images to a writer.
- **Licence and provenance:** the folder contains no README, licence or source information. Usage permission is therefore unverified.
- **Suitability for TrOCR:** unsuitable for supervised training, for three reasons:
  1. With a 12-word vocabulary, the decoder would learn a 12-word language prior. That is exactly the "autocorrection" failure we must avoid.
  2. Many labels do not match the visible text.
  3. The licence is unknown.
- **Decision:** kept untouched and not used. It could become a closed-vocabulary word test set only after two things: its source and licence are identified, and the labels of the sampled images are verified by a person.

## 2. GNHK — public, line-level training data

- **Source:** the official GNHK page (`goodnotes.com/gnhk`) no longer offers the files. Checked on 2026-11-18, it redirects to the GoodNotes homepage. The files used here come from the Hugging Face re-packaging `radhakrishnadeshpande/gnhk-pagelevel` (3 parquet files, 1.06 GB, CC BY 4.0). It keeps the original GNHK JSON annotations unchanged in an `annotations` column.
- **Contents:** 687 camera-captured pages from four regions: Africa (AF), Asia (AS), Europe (EU) and North America (NA). Each word has a polygon, a transcription, a `line_idx` and a type (handwritten H or printed P).
- **Lines** (`python -m gradewise_htr.gnhk`): each line is rebuilt from its word polygons using the same preprocessing as our own pages: long side 2,200 px, illumination flattening, and a straightened band crop.

  | Split | Pages | Lines |
  |---|---|---|
  | train | 463 | 5,401 |
  | val (10% of train pages, seed 13) | 52 | 474 |
  | test (as packaged) | 172 | 1,906 |

  Dropped lines (whole line removed, never partially transcribed):
  - 1,287 with `%math%`, `%SC%` (scribbled) or `%NA%` (illegible) tokens;
  - 1,116 containing printed words.
- **Spot check:** the assistant compared 8 random line crops with their labels, and all matched. Labels keep the writers' misspellings, for example "Prefferred", "cummulative" and "memtorship".
- **Limitations:**
  - GNHK publishes no writer IDs, so the page is used as the grouping unit. One writer may have pages in both train and test (unknown), which makes GNHK test scores optimistic for unseen writers.
  - The writers are adults writing notes, not students writing exam answers.
- **Attribution:** A. W. C. Lee, J. Chung, M. Lee, "GNHK: A Dataset for English Handwriting in the Wild", ICDAR 2021, CC BY 4.0.

## 3. GradeWise-HW — the contributors' handwriting

| Writer | Documents | Pages | Candidate lines |
|---|---|---|---|
| W001 | 4 | 71 | 2,642 |
| W002 | 4 | 31 | 1,245 |
| W003 | 4 | 44 | 1,850 |
| **Total** | **12** | **146** | **5,737** |

- **Format:** phone captures embedded in PDFs, one JPEG per page, 784–3,840 px on the long side. One PDF also has an OCR text layer, which is ignored. The 12 files are distinct (SHA-256).
- **Content:** college assignments and notes, mainly engineering subjects. They contain:
  - prose;
  - many formulas, circuit diagrams and tables;
  - writers' names and roll numbers on some first pages;
  - ruled and squared notebook paper;
  - shadows and bleed-through from the reverse side.
- **Labels:** none. Uploading PDFs does not create training data. Every line needs a human-verified transcription, entered in the GradeWise app under **Handwriting data**.
- **Segmentation (re-run on 2026-11-19 with the final segmenter):** 5,497 candidate lines (W001 2,506, W002 1,211, W003 1,780), down from 5,737 in the first version.
  - 409 are flagged `faint` (likely bleed-through).
- **First segmentation (2026-11-18):** 5,737 candidate lines.
  - 1,393 were found from ink alone, without text-detector support.
  - 43 are strongly slanted.
  - Lines that are much fainter than the rest of their page (likely bleed-through) are flagged `faint` when drafts are generated.

  The share of candidates annotators reject as "not a text line" will be reported as the segmentation error rate.
- **Privacy:**
  - Writers are W001–W003, and documents are content-hash IDs.
  - The mapping to real file names is only in `htr/data/private/` (gitignored).
  - Lines containing names or roll numbers are flagged `pii` by the annotator and are never exported.
  - A release includes only writers whose consent has been recorded in the app.
- **Known limitation:** three writers is far too few to claim generalisation. Results on them are reported per writer, with leave-one-writer-out testing, and described as a case study.
