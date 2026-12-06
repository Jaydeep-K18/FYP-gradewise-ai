# Testing and benchmarks

Last updated: 2026-12-05. Every result below was produced by a script in this repository; raw outputs are under `htr/results/` (gitignored: it contains data derived from contributor handwriting).

## 1. Automated tests (run 2026-12-05)

| Suite | Command | Result |
|---|---|---|
| Typecheck (shared, server, client) | `npm run typecheck` | clean |
| Server: unit + API integration (Vitest, in-memory MongoDB) | `npm run test -w server` | **102 passed** (incl. concurrent grading, answers written out of order, numbered MCQ runs and one-letter evidence quotes, 2026-12-06) |
| Client (Vitest + Testing Library) | `npm run test -w client` | **56 passed** |
| HTR package (pytest), incl. `test_speed_settings.py` (parallel line finding and the GPU-detector setting give identical lines) | `cd htr; .venv\Scripts\python.exe -m pytest tests` | **29 passed** |

Run pytest on the `tests` folder. A bare `pytest` also collects duplicate test modules outside it and fails at collection.

**Added this sprint:**
- Answer location by copied question text, headings and partly read numbers (7 tests on a fixture of 6 real questions).
- Routing:
  - marks resting on a doubtful line require review;
  - an answer with a doubtful line is never routine;
  - messages for located answers.
- Hindi, Marathi and Gujarati evidence-quote matching, including दान vs दिन.
- CSV starts with a UTF-8 BOM.
- htr-service reports pages read while a paper is open; the worker hands progress on.
- **Teacher correction of an answer's text** (integration test):
  - refused after a decision and for blank text;
  - only that question is re-graded, with the teacher's text;
  - the recogniser's reading is kept across repeated corrections;
  - each correction is audited;
  - the other questions are untouched.
- **The correction box on the review screen** (client component tests, 3).

## 2. Handwriting recognition benchmarks

| Benchmark | Script | Headline | Where |
|---|---|---|---|
| Line-level CER/WER, every model on identical crops (GNHK test 1,906 lines; CVL test 566 lines, 283 unseen writers) | `python -m gradewise_htr.evaluate` | Deployed cascade 11.9% / 11.9% strict CER | `HTR_MODEL_RESEARCH_AND_COMPARISON.md` §3 |
| WiSE-FT α curve on validation | `python -m gradewise_htr.select_wise` | α 0.75 chosen on validation | `HTR_AND_EXTRACTION_IMPROVEMENTS.md` §1 |
| Full pages incl. line finding (60 GNHK test pages) | `python -m gradewise_htr.eval_pipeline` | 16.8% CER end to end vs 9.6% on GT crops of the same lines | same, §3 |
| Confidence: confident-but-wrong rate, calibration on unseen writers | `scripts/analyse_confidence.py` | 2.2% / 0.8% of unflagged lines badly wrong; ECE 0.066 (GNHK) vs 0.213 (CVL) | same, §4 |
| Speed by stage and by threads/batch | `scripts/bench_pipeline_speed.py` | Main model = 81% of reading time; 8 threads × batch 8 already fastest | `PERFORMANCE_OPTIMIZATION.md` |
| Real papers through the app (2 papers, 29 pages, 940 lines, laptop) | `server/scripts/bench-papers.ts` | 37.8 min reading, one attempt each (2.42 s/line) | `PERFORMANCE_OPTIMIZATION.md` §7 |
| GPU reading, batch sweep and cascade (Colab T4, public GNHK only) | `scripts/bench_gpu.py lines / cascade / pages` | fp32 identical to the laptop on 1,906/1,906 lines; fp16 24.9 lines/s at 11.89% CER | same, §7 |
| PDF rendering and parallel line finding | `scripts/bench_gpu.py pdf / segment` | 0.1 s/page to render; line finding 4.06 → 2.05 s/page with 4 processes | same, §7 |
| **Own students (W001–W003), per writer** | `python -m gradewise_htr.evaluate` on a verified release | **Not run: 0 of 5,497 lines verified yet** | — |

## 3. Answer location on real papers

`associate` (in `server/src/pipeline/htr.ts`) was run on the stored readings of two real 20-question papers, comparing the method committed before this sprint with the new one.
- W001: answers located went from 10 to 20 of 20.
- W003: from 5 to 20 of 20.
- Unassigned lines dropped from 32 to 2 and from 110 to 4.

