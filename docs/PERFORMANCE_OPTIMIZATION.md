# Performance optimisation

Last updated: 2026-12-05. Hardware for every number: the development laptop (AMD Ryzen 7 5700U, 8 cores / 16 threads, no GPU, PyTorch 2.9.1 CPU). Numbers are measured unless marked *estimate*.

## 0. Root cause of "two papers took about 30 minutes"

Measured on the two real papers at the start of the sprint (job logs):

| Paper | Pages | Lines | Handwriting reading | Whole job | Attempts |
|---|---|---|---|---|---|
| W003 | 15 | 536 | 1,482 s (about 99 s per page) | 24.9 min | 1 |
| W001 | 14 | 404 | 2,174 s | **72 min** | **3** |

1. **Handwriting reading on a laptop CPU is about 99% of the time.** At roughly 1.5 minutes per page, a 15-page paper needs about 25 minutes. Grading took seconds.
2. **Two papers were sent to the reader at once, but it reads one at a time.** The second paper's request timeout started counting while it was still waiting behind the first. It timed out and was retried, and each retry read the paper again from page 1, so W001 needed 3 attempts and 72 minutes.

**Fixed in this sprint (reliability, not raw speed):**
- The worker sends one paper at a time to the reader.
- The timeout scales with the page count (5 minutes per page) and only runs while the paper is being read.
- The reader stops reading a paper whose request was abandoned.
- The batch view shows the page being read.

**Expected now:** no failed attempts. Reading time stays about 1.5 minutes per page on this CPU, so the two papers (29 pages) need roughly 40–50 minutes of reading in total (*estimate*: §1 measured 86 s per page on two W001 pages). The fixed pipeline was not re-timed on the full 29 pages in this sprint. Making reading itself faster needs one of the trade-offs in §4.

## 1. Where the time goes (profiled)

`htr/scripts/bench_pipeline_speed.py` times each stage of the deployed reading pipeline on real pages (writer W001, document `Da88efde7c2`, 2 notebook pages, 48 lines). Raw output: `htr/results/speed/bench-Da88efde7c2.json`.

| Stage | Page 1 (21 lines) | Page 2 (27 lines) | Share of reading time |
|---|---|---|---|
| Line finding (segmentation) | 5.4 s | 4.4 s | 6% |
| Fast model (TrOCR-small, every line) | 9.8 s | 13.6 s | 14% |
| Main model (TrOCR-base, lines the fast model was unsure about) | 62.4 s (19 lines) | 76.7 s (26 lines) | **81%** |

- **The bottleneck is the main model re-reading lines.** On this writer the fast model was confident about only 3 of 48 lines, so 94% of lines were read twice. On GNHK test pages the main model re-reads 75% of lines (`e2e-test60__deployed-cascade.json`).
- **Grading is not the bottleneck.** A Gemini grading call takes seconds per group of six questions, against minutes of handwriting reading per paper. Parallel grading calls would also hit free-tier rate limits sooner, so they were not added.
- **Database work is negligible** next to recognition (single-document reads and upserts per paper).

## 2. Safe tuning (no change to any output)

Every setting below produced **identical text on all 93 lines** tested (`safe: true`), so none of them can change accuracy.

| Torch threads | Batch | Fast model s/line | Main model s/line | Total |
|---|---|---|---|---|
| 8 | 1 | 0.66 | 3.72 | 198.6 s |
| **8** | **8** | **0.42** | **2.67** | **140.2 s** |
| 8 | 16 | 0.44 | 2.79 | 146.6 s |
| 8 | 32 | 0.46 | 3.03 | 158.8 s |
| 4 | 8 | 0.61 | 3.97 | 207.7 s |
| 16 | 8 | 0.51 | 3.18 | 167.6 s |

**Result: the deployed setting (8 threads, batch 8) is already the fastest.** It is 29% faster than batch 1. More threads than physical cores and larger batches are slower on this CPU. No safe setting was left to gain from, so nothing was changed.

## 3. What was changed in this sprint

