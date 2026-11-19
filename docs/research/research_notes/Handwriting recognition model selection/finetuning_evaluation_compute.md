# Fine-tuning, evaluation protocol and compute for HTR on small custom student-handwriting data

Researched 2026-11-18. About 33 web calls. Legend: **[V]** = figure read from a page/PDF I opened. **[S]** = search-snippet only (not opened). **[E]** = my own estimate (arithmetic shown). **[NV]** = not verified. Several official docs (Kaggle docs, Colab pricing page, CVF PDFs) returned empty or 403 when fetched, so those GPU-limit figures are secondary and flagged.

## 1. Writer / domain adaptation: how much labelled data from new writers gives how much CER gain?

### Takeaway
Fine-tuning on very few lines of a new writer reliably helps: about 10-25% relative CER reduction at 16 lines and 40-50% at 256 lines (Kohut and Hradis, two studies). These are per-writer or per-document adaptation numbers, and gains are largest for writers with high baseline CER (>8%). Gains vanish for writers who are already near 2% CER. Nothing verified measures adaptation to student exam handwriting specifically.

### Cited Findings
- CTC CRNN (VGG+BLSTM) pretrained on CzechHWR (406k lines, ~4.5k writers); fine-tuning on 19 new writers gave mean relative CER improvement of 25% at 16 lines and 50% at 256 lines; 2-8 lines gave 10-20%; a single line gave ~5% without augmentation. Source baseline CER on the 19 target writers: mean 5.17%, SD 4.82, range 0.62-14.46. Protocol: 512 lines per writer, 256 held out for test, 256 for adaptation in nested subsets (1..256), 10 random repetitions. — [Kohut & Hradis, arXiv 2302.06308 (ICDAR-style)](https://arxiv.org/pdf/2302.06308) [V]
- Same paper, iterations vs adaptation lines: fine-tuning iterations 200/200/400/800/1000/1500/2000/2500/3000 for 1/2/4/8/16/32/64/128/256 lines; a fixed lines-to-iterations mapping beat 4-fold cross-validation for stopping; four-fold CV on <16 lines is unreliable. — same source [V]
- Autoregressive transformer HTR (BASE 33M, LARGE 100M params): 16 lines gives ~10% relative CER improvement, 256 lines ~40%. 27 writers (19 HAD + 8 harder), 10 random series per writer, 80 epochs, lr 5e-5, batch 32 (smaller when few lines). Absolute CER examples (BASE, 0 / 16 / 64 lines): writer 0 8.3 / 5.6 / 2.8; writer 4 15.8 / 11.3 / 6.6; writer 25 24.7 / 17.3 / 11.2; low-CER writers (1, 20, 22) stay ~2.0 -> 2.1/1.6. — [Kohut & Hradis, "Practical Fine-Tuning of Autoregressive Models on Limited Handwritten Texts", arXiv 2503.19546](https://arxiv.org/html/2503.19546v1) [V]
- Same paper: component freezing study (BASE): encoder-only tuning best when target style is close to training styles; for unseen styles the decoder mattered most below 32 lines; full fine-tuning recommended when the source is unknown. Confidence-based active learning could halve annotation for the same gain. Stated limitation: epoch counts/loss thresholds don't generalise across architecture/lr/batch/data; 27 writers too few to say whether epoch estimates are truly general. — same source [V]
- TrOCR LoRA/DoRA vs full fine-tuning on IAM and READ 2016 including few-shot: LoRA/DoRA did NOT beat full fine-tuning and were not substantially faster; DoRA rank 256 nearly matches full fine-tuning on IAM with augmentation; full fine-tuning on full IAM with their setup reached CER 3.96% vs 2.89% in the original TrOCR paper. — [Huttner et al., WACV 2025 Workshops (VISIONDOCS)](https://openaccess.thecvf.com/content/WACV2025W/VISIONDOCS/html/Huttner_Low-Rank_Adaptation_vs._Fine-Tuning_for_Handwritten_Text_Recognition_WACVW_2025_paper.html) (abstract page + search summary; PDF returned 403, so exact few-shot tables not read) [S]
- MetaHTR (CVPR 2021, word level, attention/CTC recognisers ASTER/SAR/SCATTER): metric is word recognition accuracy (WRA, not CER). k=16 word images per writer, 10 random draws, only writers with >32 word images used. IAM no-lexicon WRA: ASTER baseline 81.3, naive fine-tuning 81.7, MetaHTR 89.2 (+7.9); SAR 84.4 / 84.7 / 91.5; SCATTER 84.6 / 85.1 / 91.6. RIMES gains +5.0 to +6.0. Naive fine-tuning only gave +0.2 to +0.5 points in their setup (no augmentation, 1 step at test). — [Bhunia et al., CVPR 2021, arXiv 2104.01876](https://arxiv.org/pdf/2104.01876) [V]; headline "5-7%" confirmed in the [CVF abstract page](https://openaccess.thecvf.com/content/CVPR2021/html/Bhunia_MetaHTR_Towards_Writer-Adaptive_Handwritten_Text_Recognition_CVPR_2021_paper.html) [S]
- Kohut & Hradis explicitly report that Bhunia et al.'s MetaHTR was only tested on word-level IAM/RIMES with 16 words, and that writer-dependent parameter sets underperformed fine-tuning all parameters. — arXiv 2302.06308 related work [V]
- Prior-work note by the same authors: Aradillas et al. found fine-tuning all layers better than selected layers and that geometric augmentation of the target domain hurt (contradicting Kohut & Hradis, who found a geometry+blur+noise+masking mix gave 1.5x larger improvement than no augmentation). — arXiv 2302.06308 [V]
- 2026 parameter-free few-shot writer adaptation via in-context examples (Simon et al., arXiv 2603.29450): only reached through a search snippet; third-party page lists IAM CER 3.92, RIMES 2.34 which I could NOT confirm. — [arXiv 2603.29450](https://arxiv.org/pdf/2603.29450) [S/NV]
- Writer-adaptive meta-learning preprint reporting 8% relative CER reduction on READ/Bullinger/ICDAR-2025 Hindi — [Research Square preprint](https://www.researchsquare.com/article/rs-10697326/latest) (non-peer-reviewed, not opened) [S]

### Inferences
- Data-size table for planning (relative CER reduction vs lines per new writer, authors' averages, different architectures/data): 
  | Lines per writer | CTC CRNN (2302.06308) | Autoregressive Transformer (2503.19546) |
  |---|---|---|
  | 1 | ~5% | n/r |
  | 2-8 | 10-20% | n/r |
  | 16 | ~25% | ~10% |
  | 256 | ~50% | ~40% |
  (n/r = not reported in the pages I read.) 
- For 10-30 student writers with a few hundred to few thousand lines (~30-100+ lines/writer by [E]: 300-3000 lines / 10-30 writers), expect writer-dependent gains in the 20-40% relative band **only if** test lines come from the same writers (writer-dependent). For a writer-independent test (new students) the data-size effect is about domain exposure, not per-writer adaptation, and gains will be smaller and need to be measured. The cited curves are not a guarantee for exam handwriting.
- Because gains concentrate in high-baseline-CER writers, report CER per writer, not just pooled.
- No peer-reviewed study of student-exam handwriting adaptation was found in this session (searches for Kortemeyer/Jaramillo/Soullard/Aradillas were not run to a primary source). 

### Gaps
- Exact few-shot tables of Huttner et al. (PDF 403).
- Aradillas, Soullard, Jaramillo primary papers not opened; only secondhand via Kohut & Hradis.
- No found paper on adaptation to student exam handwriting in a Latin-script educational setting with measured CER vs data size.
- Simon et al. 2026 numbers unconfirmed.

---

## 2. Catastrophic forgetting, mixing strategy, freezing, LoRA, LR, epochs, early stopping

### Takeaway
Direct evidence on mixing ratios of public data with small in-domain data for HTR was not found; the best evidence is that plain full fine-tuning with strong augmentation is resistant to overfitting and robust (CTC), that LoRA does not beat full fine-tuning on TrOCR, and that stopping by fixed iteration-to-lines ratios or training-set-CER-zero works. A 50/50 real/synthetic per-epoch mix exists in one community project but is not a controlled study.

### Cited Findings
- CTC model fine-tuned with B1C1G1M1 augmentation (noise/blur/gamma, colour, geometry, noise-patch masking at p 0.2/0.333/0.66/0.5) "almost eliminated overfitting"; writer-dependent test (documents seen in source training) still improved by 15% mean with augmentation (6% without). Test CER kept improving or saturated after the loss on test lines had started to rise, so loss-based early stopping is unreliable. Source training: Adam, lr peak 3e-4 with restarts, batch 32. — [arXiv 2302.06308](https://arxiv.org/pdf/2302.06308) [V]; snippet on loss-vs-CER [S]
- Stopping rules in autoregressive study: TRN_CER (stop when CER on the non-augmented fine-tuning lines hits zero; recommended as practical, overestimating epochs helps), X4 (4-fold CV), EP_CER/EP_LOSS (epoch estimated from the other 26 writers), EP20 (fixed 20), CF_CER (loss threshold, no decoding needed). Differences vanish at >=64 lines. — [arXiv 2503.19546](https://arxiv.org/html/2503.19546v1) [V]
- TrOCR LoRA vs full fine-tuning: LoRA/DoRA no better, not much faster; higher ranks narrow the gap. — [Huttner et al. WACVW 2025](https://openaccess.thecvf.com/content/WACV2025W/VISIONDOCS/html/Huttner_Low-Rank_Adaptation_vs._Fine-Tuning_for_Handwritten_Text_Recognition_WACVW_2025_paper.html) [S]
- Community model card (non-peer-reviewed): two-stage LoRA for TrOCR (domain-prep stage then ~2,000-line target stage), r=32, alpha=64, dropout 0.10, lr 5e-5, batch 8, 8 epochs; stage 1 alone is "roughly a wash" zero-shot but helps stage 2. — [Hukyl/trocr-kgb-archive](https://huggingface.co/Hukyl/trocr-kgb-archive) [S, not opened]
- Community German-handwriting CTC model: training sampled 50% real / 50% font-rendered synthetic lines per epoch (page-disjoint split); no ablation of the mix. — [naeyn/de-htr-web model card](https://huggingface.co/naeyn/de-htr-web) [V, non-peer-reviewed]
- TrOCR paper: fine-tuning hyperparameters batch size 2,048, lr 5e-5, 8 V100 for fine-tuning (32 V100 for pretraining), beam size 10 — [TrOCR, arXiv 2109.10282](https://arxiv.org/pdf/2109.10282) [V]. Small-scale TrOCR-base fine-tune (full parameters, AdamW, lr 4e-5, linear decay, no warmup, 10 epochs, batch 2 x grad accum 4, fp16) is a data point for non-industrial settings — [Medhanie & Ni, arXiv 2604.20813](https://arxiv.org/pdf/2604.20813) [V]
- CSSL-MHTR proposes replay buffers (image patches) for continual multi-script HTR; not a single-target fine-tuning study — [arXiv 2303.09347](https://arxiv.org/pdf/2303.09347) [S]

### Inferences
- Pragmatic recipe (supported by the above, not proven for TrOCR on student writing): full fine-tune of a handwriting-pretrained checkpoint (TrOCR-base-handwritten or small-handwritten), lr ~4e-5 to 5e-5, AdamW, linear decay, small batch (8-16 effective), strong geometric/photometric augmentation, and compare against a LoRA/decoder-only variant as an ablation rather than assuming LoRA is better.
- Forgetting must be measured, not assumed: always re-evaluate on a held-out public set (IAM test) after fine-tuning and report the delta. No verified optimal mixing ratio exists; propose to test ratios (e.g., in-domain upsampled so it forms 30/50/70% of each epoch) as a small ablation. The ratios are my suggestion, not literature numbers.
- Use a fixed epoch budget chosen on writer-held-out validation (or TRN_CER-style rule) rather than test-set peeking.

### Gaps
- No controlled study of public:in-domain mixing ratios, curriculum or layer-wise lr for TrOCR found.
- Huttner exact lr/rank/epochs not read.
- Model-card recipes are unreviewed.

---

## 3. Data augmentation and synthetic handwriting

### Takeaway
Geometry + blur/noise + patch masking measurably helps fine-tuning on small target sets (1.5x larger improvement). Diffusion-generated handwriting gives only small gains when added to real IAM (5.16 -> ~4.7-4.8 CER, word level) and is a weak stand-in alone (6.94 CER vs 5.16 real); font-rendered text for CTC training is used in practice but I found no controlled measurement of font-synthetic vs real.

### Cited Findings
- Augmentation families and probabilities for HTR fine-tuning (noise/blur/gamma, colour jitter, slant/scale geometry, random noise-patch masking up to ~2 letters wide); combination gave 1.5x larger improvement than no augmentation. — [arXiv 2302.06308](https://arxiv.org/pdf/2302.06308) [V]
- TrOCR ablations: pretrained init, data augmentation and two-stage pretraining "all have great improvements" (numbers not read from Table 2 here). — [arXiv 2109.10282](https://arxiv.org/pdf/2109.10282) [V]
- DiffusionPen (ECCV-style paper, arXiv 2409.06065): CNN-LSTM CTC word-level HTR on IAM. Train only on synthetic, test on real IAM (CER/WER): Real IAM 5.16/14.49; GANwriting 39.94/73.38; SmartPatch 39.81/72.75; VATr 21.74/50.55; WordStylist 8.26/23.36; DiffusionPen 6.94/18.11. Real + 55K DiffusionPen: 4.71/13.61 (Table 3) or 4.78 +/- 0.07 / 13.72 +/- 0.13 (appendix, 3 runs); Real + WordStylist 4.75 +/- 0.04 / 13.29 (appendix) is as good or better. Table inconsistencies noted by the paper's own numbers. Hardware: one A100; denoiser trained 1K epochs; 339 IAM writers for generator training. Limitations: poor on rare character combinations and complex cursive, word length capped, forgery risk. — [arXiv 2409.06065](https://arxiv.org/html/2409.06065v1) [V]
- One-DM and WordStylist details were not opened: NV.
- Font-rendered synthetic data: used in a community German CTC model (12 SIL-OFL fonts, German Wikipedia text, 50% of each epoch) — no ablation, so no measured benefit or harm — [naeyn/de-htr-web](https://huggingface.co/naeyn/de-htr-web) [V, non-peer-reviewed]. TrOCR pretraining used synthetic handwriting-like data followed by IAM — [arXiv 2109.10282](https://arxiv.org/pdf/2109.10282) [V] (Table 4 labels "Synthetic + IAM"; exact synthetic generation method not read).
- Tigrinya TrOCR work: model trained on rendered/synthetic text lines reaches ~0.2-0.4% CER on a held-out *synthetic* test set, i.e. synthetic-to-synthetic numbers tell nothing about real handwriting — [arXiv 2604.20813](https://arxiv.org/pdf/2604.20813) [V]

### Inferences
- "Why fonts are a poor substitute" is supported only indirectly: the GAN-based generators scored 22-40 CER when used alone, showing that synthetic strokes lacking real writer variability transfer badly, and DiffusionPen's own limits list ligature/cursive failures. For fonts specifically the claim is **my inference**: fonts have no stroke-width variation, pen pressure, slant drift, ligature joins or inter-character timing; no measured font-vs-real study was found. The sensible claim in the thesis is "fonts help as pre-training/regularisation, evaluation must remain on real handwriting."
- Synthetic additions give a few percent relative CER gain at best (DiffusionPen: ~9% relative = (5.16-4.71)/5.16 [E]), far less than 20 real lines of the target writer (10-25%). Budget annotation of real student lines before generation effort.
- Ruled-line/background synthesis and morphological stroke-width augmentation: no measured source found (NV); include as ablations.

### Gaps
- No measured benefit for elastic distortion, stroke-width morphology, ruled-line synthesis.
- One-DM, WordStylist original paper numbers not read.
- No peer-reviewed font-vs-real comparison.

---

## 4. Evaluation protocol: splits, CER/WER conventions, statistics, tools

### Takeaway
Use writer-disjoint train/val/test (IAM's official task is writer-independent; split variants differ across papers, so name the split). Report case-sensitive CER with explicit normalisation, compute CER as total edit distance over total reference characters, and give bootstrap confidence intervals resampling lines (and writers for the writer-level claim), with paired bootstrap for system comparison.

### Cited Findings
- IAM official "Large Writer Independent Text Line Recognition Task": train 6,161 lines / 283 writers; validation 1: 900 lines / 46 writers; validation 2: 940 lines / 43 writers; test 1,861 lines / 128 writers; each writer in one set only; 9,862 lines total. Papers use variants (6161/940/1861; 6161/966/2915; 6482/976/2915 Teklia) — compare only like with like. — [IAM FKI page](https://fki.tic.heia-fr.ch/databases/iam-handwriting-database) and search summary [S for the variants; FKI numbers via snippet]
- TrOCR evaluation: IAM scored with **case-sensitive CER**; for scene text, outputs filtered to a 36-character lowercase alphanumeric set (case/punctuation normalisation only for scene text). IAM results: TrOCR-small 4.22, base 3.42, large 2.89 (Synthetic + IAM, no external LM). — [arXiv 2109.10282](https://arxiv.org/pdf/2109.10282) [V]
- TrOCR inference speed on IAM test (2,915 sentences): small 348.4 s (8.37 sentences/s), base 633.7 s (4.60/s), large 666.8 s (4.37/s). Hardware for this measurement not stated in the text I read. — same [V]
- CER definition in Hugging Face `evaluate`: CER = (S+D+I)/N, N = reference chars; can exceed 1; no details on error types; some reports use normalised CER dividing by (S+D+I+C). — [HF evaluate cer README](https://raw.githubusercontent.com/huggingface/evaluate/main/metrics/cer/README.md) [V]. `concatenate_texts`/normalisation options: NV.
- jiwer v4: WER, MER, WIL, WIP, CER via RapidFuzz minimum edit distance; empty reference supported (`cer('', 'abcde')` = 5 insertions); transformations (ToLowerCase, RemovePunctuation, etc.) exist per sidebar but I did not read them. — [jiwer docs](https://jitsi.github.io/jiwer/) [V partially]
- PyLaia reports CER/WER in percent with a 6-gram character LM; LM cut CER by 11.9% on average across 12 datasets. Training: batch 8, early stopping patience 80 epochs, lr /10 after 5 epochs without improvement. — [PyLaia LM paper, arXiv 2404.18722](https://arxiv.org/html/2404.18722v1) [V]
- Bisani & Ney (ICASSP 2004) propose bootstrap confidence intervals and a bootstrap "probability of improvement" for comparing ASR systems by WER; McNemar relates to sentence error rate, not WER. Berg-Kirkpatrick et al. (2012) recommend paired bootstrap for NLP systems. — [Bisani & Ney page](https://www-i6.informatik.rwth-aachen.de/~bisani/bootlog.html), [Berg-Kirkpatrick et al. 2012](https://nlp.cs.berkeley.edu/pubs/BergKirkpatrick-Burkett-Klein_2012_Significance_paper.pdf) [S]. No CER-specific source found.
- Example of rigorous reporting at small scale: a 601-line test set with 95% CIs (e.g., CER 8.21% [7.40-9.10]) and 3-seed means; the author admits overlapping CIs are not a paired test and "writer" is a page proxy. — [naeyn/de-htr-web](https://huggingface.co/naeyn/de-htr-web) [V, non-peer-reviewed]
- Kohut & Hradis protocol as a template: 10 repeated random draws per writer, nested adaptation subsets, fixed 256-line test set per writer, evaluation per writer. — [arXiv 2503.19546](https://arxiv.org/html/2503.19546v1) [V]

### Inferences (recommended protocol, my design)
1. **Splits by writer.** Public data: use IAM official writer-independent split (cite the exact line counts). Student data (10-30 writers): K-fold **by writer** (leave-writers-out, e.g., 5 folds of 2-6 writers). Inside each training fold, hold out ~15-20% of the writers (or at least 2) as validation for epoch selection; never select on the test fold. Also do a "writer-dependent" arm (hold out lines, not writers) clearly labelled as such, to show adaptation gains vs new-student generalisation.
2. **Never split a page/exam across train and test.** Split by writer first, then pages follow.
3. **Normalisation.** Primary: case-sensitive, punctuation kept, whitespace collapsed and stripped (matches TrOCR's IAM CER). Secondary (for grading relevance): case-insensitive, punctuation-insensitive. Report both and state them; lock the rules before running experiments.
4. **Metric.** Corpus-level CER = sum of edit distances / sum of reference chars (not mean of per-line CERs); report per-line mean as secondary; WER secondary. Use the same tool (jiwer or evaluate) for all systems. Add exact-line-match rate.
5. **Statistics.** Cluster bootstrap: resample *writers* (then lines within writers), 10,000 replicates, percentile 95% CI on corpus CER; paired bootstrap on the same resampled units for the difference between systems (report CI of delta and proportion of replicates where B < A). With 10-30 writers, writer-level CIs will be wide; say so. Treat per-line bootstrap as the optimistic bound (lines are not independent within a writer) — my inference.
6. **Baselines.** (a) Zero-shot TrOCR-base/small handwritten; (b) fine-tuned on public only; (c) public + in-domain (the proposal); (d) CTC alternative if time allows. Report IAM-test CER before/after to quantify forgetting.
7. **Learning-curve experiment** (cheap, high value): train with N = 0, 16, 32, 64, 128 lines per held-in writer to reproduce the Kohut-style curve on real student data; repeat over >=3 seeds.
8. **Downstream link:** report CER stratified by handwriting legibility and by whether the answer-key keywords survive recognition, because grading correctness is the product goal (inference).

### Gaps
- No source found giving a standard IAM-style normalisation recipe beyond TrOCR's case-sensitive CER.
- Writer-level bootstrap for HTR specifically not found in the literature I opened.
- HF `evaluate` CER normalisation options and jiwer transformation semantics not fully read.

---

## 5. Confidence / uncertainty from HTR, calibration, selective prediction

### Takeaway
The best-documented line-level HTR confidence is the PyLaia CTC score (mean of max softmax over non-blank, non-repeated frames) with temperature scaling, validated by correlation with 1-CER rather than ECE. Selective prediction/risk-coverage for HTR is poorly covered in what I found; closest are an older IBM confidence study and scene-text calibration work.

### Cited Findings
- PyLaia: line confidence = "softmax mean after CTC" (best of tested); MC-dropout dropped (degraded recognition, expensive). Temperature scaling T by grid search 1-6 step 0.5 on validation; optimal T 1.5-4.0; default 2.0 recommended. Pearson correlation of confidence with (1-CER) improved e.g. NorHand v1 0.62 -> 0.79, Esposalles 0.23 -> 0.71; Spearman unchanged (rank-preserving). **No ECE reported.** — [arXiv 2404.18722](https://arxiv.org/html/2404.18722v1) [V]
- PyLaia decoding speed: GPU no LM 0.01 s/image; CPU no LM 0.03 s; CPU with LM 0.12 s (RTX 3080 Ti host; CPU model not stated). — same [V]
- Scene-text calibration (Slossberg et al., arXiv 2012.12643, preprint): STR models are consistently overconfident; for attention decoders calibrating per-character predictions *increases* word-level calibration error; sequence-level calibration reduces calibration error by up to ~7x and improves beam search accuracy. — [arXiv abstract](https://arxiv.org/abs/2012.12643) [V abstract only; ECE formulation not read]
- Quebec parish records paper: modern deep nets poorly calibrated; line-level model confidence unreliable for their use, so they built a separate line-quality metric — [arXiv 2304.14044](https://arxiv.org/pdf/2304.14044) [S]
- Older IBM study (Pitrelli et al., 2005): confidence framework rejected 90% of word recognition errors while rejecting 33% of correctly recognised words — [IBM Research page](https://researchweb.draco.res.ibm.com/publications/confidence-modeling-for-handwriting-recognition-algorithms-and-applications) [S]
- Kohut & Hradis (2025) use confidence-based line ranking for active learning and report it could halve the labels needed — [arXiv 2503.19546](https://arxiv.org/html/2503.19546v1) [V]
- Devanagari paper reports ECE 0.13-0.16 across configurations (classifier setting, not line HTR) — [arXiv 2607.13689](https://arxiv.org/pdf/2607.13689) [S]

### Inferences
- Plan: compute (i) CTC mean-max-softmax or (ii) autoregressive mean/min token log-prob (sum of log-probs normalised by length) per line; calibrate with temperature on the writer-held-out validation set; measure with ECE on *line correctness bins defined by CER thresholds* (e.g., line CER <= 5%, my choice) and with a **risk-coverage / AURC curve** (CER of accepted lines vs fraction accepted), Spearman/AUROC for error detection. Define correct = CER <= threshold because exact-match is too strict for lines (my design).
- For GradeWise: confidence at line level should be combined with answer-level signals (image quality, rubric coverage); the HTR confidence should be reported as a ranking score unless calibrated.
- Because attention decoders may be overconfident and token log-probs are not calibrated, teacher-review routing should use thresholds picked on validation risk-coverage curves, not fixed numbers.

### Gaps
- No found paper measuring ECE / risk-coverage of TrOCR-style line confidence on handwriting.
- Slossberg et al. full ECE definition not read.
- Pitrelli numbers are from a search snippet.

---

## 6. Compute: free/cheap GPUs, training time/memory, CPU inference

### Takeaway
A 16 GB T4/L4-class GPU is sufficient for TrOCR-small/base fine-tuning with fp16 and gradient accumulation; a full run on a few thousand lines is hours at most. Kaggle (~30 h/week claimed by secondary sources) and Colab free are viable but undocumented/variable; paying Colab pay-as-you-go ($10 per 100 units) is a cheap fallback. Authoritative per-epoch TrOCR/IAM timing on T4 was not found.

### Cited Findings (GPU providers; all may be out of date as of 2026-11-18)
- **Colab FAQ (official):** free GPU access "heavily restricted", GPU types change; free runtimes at most 12 h "depending on availability and usage"; Pro+ up to 24 h with sufficient compute units; usage limits "not published"; premium GPUs "subject to availability". — [Colab FAQ](https://research.google.com/colaboratory/faq.html) [V]
- **Colab burn rates (one author's measurement, 2026-03-10, S. California, "may fluctuate"):** T4 1.19 units/h ($0.12/h); L4 1.71 ($0.17/h); A100-40GB 5.40 ($0.54/h); A100-80GB 7.52 ($0.75/h); G4 "RTX PRO 6000" 8.71 ($0.87/h). Pay-as-you-go 100 units = $10 ($0.10/unit). V100 removed; T4 still available free. — [McCormick blog](https://mccormickml.com/2024/04/23/colab-gpus-features-and-pricing/) [V, third-party blog]. Pro $9.99 for 100 units/month; Pro+ $49.99 (600 units) vs "500" in another source — [search summary of third-party sites, conflicting] [S]. Official pricing page returned only a title (NV). Google AI plan bundling of Colab perks reported but unconfirmed [S].
- **Kaggle:** official docs pages (notebooks, efficient-gpu-usage) did not render for me. Secondary/search-snippet statements: weekly GPU quota ~30 h, "floating" (sometimes more, e.g., 39 h reported by a user); resets weekly (Saturday, midnight UTC per product announcement); sessions 12 h CPU/GPU, 9 h TPU in a later docs passage (older tips page said 9 h); hardware P100 or 2xT4; interactive sessions count even when idle; older concurrency limit 1 interactive GPU + 2 commit sessions. One 2026 review says the quota size is not in Kaggle's docs and the reset is rolling from first use (conflicting reset claims). — search summaries of [Kaggle efficient GPU docs](https://www.kaggle.com/docs/efficient-gpu-usage), [floating quota post](https://www.kaggle.com/product-feedback/173129), and [gpuperhour 2026 review](https://gpuperhour.com/blog/free-cloud-gpus-and-credits) [S/NV; verify in your Kaggle account settings]
- **Lightning AI (official pricing page):** free: one-time up to 30 credits (5 on registration + 25 with a card), FAQ says ~50 GPU hours on interruptible machines (prices vary); free tier GPUs T4, L4, L40S "unlimited session length" per table, A100/H100/H200 4-hour session limit; Free studios restart every 4 h; listed prices T4 $0.55/h, L4 $0.79/h, A100-40GB $2.19/h, H100 $5.45/h; credits expire after 12 months. Credit-to-dollar conversion NV. — [Lightning pricing](https://lightning.ai/pricing) [V; internally inconsistent on session limits, verify]
- Paperspace / university clusters: not researched to a primary source (NV).

### Cited Findings (training time / memory / inference)
- TrOCR paper: fine-tuned on 8 V100 (batch 2,048), params small 62M / base 334M / large 558M — [arXiv 2109.10282](https://arxiv.org/pdf/2109.10282) [V]
- Small-scale full fine-tune of TrOCR-base-handwritten (fp16, effective batch 8 from 2x4, 10 epochs, 10,000 training lines of ~16 chars, 384x384 input) took ~2 h 40 min per variant on an 8 GB RTX 5060 Laptop GPU; under 3 h total; inference ~0.20 s per line on that GPU. — [Medhanie & Ni, arXiv 2604.20813](https://arxiv.org/pdf/2604.20813) [V]
- Forum report: OOM when fine-tuning TrOCR on multi-T4 even with batch 4 + fp16 + gradient accumulation; fixed by Adafactor; another user on Colab T4 ran out of usage limits fine-tuning on IAM. — [HF forum thread](https://discuss.huggingface.co/t/facing-oom-error-in-trocr-finetuning-on-custom-data/39908) [S, non-peer-reviewed]
- HF docs: TrOCR via VisionEncoderDecoder; `decoder_start_token_id`, `pad_token_id` and labels masking set in the example; 8-bit loading via bitsandbytes documented; tutorial notebook "Fine-tune TrOCR on IAM using Seq2SeqTrainer" (Niels Rogge, non-peer-reviewed) exists. — [HF TrOCR docs](https://huggingface.co/docs/transformers/model_doc/trocr) [V]. trocr-base-handwritten: ~0.3B params (F32), BEiT encoder + RoBERTa decoder, fine-tuned on IAM, MIT licence — [model card](https://huggingface.co/microsoft/trocr-base-handwritten) [V]
- TrOCR IAM test inference (GPU/hardware not stated in text I read): small 8.37 sentences/s vs base 4.60 vs large 4.37 — [arXiv 2109.10282](https://arxiv.org/pdf/2109.10282) [V]
- CPU latency, CTC model (community, Apple M1 baselines; CPU for DE-HTR runs not stated): TrOCR-base zero-shot **2,130 ms/line**; DE-HTR (9.7M-param CRNN-style CTC, greedy) PyTorch CPU ~57 ms, ONNX fp32 ~49 ms, ONNX int8 ~72 ms (int8 slower than fp32 here), browser WASM 253 ms (50 lines); int8 cost +0.0646 CER points. Caveats: not controlled/equal footing. — [naeyn/de-htr-web](https://huggingface.co/naeyn/de-htr-web) [V, non-peer-reviewed]
- PyLaia CPU decode 0.03 s/line without LM (see section 5) [V].
- No verified CPU benchmark of TrOCR-small, or ONNX/int8 TrOCR per line, was found. Generic evidence that int8 can be slower on some CPUs (EfficientNet FP32 58 ms vs INT8 101 ms on an i3) and much faster on others (dynamic int8 retrieval model 24.8 -> 6.1 ms, Ryzen 7 5800H) — [search summary, mixed sources] [S, other models]

### Inferences / estimates (clearly [E])
- Throughput from the Tigrinya run: 10,000 lines x 10 epochs = 100,000 samples in 9,600 s (2 h 40 min) -> ~10.4 samples/s [E] on an RTX 5060 laptop 8 GB. IAM line training set (6,482 lines, Teklia split) -> ~10 min/epoch [E] on comparable hardware; for 3,000 student lines + 6,482 IAM = 9,482 lines/epoch -> ~15 min/epoch [E]; 10 epochs ~2.5 h. A T4 is probably slower than that laptop GPU (NV: not measured), so budget a 2x margin: ~5 h per 10-epoch run [E, unverified]. Benchmark 100-200 steps first and extrapolate; IAM lines are longer (more decoder tokens) than 16-char lines, so real time is likely higher.
- Budget arithmetic: if one run ~5 h and you need base-vs-small x {public-only, +in-domain} x 3 seeds = 12 runs plus a 5-fold-by-writer arm (5 runs) -> ~85 GPU-hours [E] on T4 -- too much for Kaggle's ~30 h/week unless trimmed. Trim: use TrOCR-small for the K-fold study, base for the final model; 2 seeds. On Colab pay-as-you-go T4 at 1.19 units/h x $0.10 = ~$0.12/h [E from third-party measurement], 85 h ~ $10; L4 1.71 units/h -> $0.17/h; Lightning T4 $0.55/h x 85 = ~$47. Estimates only.
- Inference on the developer's Ryzen 7 5700U (CPU-only): TrOCR-base zero-shot ~2 s/line was measured on an M1 by a third party; expect >=1-3 s/line [E, unverified on 5700U]; 30 papers x ~15 lines x ~2 s ~ 15 min. A CTC model (PyLaia/CRNN) is 30-70 ms/line per the sources above, but its CER relative to TrOCR on student writing is untested here. Recommend training on cloud GPU, serving on a rented/free GPU endpoint or accepting CPU batch latency; benchmark ONNX int8 vs fp32 yourself because int8 gave worse latency in the one verified HTR case.
- Mixed precision: use fp16 on T4 (no bf16 hardware support - NV, my knowledge only).

### Gaps
- No verified seconds/epoch for TrOCR on IAM on T4/L4/A100, nor memory numbers per batch size.
- Kaggle current quota/session limits not confirmed from official page.
- Colab official unit prices not confirmed; third-party sources conflict on Pro+ units.
- Paperspace Gradient and university cluster limits not researched.
- TrOCR-small CPU latency and ONNX/int8 TrOCR latency not found.

---

## 7. Recommended protocol (synthesis, for the report writer)

1. **Models:** start from `microsoft/trocr-base-handwritten` (IAM CER 3.42 reported for base, 2.89 large, 4.22 small, [V] from TrOCR paper) and/or small for speed; keep a CTC (PyLaia/CRNN) arm only if time allows because it gives cheap line confidence and ~30-70 ms CPU decoding.
2. **Data:** IAM (official writer-independent split) + GNHK/CVL as extra (not researched; licences/line-level availability NV) + student lines. Transcribe student data with double-check on a sample (inter-annotator CER on 10% of lines as the noise floor; my suggestion). Target at least ~16-64 lines per writer (literature range for visible gains).
3. **Training:** full fine-tuning, lr 4e-5 to 5e-5, AdamW, linear decay, effective batch 8-16, fp16, strong augmentation (blur/noise, brightness/contrast, slant/scale/shear, masking), 5-10 epochs with epoch chosen on writer-held-out validation; ablate LoRA (r 32) and decoder-only freezing, and the in-domain share of each epoch.
4. **Evaluation:** writer-disjoint K-fold; corpus CER case-sensitive primary; cluster/paired bootstrap CIs; IAM-test regression check for forgetting; learning curve over lines per writer; risk-coverage and ECE for line confidence; report review-routing rate.
5. **Report honestly:** author-reported gains above come from other languages/writers (Czech/German/Latin etc. historical and modern documents), not from exam answers.
6. **Compute plan:** pilot 200 steps on Colab T4 and Kaggle to measure seconds/step; run final jobs on Kaggle (weekly quota) with Colab pay-as-you-go as overflow; save checkpoints every epoch because sessions (12 h or 4 h) and quotas vary.

## Sources opened (primary unless marked)
- Kohut & Hradis, arXiv 2302.06308 (PDF text extracted locally) and arXiv 2503.19546 (HTML)
- TrOCR, arXiv 2109.10282 (PDF text extracted locally)
- MetaHTR, arXiv 2104.01876 (PDF text extracted locally)
- PyLaia LM paper, arXiv 2404.18722
- DiffusionPen, arXiv 2409.06065
- Medhanie & Ni, arXiv 2604.20813
- Slossberg et al., arXiv 2012.12643 (abstract)
- HF TrOCR docs, trocr-base-handwritten model card, HF evaluate CER README, jiwer docs
- Colab FAQ, Lightning pricing, McCormick Colab blog (third-party), naeyn/de-htr-web model card (non-peer-reviewed)
- Search-snippet-only (not opened): Huttner et al. PDF (403), Kaggle docs/posts, IAM FKI split table via summary, Bisani & Ney, Berg-Kirkpatrick et al., IBM confidence paper, Quebec records paper, Hukyl model card, HF forum thread