These are development papers, not held out. Details: `HTR_AND_EXTRACTION_IMPROVEMENTS.md` §5.

## 4. Grading: one question per call vs six per call

**Why.** The survey (Kortemeyer et al. 2024) reports bookkeeping errors when long rubrics are graded in one call. Production grades six questions per Gemini call.

**Method.**
- `server/scripts/eval-grading.ts batching` took the stored readings of the two real papers (W001 and W003).
- It sent every answer production would send (14 answers: 10 + 4) three times:
  - one question per call;
  - six per call;
  - six per call again.
- Settings: temperature 0, one run each, the same models and prompt `grade-v1`.
- Report: `htr/results/grading/batching-2026-12-04T18-31-13.json`.

| Comparison | Same total marks | Mean abs. difference | Max difference | Same marks per criterion | Total marks (of 70) |
|---|---|---|---|---|---|
| Six vs six again (noise floor) | 14 / 14 | 0 | 0 | 42 / 42 | 59 vs 59 |
| **One vs six** | **10 / 14** | **0.29** | **1 mark** (of 5) | **36 / 42** | **61 vs 59** |

| | One per call | Six per call | Six again |
|---|---|---|---|
| Evidence quotes found in the answer | **76 / 77 (99%)** | 66 / 72 (92%) | 69 / 73 (95%) |
| Failed (invalid output) | 0 | 0 | 0 |
| Grading calls for these 14 answers | 14 | 3 | 3 |
| Wall time (includes waits for Gemini 503 errors during the one-per-call run) | 236 s | 64 s | 37 s |

**Findings.**
- **At temperature 0, six per call is fully repeatable**, so the differences come from batching, not from randomness.
- **One per call changed the total on 4 of 14 answers**, each by one mark, in both directions (3 up, 1 down).
  - Without teacher marks we cannot say which is more accurate.
- **One per call produced fewer unverifiable quotes** (1 vs 6 and 4).
  - Every unverifiable quote in every condition came from one badly misread answer (W003 Q10).
  - None was copied from another question's answer, so this is not cross-question mix-up. The model "tidied" garbled text more often when grading six at once.
- **Cost.** One per call means about 5–6× more API calls: 40 instead of 8 per 20-question paper at 2 runs. On the free tier that hits rate limits sooner, and per-paper grading time grows from seconds to about a minute.

**Limits.**
- 14 answers from 2 papers, all routed to required review because of doubtful readings. This is a small, hard sample.
- The decision belongs to the project owner (survey item 6). Production still uses six per call. Teacher-typed corrections already use one per call.

## 5. Grading: typed Hindi, Marathi, Gujarati answers

25 constructed answers (not student work), graded against English rubrics.
- **25 / 25 got the intended marks.**
- 19 / 19 got the same marks as the English version of the same content.
- 37 / 37 evidence quotes were found verbatim in the answer's own script.

Details and limits: `MULTILINGUAL_SUPPORT.md` §3.

## 6. Not tested (and why)

- **Agreement with teacher marks, and accuracy per review level:** not built, by the owner's decision (2026-12-04).
- **CER on the project's own students:** blocked on line verification.
- **WiSE-FT seed repeats:** deferred by the owner.
- **Live browser click-through of the new correction box:** not recorded (signing in to the local test account needs its password, which is not read by the assistant). Instead:
  - the API is covered by an integration test;
  - the component by three Testing Library tests: hidden after a decision; blank text refused without a request; the recogniser's reading pre-filled; the corrected text sent with PUT; the editor closes after saving.

## 7. Reproduce

```powershell
npm run typecheck
```
```powershell
npm test
```
```powershell
cd htr; .venv\Scripts\python.exe -m pytest tests
```
```powershell
cd htr; .venv\Scripts\python.exe scripts\analyse_confidence.py results\gnhk-test__deployed-cascade.predictions.jsonl results\cvl-test__deployed-cascade.predictions.jsonl
```
```powershell
cd server; npx tsx scripts/eval-grading.ts multilingual
```
```powershell
cd server; npx tsx scripts/eval-grading.ts batching <submissionId> <submissionId>
```
