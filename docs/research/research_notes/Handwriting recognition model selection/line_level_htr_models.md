# Dedicated (non-LLM) line-level handwritten text recognition models for fine-tuning on student exam answer sheets

Researched 2026-11-18. Evidence labels: **[A]** = author-reported, **[I]** = independent/third-party evaluation, **[M]** = my own assessment, **[NV]** = not verified (page not opened or page did not state it). Every number below was read on a page I opened unless marked [NV]. Many fetches returned a small-model summary of the page rather than raw text, so exact digits should be re-checked against the primary page before they go into the thesis.

## 1. Microsoft TrOCR: checkpoints, size, IAM protocol, licence, input size, decoding

### Takeaway
TrOCR (small/base/large-handwritten) is the most mature, best-documented option (HF Transformers, notebooks, ONNX, Transformers.js). Its published 2.89-4.22 cased CER on IAM is author-reported on the Aachen split with synthetic pre-training, and it is a single-line model with 384x384 input and autoregressive wordpiece decoding. Licence is clearly stated only for `trocr-base-handwritten` (MIT on HF); the others carry no licence field on HF.

### Cited Findings
- Paper: arXiv 2109.10282, "TrOCR: Transformer-based OCR with Pre-trained Models", Li et al., AAAI 2023; arXiv v5 6 Sep 2022. Encoder is an image Transformer (BEiT/DeiT init), decoder a text Transformer (RoBERTa/MiniLM init), generating wordpiece (BPE/SentencePiece) tokens, no external LM. [arXiv abs](https://arxiv.org/abs/2109.10282); details from [ar5iv HTML](https://ar5iv.labs.arxiv.org/html/2109.10282)
- Sizes (paper): SMALL 62M (DeiT-small enc 12L/384d + MiniLM dec 6L/256d), BASE 334M (BEiT-base enc + RoBERTa-large last 12 layers, 1024d), LARGE 558M (BEiT-large 24L enc + RoBERTa-large 12L dec). [ar5iv](https://ar5iv.labs.arxiv.org/html/2109.10282); params also in the [official unilm README table](https://github.com/microsoft/unilm/tree/master/trocr) (62M/334M/558M)
- HF `trocr-base-handwritten` card shows "0.3B params" F32 and licence MIT, "fine-tuned on IAM", "use the raw model for OCR on single text-line images". [HF card](https://huggingface.co/microsoft/trocr-base-handwritten)
- Other re-implementations cite TrOCR-base as 385M (HTR-VT paper and HTR-ConvText tables), conflicting with the 334M in the TrOCR paper; I did not resolve which is right. [HTR-VT](https://arxiv.org/html/2409.08573v1), [HTR-ConvText](https://arxiv.org/html/2512.05021v1)
- HF hub microsoft/trocr* repos (all created 2022-03-02 except str 2022-09-08): handwritten small/base/large, printed small/base/large, stage1 small/base/large, str base/large. Only `trocr-base-handwritten` has `license:mit`; the rest list no licence tag. Monthly-style download counts: small-handwritten 255,667; base-handwritten 133,123; large-handwritten 59,795; base-stage1 17,171; large-stage1 686; small-stage1 7,152. [HF API listing](https://huggingface.co/api/models?author=microsoft&search=trocr)
- `small-handwritten` and `large-handwritten` repos list only `pytorch_model.bin` (no safetensors, last modified 2024-05-27). [small](https://huggingface.co/api/models/microsoft/trocr-small-handwritten), [large](https://huggingface.co/api/models/microsoft/trocr-large-handwritten). `base-stage1` has both safetensors and bin. [stage1 API](https://huggingface.co/api/models/microsoft/trocr-base-stage1)
- Licence of the code repo: the unilm repo root LICENSE is the MIT licence (Microsoft copyright); the TrOCR README only says "licensed under the license found in the LICENSE file", and portions are based on fairseq. [LICENSE](https://raw.githubusercontent.com/microsoft/unilm/master/LICENSE), [README](https://github.com/microsoft/unilm/tree/master/trocr)
- Reported IAM test CER [A]: SMALL 4.22, BASE 3.42, LARGE 2.89, all "Synthetic + IAM" training data, no external LM. Protocol: Aachen partition (6,161 train lines/747 forms; 966 val/115 forms; 2,915 test/336 forms), case-sensitive CER, beam size 10. [ar5iv](https://ar5iv.labs.arxiv.org/html/2109.10282)
- Pre-training: stage 1 on 684M synthetic printed lines; stage 2 handwritten on 17.9M lines synthesized with 5,427 handwritten fonts (incl. IIIT-HWS); fine-tuning batch 2048, lr 5e-5; pre-training on 32 V100 (32GB), fine-tuning on 8 V100. [ar5iv](https://ar5iv.labs.arxiv.org/html/2109.10282)
- Input: image resized to 384x384, 16x16 patches. [ar5iv](https://ar5iv.labs.arxiv.org/html/2109.10282) Text detection out of scope; evaluated on cropped lines. Paper also says the external LM "will result in a significant reduction" for other systems on IAM, while TrOCR has none. [ar5iv](https://ar5iv.labs.arxiv.org/html/2109.10282)
- Model is single-line only. HF card says "single text-line images"; the Spanish TrOCR paper states "If you add multi-line text images, the model may hallucinate." [HF card](https://huggingface.co/microsoft/trocr-base-handwritten), [Spanish TrOCR 2407.06950](https://arxiv.org/html/2407.06950)
- Independent-ish figure [I, weaker]: HTR-ConvText's comparison table lists "TrOCR (re-implemented by LAM)" at IAM CER 7.3 / WER 37.5 with 385M params, versus 3.4 in the TrOCR paper. The protocol of that number is not given on the page I read. [HTR-ConvText](https://arxiv.org/html/2512.05021v1)
- Autocorrection/hallucination evidence is thin. What exists: (a) a TrOCR-base study on synthetic lacunae in IAM lines notes language models "can propose readings the page image does not support" and TrOCR trained on clean lines restored only 157/2,800 whited-out characters (5.6%), i.e. it was not strongly "filling in" unseen gaps in that setup [I, 2407.00250](https://arxiv.org/html/2407.00250v1); (b) the 2026 Tigrinya adaptation paper reports zero-shot handwritten TrOCR on a new script with CER >130% from insertions [snippet only, paper not opened] ([search result](https://arxiv.org/pdf/2604.20813)); (c) multi-line input hallucination (above). I found **no paper that measures verbatim fidelity on misspelled/non-word student text**.
- HF docs example: IAM line ground truth `industry, ' Mr. Brown commented icily. ' Let us have a` was decoded as `industry, " Mr. Brown ... " Let us have a`, i.e. quote characters normalised by the model in the library's own example. Small observation, one sample, but shows output is not guaranteed character-verbatim. [HF docs](https://huggingface.co/docs/transformers/model_doc/trocr)
- Generalization: no study found of IAM-fine-tuned TrOCR on GNHK/CVL/real notes. The one multi-dataset cross-domain study (below) did NOT fine-tune TrOCR, only ran it zero-shot in an appendix where it "performed poorly". [HTR-OOD 2411.17332](https://arxiv.org/html/2411.17332)
- Adaptation data, from a non-TrOCR transformer (own 33M/100M seq2seq models, not TrOCR): fine-tuning gives ~10% relative CER gain at 16 lines and up to ~40% at 256 lines (autoregressive); CTC models gave ~25% (16 lines) and ~50% (256 lines) in the companion paper. Decoder prior can memorise the fine-tuning lines when transcription style is already known; for unseen styles the decoder matters most below 32 lines. [Kohut & Hradis 2503.19546](https://arxiv.org/html/2503.19546v1), [2302.06308 abstract](https://arxiv.org/abs/2302.06308)
- A TrOCR-base fine-tune on 3,603 historical Latin lines (Gwalther) reached CER 1.86-1.93 on one A100 40GB in ~1 h per model; no data-size ablation. [Meoded 2508.11499](https://arxiv.org/html/2508.11499v1)
- Spanish TrOCR: 2M synthetic lines, single A100 80GB, 2 epochs; out-of-sample XFUND CER large 0.0632 / base 0.0732 / small 0.1059. [2407.06950](https://arxiv.org/html/2407.06950)

### Inferences
- [M] IAM-style CER 2.9-4.2 will not transfer to exam-sheet handwriting; the only cross-dataset evidence for any HTR (not TrOCR) shows 28-49% CER OOD from IAM-sized training. Plan to fine-tune on teacher-labelled exam lines.
- [M] Because the decoder is a pretrained English LM and training text is mostly well-spelled prose, risk of silently "correcting" student misspellings is plausible but unmeasured. Must be tested directly (build a small misspelling/non-word line test set; compare CER on those words against a CTC model).
- [M] For long lines, 384x384 squashing of a wide line (aspect ratio ~10:1 or more) loses resolution; IAM lines are typically wide, so this is handled in training, but exam lines with large writing or long text may need splitting. No source found quantifying the effect.

### Gaps
- Exact IAM CER per HF checkpoint when evaluated with the HF pipeline (the Niels Rogge notebook exists but I did not open its output).
- Licence field for small/large handwritten and stage1 checkpoints on HF (unstated; code repo MIT).
- Direct experiments of TrOCR autocorrection of misspellings; TrOCR on GNHK/CVL numbers (none found).

## 2. CTC-based models: PyLaia, Kraken, Puigcerver, HTR-VT, Flor, others

### Takeaway
Teklia's `pylaia-iam` (MIT) is the only ready-to-use English-IAM CTC checkpoint I verified, but its CER is 8.44% (7.50% with LM), far from TrOCR's headline numbers (protocol caveats apply). HTR-VT and HTR-ConvText give ~4.0-4.7% IAM CER from scratch with public code, but checkpoint availability is only partly verified. Kraken has no English handwriting model of note except a new multilingual PP-OCRv6 model (CER 8.18% on a non-standard English split).

### Cited Findings
- **PyLaia `Teklia/pylaia-iam`**: MIT; PyTorch; trained on RWTH split of IAM (6,482 train / 976 val / 2,915 test lines); lines resized to height 128 px; test CER 8.44 / WER 24.51 without LM, 7.50 / 20.98 with 6-gram character LM trained on IAM train text; parameter count not stated; model card says "modern documents", English. [HF card](https://huggingface.co/Teklia/pylaia-iam)
- Architecture (paper): 4 conv blocks (12/24/48/48 maps, BN, LeakyReLU) + 3 BiLSTM blocks of 256 units, dropout 0.5, CTC; batch 8; same 8.44/7.50 numbers; case handling not stated; LM decoding via torchaudio ctc_decoder (CPU only), 6-gram char LM, ICDAR 2024. [Tarride et al. 2404.18722](https://arxiv.org/html/2404.18722v1)
- PyLaia inference per image (RTX 3080 Ti host): GPU no-LM 0.01 s; CPU no-LM 0.03 s; CPU with LM 0.12 s (≈10x slower with LM). Training hardware/time not reported. [2404.18722](https://arxiv.org/html/2404.18722v1)
- **HTR-VT** (Li, Chen, Tang, Shen; Pattern Recognition 2024; arXiv 2409.08573): CNN feature extractor + ViT encoder, CTC, 53.5M params, input 512x64, IAM test CER 4.7 / WER 14.9 without external LM; protocol (case, lexicon) not stated; no pre-training/synthetic data; 100k iterations, batch 128, AdamW, ~16 h on one RTX 4090; READ2016 CER 3.9, LAM 2.8; no per-char confidence, no cross-dataset tests; line level only. [HTR-VT paper](https://arxiv.org/html/2409.08573v1)
- HTR-VT repo: Apache-2.0; README links a Google Drive folder for checkpoints and datasets (I could not open the Drive to confirm which checkpoints, e.g. IAM, exist); 27 commits, 140 stars; tested Python 3.9/PyTorch 1.13. [GitHub](https://github.com/YutingLi0606/HTR-VT)
- **HTR-ConvText** (arXiv 2512.05021, late 2025): IAM CER 4.0 / WER 12.9, 65.9M params, 512x64 input, no pre-training/extra data claimed; protocol not specified; H100/A100 used; paper says "checkpoints and scripts openly available"; limitation: cursive ligatures, crossed-out words, irregular shapes; text-context module training-only. [paper](https://arxiv.org/html/2512.05021v1)
- HTR-ConvText repo: HF repo `DAIR-Group/HTR-ConvText` linked but contents not confirmed; no pretrained IAM weights mentioned in README; licence ambiguity (GPL-3.0 in sidebar vs Apache-2.0 badge); 16 commits. [GitHub](https://github.com/DAIR-Group/HTR-ConvText)
- **Kraken** (mittagessen/kraken): Apache-2.0; ~2,472 commits, 26 open issues; Python 3.10-3.13 on Linux/macOS (no Windows listed); model repo on Zenodo (`kraken get`); optimised for historical/non-Latin; Releases tab empty on the page. [GitHub](https://github.com/mittagessen/kraken). Default English model is printed-text (zenodo 2577813, Apache-2.0, 2019). [search result](https://zenodo.org/records/21788405)
- **PP-OCRv6 (small) multilingual HTR/printed model for kraken ≥7.1** (Kiessling, Inria ALMAnaCH, Zenodo, Aug 2026): Apache-2.0; CTC line recogniser, ~3.24M params, 13.1 MB; trained on 44 languages incl. IAM (split unstated); English CER 8.18 / WER 28.45 on 2,005 lines from a random 5% per-language split without document separation, so not a standard IAM benchmark; greedy CTC, NFD+whitespace normalised. [Zenodo](https://zenodo.org/records/21788405)
- **Retsinas et al., "Best Practices for a Handwritten Text Recognition System"** (arXiv 2404.11339, Apr 2024): argues keeping aspect ratio, max-pooling to sequence, auxiliary CTC loss lets a basic CNN+LSTM reach near-SOTA on IAM; I only read the abstract (no numbers, code/weights status not checked). [abs](https://arxiv.org/abs/2404.11339)
- **Independent cross-domain study** (Garrido-Munoz et al., arXiv 2411.17332): trains 8 models from scratch (CRNN, VAN, C-SAN, HTR-VT as CTC; Kang, Michael, LT, VLT) on 7 datasets. IAM in-domain CER: CRNN 6.4, VAN 6.6, HTR-VT 5.8, C-SAN 15.0, Kang 8.0. OOD (best of the other 6 source datasets, optimistic): IAM target CRNN 34.9, VAN 28.6, HTR-VT 33.7. IAM-as-source: CRNN to Rimes 25.0, to Bentham 25.3 (VAN 26.6). Average OOD CER 37.4-53.9; CTC models better than autoregressive on average (40.4 vs 48.7 CER); synthetic font-rendered data improves OOD by ~6 points; model size did not help; textual divergence is the main driver; weights not mentioned, code at carlos10garrido/HTR-OOD. [HTR-OOD](https://arxiv.org/html/2411.17332)
- Note protocol spread within IAM: HTR-VT is 4.7 in its own paper but 5.8 in the independent study; VAN is 4.97 (own repo) vs 6.6 (independent). [HTR-OOD](https://arxiv.org/html/2411.17332), [VAN repo](https://github.com/FactoDeepLearning/VerticalAttentionOCR)
- Fine-tuning CTC models on a new writer: ~25% relative CER gain with 16 lines, ~50% with 256 lines, resistant to overfitting. [Kohut & Hradis 2302.06308](https://arxiv.org/abs/2302.06308)

### Inferences
- [M] The 8.44% PyLaia vs 2.89% TrOCR gap mixes architecture, synthetic pre-training (TrOCR used ~17.9M synthetic handwriting lines), case handling and training data; do not read it as TrOCR being 3x better. HTR-VT/ConvText show from-scratch CTC/ViT at 4.0-4.7.
- [M] CTC lacks a linguistic prior, so it transcribes what the image shows, including spelling errors, at the price of higher error on poor ink; this suits "verbatim" requirements but needs a fine-tune on teacher-labelled exam lines.

### Gaps
- Puigcerver 2017 CNN-1D-LSTM-CTC (ICDAR) and Flor/HTR-Flor 2020 gated CNN: not opened in this session; all details [NV]. Pretrained weights for either: [NV].
- Whether HTR-VT Google Drive contains an IAM checkpoint; whether HTR-ConvText HF repo has IAM weights; their last-commit dates.
- Whether Teklia has other public English PyLaia checkpoints; its training time.

## 3. Other transformer HTR: DTrOCR, VAN, DAN, newer work

### Takeaway
DTrOCR has no public weights (paper) and only an unofficial MIT implementation without pre-trained weights. VAN (line-CTC and paragraph) has public IAM weights (CeCILL-C) from 2022-era code; DAN (page-level) weights cover RIMES/READ 2016 only. No 2024-2026 transformer line model with verified public English weights was found beyond TrOCR-family and the HTR-ConvText claim.

### Cited Findings
- **DTrOCR** (Fujitake, WACV 2024, arXiv 2308.15996): GPT-2-initialised decoder-only, image patches fed straight to decoder (128x32 image, 8x4 patches); 128M params (table 8; table 4 lists 87.4M for another benchmark, unexplained); IAM CER 2.38, case-sensitive, Aachen split, synthetic+IAM, no external LM; pre-training ~2B synthetic handwritten images (TRDG) among others; paper makes no statement on code/weights release; speed 105 FPS. [ar5iv](https://ar5iv.labs.arxiv.org/html/2308.15996)
- Unofficial `arvindrajan92/DTrOCR`: MIT, unaffiliated with the author, English only, README says "pre-trained weights... not presently accessible". [GitHub](https://github.com/arvindrajan92/DTrOCR)
- **VAN** (Coquenet et al., TPAMI 2023, arXiv 2012.03868): repo `VerticalAttentionOCR`; CeCILL-C; weights on Zenodo 7244431 and git.litislab.fr; IAM line CER 4.97 / WER 16.31 (CTC line model; 6,482/976/2,915 lines), paragraph CER 4.45 / WER 14.55 (747/116/336 paragraphs); RIMES, READ2016 too; tested Python 3.6; 10 stars, 5 open issues; 2 commits. [GitHub](https://github.com/FactoDeepLearning/VerticalAttentionOCR)
- HTR-VT paper lists VAN at 2.7M params, IAM CER 5.0 / WER 16.3. [HTR-VT](https://arxiv.org/html/2409.08573v1)
- **DAN** (page-level): CeCILL-C; weights at zenodo 7244382 and git.litislab.fr; README datasets RIMES and READ 2016 only (IAM not mentioned); RIMES page CER 4.54 / WER 11.85; READ 2016 single page CER 3.43; PyTorch 1.8.2/CUDA 10.2; 2 commits. [GitHub](https://github.com/FactoDeepLearning/DAN)
- Mamba-OCR (arXiv 2606.23524) reports 8.21% IAM line CER with internally inconsistent SOTA claims per the search snippet; not opened. [search result](https://arxiv.org/pdf/2606.23524)
- Papers with Code leaderboard/aggregator (codesota) could not be loaded (connection refused); no leaderboard evidence used.
- HF hub English handwritten, non-LLM, ranked by downloads: only TrOCR derivatives (`microsoft/trocr-*`, `Xenova/trocr-*`, `onnx-community/trocr-base-handwritten-ONNX`, `SmartPy/handwritten-text-recognition`) plus non-English fine-tunes (e.g. `Riksarkivet/trocr-base-handwritten-hist-swe-2`, Apache-2.0). [HF search](https://huggingface.co/api/models?search=handwritten&sort=downloads&limit=30)

### Inferences
- [M] VAN/DAN are research code with minimal maintenance (2 commits, old Python/PyTorch); usable as reference or for line-level CTC, but dependency friction is likely. DAN/page-level is not appropriate for exam sheets that mix print, diagrams and maths.
- [M] DTrOCR's 2.38 is not reproducible by us (no weights), so it is not a candidate.

### Gaps
- Papers with Code / HF paper-page leaderboards for IAM (unavailable); any 2024-2026 transformer HTR with verified public IAM weights other than those listed.
- DAN/VAN last-commit dates and whether weights still download.

## 4. Per-character / per-token confidence as an uncertainty signal

### Takeaway
CTC posteriors give per-frame/per-character probabilities that PyLaia authors show are overconfident but correctable with temperature scaling (T≈2); autoregressive TrOCR gives per-token log-probs that predict line errors in one study but no calibration study exists for handwriting TrOCR.

### Cited Findings
- PyLaia confidences cluster in 0.97-0.99; best estimator is the mean softmax after CTC decoding (blank/duplicate frames excluded; NorHand v1 Spearman 0.60, Pearson 0.62); temperature scaling (grid 1-6, T=2.0 recommended) raised linear correlation from 0.62 to 0.79 on NorHand v1 and 0.23 to 0.71 on Esposalles; ECE not reported. [2404.18722](https://arxiv.org/html/2404.18722v1)
- TrOCR minimum token log-prob in logistic regression flagged lines with transcription errors at 84.12% accuracy and lacuna lines at 53.25% (TrOCR-base on IAM; lacunae synthetic); cross-attention entropy added little. [2407.00250](https://arxiv.org/html/2407.00250v1)
- HTR-OOD computed ECE for its models and showed OOD error can be estimated from label-free proxy metrics with MAE ≈10.9 CER points, ~70% of predictions within 10 points. [2411.17332](https://arxiv.org/html/2411.17332)
- HTR-VT paper: no per-character confidence reported. [HTR-VT](https://arxiv.org/html/2409.08573v1)

### Inferences
- [M] CTC is the more natural source of per-character uncertainty (and alternative paths via beam/lattice); TrOCR token log-probs are usable via `generate(output_scores=True)` (HF generation API, not verified on this docs page) but wordpiece tokens are coarser than characters and the LM prior can make a wrong "fluent" token high-probability.
- [M] Either way, confidence must be calibrated on teacher-labelled exam lines before use in review routing.

### Gaps
- Any TrOCR calibration (ECE) result on handwriting; whether `output_scores` works as expected with beam search in the VisionEncoderDecoder pipeline (not verified).

## 5. Practical: CPU/GPU inference, ONNX, Transformers.js, fine-tuning memory

### Takeaway
TrOCR has the best deployment tooling (ONNX/Transformers.js conversions exist), though no CPU latency number was found; PyLaia CPU speed is documented (0.03 s/line without LM). For fine-tuning, only forum/paper hints exist (small batch + fp16 + accumulation on 8-16 GB; HTR-VT 24 GB RTX 4090 at ~16 h).

### Cited Findings
- `Xenova/trocr-small-handwritten`: MIT, ONNX weights for Transformers.js, base model microsoft/trocr-small-handwritten, 10,711 downloads; `Xenova/trocr-base-handwritten` and `onnx-community/trocr-base-handwritten-ONNX` also exist; no large Xenova variant found in the listing. [HF card](https://huggingface.co/Xenova/trocr-small-handwritten), [listing](https://huggingface.co/api/models?search=handwritten&sort=downloads&limit=30)
- HF docs support 8-bit bitsandbytes loading for TrOCR (a GPU feature) and list notebooks for fine-tuning on IAM with Seq2SeqTrainer and for IAM test-set evaluation. [HF docs](https://huggingface.co/docs/transformers/model_doc/trocr)
- Forum: users report ~120 ms/line on an A10 as "too slow", ONNX gave little speed-up and quantisation "does not seem to work" for VisionEncoderDecoder (community post, 2022-era, non-peer-reviewed; may be outdated). [HF discussion](https://huggingface.co/microsoft/trocr-base-handwritten/discussions/6)
- Roboflow reports ~114.4 ms per cropped line for TrOCR on one NVIDIA L4, batch 1 (checkpoint unspecified; vendor figure, only seen in a search snippet). [Roboflow docs](https://docs.roboflow.com/models/supported-models/trocr)
- Non-peer-reviewed fine-tuning compute hints (only from search snippets, not opened): TrOCR with fp16, per-device batch 2 with 4x accumulation on an 8 GB laptop GPU ([Tigrinya paper](https://arxiv.org/pdf/2604.20813)); OOM at batch 4 on 16 GB T4 during validation ([HF forum](https://discuss.huggingface.co/t/facing-oom-error-in-trocr-finetuning-on-custom-data/39908)); A100 40GB ~1 h per fine-tune on 3.6k lines for TrOCR-base ([Meoded](https://arxiv.org/html/2508.11499v1)).
- HTR-VT: single RTX 4090 24GB, batch 128, ~16 h for 100k iterations. [HTR-VT](https://arxiv.org/html/2409.08573v1)
- PyLaia: 0.01 s GPU / 0.03 s CPU / 0.12 s CPU+LM per image; LM decoding CPU-only. [2404.18722](https://arxiv.org/html/2404.18722v1)
- PP-OCRv6-small (kraken): 3.24M params, 13.1 MB, CTC with convolutional backbone; no speed figure read. [Zenodo](https://zenodo.org/records/21788405)

### Inferences
- [M] Autoregressive decoding with beam 10 makes TrOCR-base/large CPU inference for a 30-paper x ~10-20 lines/page batch slow but feasible offline; CTC models are an order of magnitude lighter. Needs measurement on the target machine; none of these figures are our own.
- [M] TrOCR-small (62M) is the realistic CPU/free-GPU fine-tune target; base (334M) fits 16 GB with fp16 and small batches; large (558M) likely needs 24 GB+ or 8-bit/gradient checkpointing (unverified).

### Gaps
- CPU latency and RAM numbers for TrOCR small/base per line; official fine-tuning VRAM table; exact VRAM for HTR-ConvText; PyLaia training time.

## 6. Overall comparison and critical assessment

### Takeaway
Candidates worth testing on a hand-labelled exam-line set: (1) TrOCR-small/base fine-tuned from the handwritten or stage1 checkpoint, (2) a CTC line model (PyLaia from Teklia pylaia-iam, or HTR-VT/HTR-ConvText if weights confirmed) as a verbatim, calibratable baseline. Do not trust IAM numbers across rows; run all candidates on one common local test set.

### Comparison table
Protocol column is key; "IAM-A" = Aachen/RWTH split (6,161-6,482 train lines, 2,915 test lines).

| Model | Arch / decoding | Public weights (verified) | Params | Licence | Reported IAM CER (protocol) | Input | Confidence signal | Maintenance |
|---|---|---|---|---|---|---|---|---|
| TrOCR-small-handwritten | DeiT+MiniLM enc-dec, autoregressive wordpiece, beam 10 | HF `microsoft/trocr-small-handwritten` (bin only) | 62M [A] | not stated on HF; code MIT | 4.22 [A], IAM-A, cased, synthetic+IAM, no LM | 384x384 line | token log-probs | HF-supported; repo old (2022 weights) |
| TrOCR-base-handwritten | BEiT+RoBERTa | HF `microsoft/trocr-base-handwritten` | 334M [A] (385M in other papers; HF "0.3B") | MIT (HF tag) | 3.42 [A] same protocol; 7.3 in LAM re-implementation (protocol unknown) | 384x384 | token log-probs | as above |
| TrOCR-large-handwritten | BEiT-L+RoBERTa-L | HF `microsoft/trocr-large-handwritten` (bin only) | 558M [A] | not stated on HF | 2.89 [A] same protocol | 384x384 | token log-probs | as above |
| TrOCR stage1 (s/b/l) | pre-trained on synthetic printed text only | HF `*-stage1` | as above | not stated | n/a (no IAM fine-tune) | 384x384 | same | as above |
| PyLaia `Teklia/pylaia-iam` | CNN+3xBiLSTM, CTC (opt. 6-gram char LM) | HF Teklia/pylaia-iam | not stated | MIT | 8.44 (no LM) / 7.50 (LM) on 2,915 lines, RWTH split; case not stated [A] | line, height 128 | CTC softmax (overconfident; T-scaling) | actively maintained collection (updated Jun 2025) |
| HTR-VT | CNN + ViT, CTC | README says Google Drive (contents not verified) | 53.5M [A] | Apache-2.0 | 4.7 [A]; 5.8 in independent from-scratch study [I] | 512x64 line | CTC (not reported) | 27 commits, research code |
| HTR-ConvText | ConvText U-Net, CTC | HF repo linked (not verified); no IAM weights in README | 65.9M [A] | GPL-3.0 vs Apache-2.0 conflict | 4.0 [A], protocol not stated | 512x64 line | CTC | 16 commits, new (Dec 2025) |
| VAN (line CTC / paragraph) | FCN+attention | Zenodo 7244431 | 2.7M (via HTR-VT table) | CeCILL-C | 4.97 line / 4.45 paragraph [A] | line or paragraph | CTC / attention | 2 commits, old deps |
| DAN | page-level seq2seq | Zenodo 7244382 (RIMES/READ only) | not read | CeCILL-C | IAM not in README | page | n/a | 2 commits |
| DTrOCR | GPT-2 decoder-only | none public | 128M [A] | n/a (unofficial impl MIT, no weights) | 2.38 [A], IAM-A cased | 128x32 | token log-probs | not usable |
| Kraken PP-OCRv6-small | light CNN + CTC | Zenodo 21788405 | 3.24M | Apache-2.0 | English CER 8.18 on non-standard 5% random split [A] | line | CTC | active (Kraken 7.1+, Linux/macOS) |

### Cited Findings
- Aggregate evidence behind the table is cited in sections 1-5; no additional sources.

### Inferences (my own assessment, not sourced)
- Rank for the "verbatim student spelling + uncertainty routing" use case: CTC model fine-tuned in-house is the safest on fidelity and confidence; TrOCR-small/base is the safest on tooling and published accuracy. Run both on a ~200-500 line teacher-transcribed test set and measure CER, WER and CER on deliberately misspelled words.
- Cross-dataset evidence says expect 25-50% CER before adaptation; adaptation with 16-256 lines gives relative 10-50% gains in the studies read, so plan on a few hundred labelled lines per target handwriting population or synthetic-font augmentation (shown to help OOD by ~6 points).
- Pipeline also needs line segmentation (not covered here) since all these models are line-level.

### Gaps
- No single benchmark compares TrOCR, PyLaia and HTR-VT on the same exam-like data; nothing independent on TrOCR autocorrect; Puigcerver/Flor not verified; no first-hand CPU timings or VRAM figures.
