# HTR model research and comparison

Last updated: 2026-12-05. The model survey was carried out on 2026-11-18. Each claim there is sourced in `docs/research/reports/Handwriting recognition model selection.md` (§2) and `docs/research/literature-notes.md`. This document summarises it and adds the comparisons measured since.

## 1. Requirements that decide the choice

1. **Verbatim reading.** Grading evidence must be what the student wrote, including mistakes. Recognisers with a strong language model tend to "correct" text.
2. **Runs on the institution's own CPU.** No GPU; student scans should not leave the institution (survey gap G7).
3. **Fine-tunable on a free Colab T4.**
4. **Gives a usable confidence per line**, for review routing.
5. **Open weights and a licence that allows academic use.**

## 2. Candidates (2021–2026)

| Model family | Examples | Why considered | Verdict |
|---|---|---|---|
| Encoder–decoder transformer OCR | **TrOCR** small (62M) / base (334M) | Strong published handwriting results (IAM CER 4.2 / 3.4); open weights; fine-tunes on a T4; token log-probabilities for confidence | **Chosen** (deployed as a cascade) |
| CTC recognisers | PyLaia (CNN-BiLSTM-CTC), HTR-VT (ViT-CTC) | No language model in the decoder, so less auto-correction; very fast | PyLaia kept as an architectural control (not yet trained). HTR-VT weights not reachable, and training from scratch costs about 16 GPU-hours |
| Decoder-only OCR | DTrOCR | Best published IAM CER (2.38) | No public weights: excluded |
| Page-level attention | VAN / DAN | Reads whole pages without line finding | Licence (CeCILL-C), no English handwriting checkpoint |
| Open vision-language models | Qwen3-VL 2B/4B, Florence-2, PaddleOCR-VL, DeepSeek-OCR, GOT-OCR2, dots.ocr, olmOCR | Zero-shot page reading; recent and popular | Too slow for this CPU (*estimate*: a 2B VLM decoding a full page). Published evidence of language-prior rewriting: WildHandBench attributes 63–91% of handwriting errors to language priors; DeepSeek-OCR drops sharply without linguistic context. Zero-shot baseline only |
| Commercial APIs | Gemini 3.x vision, Google Vision, Azure Read, AWS Textract | Strong general OCR | Images leave the institution; free-tier terms allow human review. Gemini vision kept as a **labelled baseline** (`TRANSCRIPTION_ENGINE=gemini-vision`), never the default |

## 3. Fair comparison: same crops, same scoring

All rows below were scored on **identical line crops**, with the same normalisation and bootstrap, and chosen on validation only (`htr/results/*.metrics.json`).

| Model | Params | GNHK test strict CER | CVL test strict CER | CPU s/line (batch 8) |
|---|---|---|---|---|
| TrOCR-small, pretrained | 62M | 36.1% | 14.0% | 0.42 |
| TrOCR-base, pretrained | 334M | 31.8% | 12.5% | 2.67 |
| TrOCR-small, fine-tuned on GNHK (E1-GPU) | 62M | 14.2% | 16.0% | 0.42 |
| TrOCR-small, 16 epochs (E3) | 62M | 15.2% (val 12.1% vs 12.6% for E1) | — | 0.42 |
| TrOCR-base, fine-tuned on GNHK (E4) | 334M | 13.2% | 14.5% | 2.67 |
| WiSE-FT small, α 0.75 | 62M | 14.1% | 13.5% | 0.42 |
| WiSE-FT base, α 0.75 | 334M | 12.1% | 11.7% | 2.67 |
| **Deployed cascade (WiSE small → WiSE base at 0.8)** | 62M + 334M | **11.9%** | **11.9%** | about 2.4 (*estimate*: 0.42 + 75% × 2.67) |
| TrOCR-small E1 (CPU run), int8 quantised | 62M | 29.3% (vs 18.6% unquantised: +10.7 points) | — | faster |

Other measured design choices:
- Beam search (width 4) is no better than greedy (13.23% vs 13.20% val CER) and 50% slower.
- Crop cleaning helps on ground-truth crops but hurts full pages (16.8% → 17.7%).

## 4. Diagnosis of the regression

The regression is diagnosed in `docs/HTR_AND_EXTRACTION_IMPROVEMENTS.md` §1. In short, fine-tuning on GNHK caused forgetting of IAM-like handwriting, and WiSE-FT recovers it without retraining.

## 5. Decision

**Recommendation: keep the TrOCR-based cascade. Do not replace it now.**

- Among the models we could run and score fairly, it is the most accurate on both test sets.
- It meets the CPU and privacy requirements. No measured alternative is better on identical crops.
- The open VLMs could not be measured on this hardware. The published evidence on language-prior rewriting argues against them for verbatim grading evidence.
- The biggest remaining errors are not in the recogniser's architecture:
  - About 43% of page error comes from line finding.
  - The models have never been trained on the project's own writers (E2 is blocked on verified lines).
  - Confidence calibration does not transfer to a new handwriting source.

The project brief requires approval before the production model is replaced. Since no replacement is recommended, nothing was replaced.

## 6. What would change this decision

| Evidence | Action |
|---|---|
| E2 (fine-tune on ≥ 300 verified lines per writer) does not beat the cascade on held-out contributor writers | Train the PyLaia CTC control on the same data, to test whether the TrOCR decoder's language model is the problem |
| A GPU host becomes available | Measure Qwen3-VL-2B zero-shot and QLoRA on the same crops and contributor writers |
| Teachers need Hindi, Marathi or Gujarati answers read | A separate Indic recogniser (`docs/MULTILINGUAL_SUPPORT.md` §5); TrOCR's English tokenizer cannot output those scripts |