| Change | Why | Effect |
|---|---|---|
| **Page-by-page reading progress.** htr-service reports pages read per request (`GET /v1/progress/{id}`). The worker polls it every 5 s and stores it on the paper; the batch view shows "Reading handwriting: page X of N" or "Waiting for another paper". | Papers sat at 0% for minutes and looked stuck. | Perceived responsiveness. Reading time itself is unchanged. |
| **One paper at a time from the worker; timeout per page; reader stops when a request is abandoned** (§0). | The reader already used one lock, so parallel requests only queued, timed out and re-read from page 1. | Removes the failed attempts that made W001 take 72 min. |
| **Teacher text correction re-grades one question only** (`PUT /api/evaluations/:id/answer-text`). | Re-running a whole paper for one misread answer would re-read every page (minutes). | One grading call per run instead of a full reprocess. |

## 4. What would make reading faster, and what it costs

These change outputs, so each needs an accuracy measurement and the project owner's decision. None was applied.

| Option | Expected gain | Cost / risk | Status |
|---|---|---|---|
| **Raise the cascade's trust in the fast model** (lower threshold than 0.8) | Fewer main-model re-reads (see table below); each line kept from the fast model costs 0.42 s instead of 0.42 + 2.67 s | Slightly higher CER. The fast model alone is 12.1% on GNHK val. | Decision for the owner |
| **int8 dynamic quantisation** | about 2× (*estimate*) | **Measured +10.7 CER points** on GNHK test | Rejected |
| **ONNX Runtime export of TrOCR-base** | Unknown on this CPU | Must re-measure CER; adds a second inference path | Not tried |
| **GPU host** | Large (TrOCR-base on a T4 reads a line in well under a second; *estimate*) | Hosting cost | Deployment decision |

**Cascade threshold on validation** (already measured; `htr/results/*-val__cascade-t*.metrics.json`):

| Threshold | GNHK val strict CER | CVL val content CER | Lines re-read by the main model (GNHK val / CVL val) |
|---|---|---|---|
| 0.6 | 9.86% | 8.69% | 43% / 34% |
| 0.7 | 9.72% | 8.50% | 51% / 47% |
| **0.8 (deployed)** | **9.49%** | **8.46%** | **66% / 66%** |
| 0.9 | 9.35% | 8.28% | 85% / 88% |

Going from 0.8 to 0.6 re-reads about a third fewer lines for +0.37 CER points on GNHK val and +0.23 on CVL val. Both differences are small next to the confidence intervals of these sets (about ±3 points on GNHK val), but they point the same way. On writer W001 the fast model is unsure about almost every line, so the saving there would be smaller than on GNHK.

## 5. Grading calls: one question per call vs six

`server/scripts/eval-grading.ts batching` grades the stored readings of real papers one question per call and six per call (production), and repeats six per call to measure how much marks move between identical requests. Results are in `docs/TESTING_AND_BENCHMARKS.md` §4. The owner decides on the setting from those numbers; until then production keeps six per call (`GRADING_QUESTIONS_PER_CALL=6`).

## 6. Reproduce

```powershell
cd htr; .venv\Scripts\python.exe scripts\bench_pipeline_speed.py data\work\custom\Da88efde7c2 --pages 2 --out results\speed\bench.json
```

## 7. Speed sprint, 2026-12-05

**Re-run of the real two-paper benchmark** (`server/scripts/bench-papers.ts`, report `htr/results/speed/papers-2026-12-04T19-00-54.json`, laptop CPU, fixed pipeline):

| Paper | Pages | Lines | Reading attempts | Reading time | s per line |
|---|---|---|---|---|---|
| W003 (B) | 15 | 536 | 1 | 1,443 s | 2.69 |
| W001 (A) | 14 | 404 | 1 | 827 s (read after B) | 2.05 |
| **Both** | 29 | 940 | 1 each | **2,271 s (37.8 min)** | 2.42 |

- No re-reads any more (before the fix: 72 min, 3 attempts). Reading speed itself is unchanged (about 0.41 lines/s).
- Grading then failed on both papers: Gemini returned 503/504 for about 11 minutes and the 4 job attempts ran out. The stored readings are kept, so a retry does not re-read.
- Projection for 15 such papers on this laptop: about 7,000 lines, roughly 4.8 hours. The CPU cannot reach 5 minutes.

**Colab T4 (free), exact deployed weights.** The notebook `gradewise_htr_speed_bench.ipynb` is in the owner's Drive; the scripts are `htr/scripts/colab_speed_setup.sh` and `htr/scripts/bench_gpu.py`. Raw results: `MyDrive/gradewise_htr/results/speed/gpu-bench.jsonl`. Only public GNHK test data was used.

The rebuilt WiSE-FT weights are identical to `models/current` and `models/small` in every weight used for reading; only the unused ViT pooler differs (Transformers re-creates it randomly on every load). The GNHK test parquet and all 1,906 line crops are byte-identical to the laptop copies.

| Setting (T4) | Lines/s | GNHK test CER | Identical to laptop output |
|---|---|---|---|
| Cascade, fp32, batch 8 (production settings) | 8.9 | 11.94% | **100%** of 1,906 lines |
| Cascade, fp16, batch 16 | **24.9** | 11.89% | 98.5% |
| Cascade, fp16, batch 16, threshold 0.6 | 33.0 | 12.19% | 90.2% |

- **Batch sweep, 256 lines.**
  - Small model: about 40 lines/s in fp32 (flat from batch 16) and 87 lines/s in fp16 at batch 64.
  - Base model: 6–8 lines/s in fp32 whatever the batch size, so the T4 is compute-bound in fp32.
  - Base model in fp16: 25 lines/s at batch 8–16, then slower at larger batches.
  - Peak GPU memory: at most 2.9 GB.
  - CER stayed within ±0.1 points across all settings.
**Whole pages on the T4** (60 GNHK test pages, 823 predicted lines; line finding on Colab's 2 vCPUs):

| Setting | Total | Pages/min | Line finding | Reading | Page CER |
|---|---|---|---|---|---|
| fp32, batch 8, one page at a time (production settings) | 453.6 s | 7.9 | 318 s (5.3 s/page) | 117 s (7.0 lines/s) | 16.8% (matches the laptop) |
| fp16, batch 16, line finding ahead in a pool | 355.6 s | 10.1 | 299 s (5.0 s/page) | 39.7 s (20.8 lines/s) | 16.8% |

Once reading is on a GPU, **line finding is the bottleneck**.

**Line finding, profiled** (`bench_gpu.py pdf` / `segment`; raw rows in `htr/results/speed/laptop-bench.jsonl` and the Colab `gpu-bench.jsonl`):

| Where | Setting | s per page | Note |
|---|---|---|---|
| Laptop, 2 real PDFs | PDF → page images | 0.10–0.13 | negligible |
| Laptop, 16 real pages | 1 process | 4.06 | text detector 38% of it |
| Laptop | 2 processes (default threads) | 2.58 | same 489 lines |
| Laptop | 4 processes × 4 threads | **2.05** | same 489 lines; 2.0× faster |
| Laptop | 8 processes × 2 threads | 2.03 | no further gain |
| Colab (2 vCPU), 60 GNHK pages | detector on CPU | 4.46 | detector 2.36 s (53%) |
| Colab (2 vCPU), 60 GNHK pages | detector on the T4 (onnxruntime-gpu) | **1.65** | detector 0.35 s; line boxes identical to the CPU detector on all 60 pages (823 lines each). Measured in a benchmark script only: htr-service has no setting for this yet |

**New opt-in settings in htr-service** (defaults unchanged, so production output is unchanged):

| Variable | Default | Effect | Verified |
|---|---|---|---|
| `HTR_HALF=1` | off | fp16 reading on a CUDA GPU; ignored (with a warning) on CPU or with int8 | GNHK test CER 11.94% → 11.89%; 98.5% of lines identical |
| `HTR_BATCH_SIZE` | 8 | lines per batch; 16 is best for fp16 on a T4 | batch sweep 1–64 |
| `HTR_SEGMENT_WORKERS` | 1 | finds the lines of later pages in N processes, sharing the cores, while this process reads | `tests/test_speed_settings.py` (identical lines). A real 3-page paper read through the service code gave an identical transcript (77 lines) with 1 and 3 workers. On the CPU-only laptop it was **not faster** (236 s vs 265 s, other jobs running): the processes compete with reading for the cores. Use it on GPU hosts only. |

**Can 15 papers be read in under 5 minutes?** (*estimates* from the measured rates above; reading only, grading excluded because it depends on the AI provider's rate limits)

| Scenario | Reading, T4 fp16 | Line finding, 4 processes on an 8-core CPU | Reading time |
|---|---|---|---|
| 15 papers × 4 pages (about 60 pages, 1,950 lines) | 80–95 s | about 125 s | about 2–2.5 min: **under 5 min** |
| 15 papers × 14–15 pages like W001/W003 (about 217 pages, 7,000 lines) | 280–335 s | about 445 s | about 7.5 min: **over 5 min** |
| Same 15 long papers on the laptop CPU only | about 4.8 h | | **far over** |

The reading range allows for real papers sending more lines to the main model than GNHK (65%). Line finding and reading overlap with `HTR_SEGMENT_WORKERS`, so the total is close to the larger of the two.

**Conclusion.**
- The 5-minute target is **not reachable on the laptop CPU**: reading is 2.4 s per line there, whatever the settings.
- It **is reachable for typical-length papers on one T4-class GPU** with `HTR_HALF=1 HTR_BATCH_SIZE=16 HTR_SEGMENT_WORKERS=4`, by estimate.
- It is **not reachable for 15 papers of 14–15 pages**: about 7.5 minutes by estimate.
  - Closing that gap needs the text detector on the GPU as well, or a stronger GPU. On Colab the GPU detector cut line finding from 4.46 to 1.65 s/page with identical lines (60 pages). Wiring it into htr-service (an `onnxruntime-gpu` install plus a setting) is a small, not-yet-done change.
  - The owner could also lower the cascade threshold (0.6: 33 lines/s, +0.3 CER points).
- None of this was measured end to end through the application on a GPU host. The project has no GPU host, and student scans must not go to Colab.
- **Recommended next step:** run htr-service on a machine with an NVIDIA GPU, for example a college lab PC, with the three settings above, and re-run `server/scripts/bench-papers.ts` there.

## 8. Faster grading: calls sent together (2026-12-05)

**Problem.** For each paper, grading made its Gemini calls one after another. A 15-question paper sends 3 groups of 6 questions × 2 runs = 6 calls, and one call takes about 7–8 s, so grading alone took about 45 s per paper.

**Change.** `gradeAnswers` now sends all of a paper's (question group, run) calls together, at most `GRADING_CONCURRENCY` at a time (default 6).
- The calls still pass through the existing per-minute rate limiter (`AI_REQUESTS_PER_MINUTE`, default 10), so the quota is never exceeded.
- Results are collected by position, so marks, evidence and review routing are exactly what the sequential order produced.
- After a transient failure (for example quota), no new calls start; the error is re-thrown and the job retries as before.
- `GRADING_CONCURRENCY=1` restores the old behaviour.

**Measured** with the real Gemini key, on a made-up 2-question test (no student data), 2 runs each = 4 calls:

| Setting | Time | Marks |
|---|---|---|
| One call after another (`GRADING_CONCURRENCY=1`) | 30.5 s | [3, 3], [3, 3] |
| Together (`GRADING_CONCURRENCY=4`) | 14.4 s (one Gemini "unavailable" error was retried inside it) | identical |

**Tests:** `tests/pipeline.unit.test.ts` has two new tests:
- concurrent and sequential grading give identical marks and routing, with at most N calls in flight;
- no new calls start after a failure.

**Limit.** With many papers, the per-minute quota is the ceiling: 10 requests/minute allows about 1.7 fifteen-question papers per minute. A paid key with a higher quota can raise `AI_REQUESTS_PER_MINUTE`.

## 9. Lower cascade threshold on the laptop: measured, not adopted (2026-12-05)

Same real 3-page paper (77 lines), laptop CPU, one run each:

| `HTR_CASCADE_THRESHOLD` | Lines re-read by the large model | Time | Lines whose text changed |
|---|---|---|---|
| 0.8 (default) | 50 | 237.4 s | — |
| 0.6 | 43 | 225.3 s (5% faster) | 7 of 77 |

Most lines on real student papers fall below both thresholds, so 0.6 saves little time here and changes 7 readings. **0.8 stays the default.** On a laptop CPU, reading speed is limited by the large model (about 3.5 s per line); the remedy is a GPU (§7), not a setting.

**New setting `HTR_DETECTOR_GPU=1`** (htr-service, default off): runs the text detector on a CUDA GPU. Needs `onnxruntime-gpu` installed instead of `onnxruntime`. On Colab it cut line finding from 4.46 to 1.65 s/page, with identical line boxes on 60 pages. A test checks that without a GPU it falls back to the CPU and finds identical lines. It has not been run through the service on a GPU machine.

**Recommended GPU host settings:** `HTR_HALF=1 HTR_BATCH_SIZE=16 HTR_SEGMENT_WORKERS=4 HTR_DETECTOR_GPU=1`.
