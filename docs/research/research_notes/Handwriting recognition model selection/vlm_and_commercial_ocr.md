# VLM / end-to-end document OCR models and commercial OCR APIs for English handwriting (alternative fine-tuning candidates and baselines)

Researched 2026-11-18. Every figure below comes from a page opened this session; anything else is marked "not verified". Source types: [V] vendor/model-card claim, [I] independent/peer-reviewed-style paper (arXiv preprints are not peer-reviewed unless stated), [B] non-peer-reviewed blog/vendor-affiliated benchmark, [A] my own assessment.

## Comparison table (open models)

| Model / checkpoint | Params (as listed on card) | Licence (as on card) | Input / boxes | Handwriting evidence | Fine-tune / hardware evidence |
|---|---|---|---|---|---|
| Qwen2.5-VL-7B-Instruct | "8B" safetensors | Apache-2.0 | Page; can output bboxes/points as JSON | No handwriting number on card. OCRBench 864, DocVQA 95.7, CC_OCR 77.8 [V]. Zero-shot IAM (page-level), Qwen2-VL-7B (predecessor): CER 2.30% [I] | LoRA widely used; QLoRA example on 3B ~8 GB (secondary) |
| Qwen2.5-VL-3B-Instruct | "4B" safetensors | Not shown on fetched page (not verified; check card, I recall a non-Apache research licence for 3B but this is unverified) | Page; bboxes | None on card | Best T4 candidate (see Q4) |
| Qwen3-VL 2B/4B/8B/32B dense (+30B-A3B, 235B-A22B MoE) | 2B card lists 2B; 8B card lists "9B" | Apache-2.0 (2B and 8B cards verified; 4B per search snippet of HF card) | Page; bboxes (not checked in detail) | No handwriting numbers on 8B card. In independent test as general VLM, see hallucination section | Unsloth supports Qwen3-VL fine-tuning, free Colab notebooks (8B), 4-bit BnB uploads for 2B/4B/8B/32B [V] |
| PaddleOCR-VL (0.9B) | 1.0B listed | Apache-2.0 | Page parsing; text/table/formula/chart; bboxes not mentioned on card | Card shows a handwriting sample, no numbers. Vendor says PP-OCRv5 (0.07B) is "slightly inferior to multimodal solutions in handwritten English" [V] | Not verified; small enough for T4 [A] |
| PP-OCRv5 (PaddleOCR 3.0) | 0.07B | Not verified | Line/word detection + recognition, CPU-friendly | Vendor claim: 26% relative error reduction on non-standard handwriting, on self-built dataset (Chinese, Pinyin, English, Japanese) [V] | Not verified |
| DeepSeek-OCR | 3B | MIT | Page; grounding prompt exists, box format not documented on card | None on card | Card gives no VRAM or fine-tune guide; 132 community finetunes listed |
| GOT-OCR 2.0 | 0.7B | Apache-2.0 | Page/region; `ocr_box` argument, format not on card | Card does not mention handwriting | Training code on GitHub (not opened) |
| dots.ocr | 3B (1.7B LLM) | MIT | Page; outputs layout JSON with [x1,y1,x2,y2] bboxes per element | Card does not mention handwriting; OmniDocBench EN edit dist 0.125 (lower better) [V] | Not verified |
| olmOCR-2-7B-1025 | "8B" (Qwen2.5-VL-7B base) | Apache 2.0, "intended for research and educational use" under Ai2 responsible-use guidelines | Page; no boxes | No handwriting category in olmOCR-Bench; Old Scans 48.3, overall 82.3 [V] | Card recommends FP8 variant except for further fine-tuning; hardware not stated |
| Granite-Docling-258M | 0.3B | Apache 2.0 | Page; `<loc_>` tokens for location | No handwriting mention. Card warns T4 lacks bfloat16 (use float32) | Small; CPU plausible [A] |
| Florence-2-large | 0.8B | MIT | Region OCR with quadrilateral boxes (`OCR_WITH_REGION`) | Card does not mention handwriting; I found no independent handwriting number | Small; T4-feasible [A] |
| Nanonets-OCR2-3B | 4B listed (Qwen2.5-VL-3B base) | Not stated on card (not verified) | Page | Card: "trained on handwritten documents across multiple languages"; no benchmark [V] | Inherits 3B base |
| Surya (v. current repo) | 689M | Code Apache 2.0; weights "modified AI Pubs Open Rail-M", free for research/personal/startups under $5M funding or revenue [V] | Page; layout | Repo lists handwriting among "hard documents", routes to hosted API | Inference via vLLM/llama.cpp |
| docTR (Mindee) | small CRNN/PARSeq etc. | Apache 2.0 | Word detection + recognition | No handwriting models/datasets listed on README | Not documented on README |

Sources: [Qwen2.5-VL-7B](https://huggingface.co/Qwen/Qwen2.5-VL-7B-Instruct), [Qwen2.5-VL-3B](https://huggingface.co/Qwen/Qwen2.5-VL-3B-Instruct), [Qwen3-VL-8B](https://huggingface.co/Qwen/Qwen3-VL-8B-Instruct), [Qwen3-VL-2B](https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct), [PaddleOCR-VL](https://huggingface.co/PaddlePaddle/PaddleOCR-VL), [DeepSeek-OCR](https://huggingface.co/deepseek-ai/DeepSeek-OCR), [GOT-OCR2_0](https://huggingface.co/stepfun-ai/GOT-OCR2_0), [dots.ocr](https://huggingface.co/rednote-hilab/dots.ocr), [olmOCR-2](https://huggingface.co/allenai/olmOCR-2-7B-1025), [Granite-Docling](https://huggingface.co/ibm-granite/granite-docling-258M), [Florence-2-large](https://huggingface.co/microsoft/Florence-2-large), [Nanonets-OCR2-3B](https://huggingface.co/nanonets/Nanonets-OCR2-3B), [Surya](https://github.com/datalab-to/surya), [docTR](https://github.com/mindee/doctr), [PaddleOCR 3.0 report search result](https://arxiv.org/pdf/2507.05595).

Not verified at all (not opened): Donut/Nougat (known to be mainly printed, from background knowledge only), Marker licence, PaddleOCR-VL-1.5 licence, Qwen3-VL box output details.

## Comparison table (commercial APIs)

| API | Handwriting / boxes | Pricing seen (2026) | Student-data use |
|---|---|---|---|
| Google Cloud Vision DOCUMENT_TEXT_DETECTION | Handles handwriting with the same feature; boxes at page/block/paragraph/word/symbol level; handwriting language hint `en-t-i0-handwrit` | Not verified (pricing page fetch returned no table) | "Google does not use the content you send to train and improve our Cloud Vision features"; online calls processed in memory; async calls stored briefly (TTL a few hours) [V] |
| Azure AI Document Intelligence (Read) | Not verified from vendor page; no independent per-model numbers found | Free F0: 0-500 pages/month; Read S0 per-1000 price not shown on page (not verified) | Input and results stored 24 h then auto-deleted, deletable earlier via API; processed in the resource's region. Page does not explicitly address model training in the text I received (not verified) [V] |
| AWS Textract DetectDocumentText | Extracts text and handwriting | $0.0015/page for first 1M pages (US West Oregon); free tier 1,000 pages/month for 3 months (new customers) | May use content to improve services unless opted out via AWS Organizations AI services opt-out policy [V] |
| Gemini API | Not a dedicated OCR product; general VLM | Free tier exists for many models; e.g. `gemini-2.5-flash-lite` $0.10/$0.40 per 1M tokens in/out, `gemini-3.1-flash-lite` $0.25/$1.50, `gemini-3.8-flash` $0.75/$3.75 through 31 Dec 2026 then $1.50/$7.50; `gemini-3.1-pro-preview` no free tier. `gemini-2.5-flash` and `gemini-2.5-pro` listed as deprecated, routing to other models on 1 Dec 2026 | Free/unpaid tier: content used to "provide, improve, and develop Google products", human reviewers may read it, "Do not submit sensitive, confidential, or personal information". Paid (Cloud project with billing): not used to improve products. EEA/CH/UK: paid terms apply to free tier too. Users must be 18+ and client must not be directed at under-18s [V] |

Sources: [Vision handwriting doc](https://docs.cloud.google.com/vision/docs/handwriting), [Vision data usage](https://docs.cloud.google.com/vision/docs/data-usage), [Azure data privacy](https://learn.microsoft.com/en-us/azure/ai-foundry/responsible-ai/document-intelligence/data-privacy-security), [Azure pricing](https://azure.microsoft.com/en-us/pricing/details/ai-document-intelligence/), [Textract pricing](https://aws.amazon.com/textract/pricing/), [Textract FAQ](https://aws.amazon.com/textract/faqs/), [Gemini terms](https://aistudio.google.com/docs/terms), [Gemini pricing](https://aistudio.google.com/docs/pricing).

## Q1. Open models: handwriting evidence, licences, input and box output

### Takeaway
Licences are permissive for most candidates (Apache-2.0 or MIT), but almost no model card reports handwriting results, so handwriting evidence must come from third-party papers, which are thin and mostly cover older models (Qwen2-VL). Surya weights carry a revenue-limited custom licence and the Qwen2.5-VL-3B licence is unverified.

### Cited Findings
- Independent zero-shot page-level IAM test (Crosilla, Klic, Colavizza, arXiv 2503.15195, 116 IAM pages, Aachen split): Qwen2-VL-7B CER 2.30%, WER 4.20%; GPT-4o-mini 1.71% / 3.34%; GPT-4o 1.75% / 3.59%; Claude 3.5 Sonnet 1.75% / 3.55%; MiniCPM-V-2.6 2.02%; Pixtral-12B 2.92%; InternVL2-8B 25.15%; Transkribus "Text Titan I" 9.13% CER — [paper](https://arxiv.org/pdf/2503.15195v2)
- Same paper, RIMES (French modern): Qwen2-VL-7B 6.47% CER vs GPT-4o 1.69% and Claude 1.63%; Italian LAM: Qwen2-VL-7B 28.76% vs Claude 20.55%. The paper concludes modern English handwriting is handled well by MLLMs, with a pronounced English preference — [paper](https://arxiv.org/pdf/2503.15195v2)
- Contamination caveat: the paper tested for IAM memorisation with a masked-word cloze test (3 words masked on each of 5 IAM pages); the tested models got almost none right (Qwen2-VL-7B 2/300 across all datasets), which the authors say suggests the datasets were not part of pre-training; this is weak evidence only (small sample) — [paper](https://arxiv.org/pdf/2503.15195v2)
- OCRBench v2 includes a "handwritten content extraction" task built on private real exam-paper data with student information removed. Category-level Extraction F1 (not handwriting alone): Qwen2.5-VL-7B 80.2 (public English) / 64.8 (private English); Gemini 79.3 / 89.5 (Gemini-Pro in public, Gemini 1.5 Pro in private); GPT-4o 77.5 / 87.4. Paper states "GPT-4o fails to detect the characters in overlapping handwritten text" — [OCRBench v2](https://arxiv.org/html/2501.00321v2) (I read only the first 100k of 153k characters)
- WildHandBench (arXiv 2608.22959): 500 handwritten documents (free text, tables, formulas), four languages, nine scenarios, 18 models; best model 71.85% vs humans 77.09%; prior-driven errors are 63-91% of model errors vs 49% for humans — [abs](https://arxiv.org/abs/2608.22959). Per-model scores and CER not obtained.
- PaddleOCR 3.0 report (vendor): PP-OCRv5 lowers recognition error 26% on non-standard handwriting on a self-built set (Chinese/Pinyin/English/Japanese); admits it is slightly inferior to multimodal solutions on handwritten English — [search summary of arXiv 2507.05595](https://arxiv.org/pdf/2507.05595) (full tables not read)
- Box output: Qwen2.5-VL (JSON bboxes/points) per [card](https://huggingface.co/Qwen/Qwen2.5-VL-7B-Instruct); dots.ocr (`[x1,y1,x2,y2]` per layout element; also bbox-input grounding mode) per [card](https://huggingface.co/rednote-hilab/dots.ocr); Florence-2 `OCR_WITH_REGION` quadrilaterals per [card](https://huggingface.co/microsoft/Florence-2-large); Granite-Docling `<loc>` tokens per [card](https://huggingface.co/ibm-granite/granite-docling-258M).
- dots.ocr limitations (vendor): endless repetition on repeated special characters such as ellipses or underscores, not optimised for high throughput — [card](https://huggingface.co/rednote-hilab/dots.ocr)
- olmOCR-2 has no handwriting category in its benchmark — [card](https://huggingface.co/allenai/olmOCR-2-7B-1025)
- Surya's own README lists handwriting among hard documents and routes them to a hosted API — [repo](https://github.com/datalab-to/surya)

### Inferences
- [A] Qwen-family VLMs (page-level input, Apache-2.0, bboxes) are the strongest open candidates for English handwriting because they are the only open family with independent handwriting numbers (Qwen2-VL-7B at 2.3% IAM CER zero-shot). No such numbers exist for Qwen2.5-VL or Qwen3-VL in sources I opened.
- [A] OCR-specialised models (DeepSeek-OCR, GOT, dots.ocr, olmOCR, Granite-Docling, Florence-2, PaddleOCR-VL) are optimised for printed documents; absence of handwriting results on their cards means they should be treated as unproven for student handwriting until tested on a local sample.
- [A] IAM is a clean, line-ruled, single-writer-per-form benchmark; low IAM CER will overstate performance on phone-photographed exam answer sheets.

### Gaps
- No handwriting numbers for Qwen2.5-VL, Qwen3-VL, DeepSeek-OCR, GOT-OCR2.0, dots.ocr, Granite-Docling, Florence-2, Nanonets or PaddleOCR-VL on IAM/GNHK found (cards and papers I opened do not report them; GNHK evaluations of VLMs not found).
- Qwen2.5-VL-3B licence, Nanonets-OCR2-3B licence, PaddleOCR-VL-1.5 and Marker licences not verified. Donut/Nougat not opened.
- WildHandBench per-model results (which named models, e.g. Qwen3-VL scores) not obtained.
- CHURRO (arXiv 2509.19768) is a historical-document open-weight VLM; the PDF text was not read, so no figures taken from it.

## Q2. Hallucination / auto-correction by VLMs

### Takeaway
There is direct measured evidence that general-purpose VLMs rewrite rather than transcribe imperfect text, and that OCR-specialised VLMs reduce but do not remove this. Direct handwriting-specific rates are missing; the controlled study used rendered printed text.

### Cited Findings
- "Do VLMs Read or Rewrite?" (Lee, Mohta, Ak, Dimitriadis, Xu, Amazon; 1,706 READoc documents rendered as images, words perturbed with random, scrambled or visually similar characters): general VLMs drop up to 14% F1; OCR-specialised VLMs drop 0.2-8%; Tesseract about 1%. Qwen3-VL-4B F1 drop on arXiv visual perturbation -14.18, Qwen3-VL-235B -12.44, DeepSeek-OCR-v2 -8.49, MinerU2.5 -7.64, PaddleOCR-VL-1.5 -2.90, GLM-OCR -1.63, Tesseract -0.18 — [PDF](https://cdn.amazon.science/22/c4/5f90abc14ef6b4518ad3e1025112/scipub-approval152129-46367935-do-vlms-read-or-rewrite.pdf). Prompt used explicitly asked not to add text not in the document, and rewriting still occurred. Example given: "prbolem" returned as "problem". Printed rendered pages, not handwriting; date and venue not shown in the text I read.
- Same study, word level: of failed scrambled words on arXiv, Qwen3-VL-235B recovered the original unperturbed word 69.04% of the time; Qwen3-VL-4B 54.14% — [same PDF](https://cdn.amazon.science/22/c4/5f90abc14ef6b4518ad3e1025112/scipub-approval152129-46367935-do-vlms-read-or-rewrite.pdf)
- "Visual Merit or Linguistic Crutch? A Close Look at DeepSeek-OCR" (arXiv 2601.03714, Jan 2026): with semantic support removed, DeepSeek-OCR falls from about 90% to about 20%; pipeline OCR reported more robust than end-to-end; fewer visual tokens associated with more prior reliance; collapse around 10,000 text tokens — [abs](https://arxiv.org/abs/2601.03714)
- WildHandBench: model errors on handwriting are 63-91% prior-driven vs 49% for humans — [abs](https://arxiv.org/abs/2608.22959)
- Uruguayan historical documents (arXiv 2607.24077): VLMs beat traditional OCR on CER/WER but show orthographic normalisation, spurious content and fluent meaning-altering substitutions, especially on named entities; qualitative on the abstract page — [abs](https://arxiv.org/abs/2607.24077)
- Self-correction/post-correction on handwriting transcripts is unreliable: improvements inconsistent across datasets, all open-source models in the study got worse, best case GPT-4o on ICDAR2017 reduced CER by 8 points but output stayed unusable — [Crosilla et al.](https://arxiv.org/pdf/2503.15195v2)
- Arabic manuscripts study (arXiv 2608.22366): conditioning a VLM on OCR output degrades performance on "realistic student handwriting"; no scores on abstract page — [abs](https://arxiv.org/abs/2608.22366)
- ReViCo (arXiv 2608.27154) frames the opposite problem: VLMs frequently fail to perceive visual text accurately when asked to correct errors in images — [abs](https://arxiv.org/abs/2608.27154)

### Inferences
- [A] For a grading system that must not "fix" a student's spelling or complete half-written sentences, a general VLM transcription is a risk: it may output the intended word, inflating the apparent correctness of the answer. Mitigations to test: literal-transcription prompting plus per-word uncertainty flags, comparison with a pipeline OCR (detection + recognition) output, and routing disagreements to the teacher.
- [A] Spelling errors are rarely marked in subject answers, but wrong technical terms (e.g. a misspelled or different term) can change meaning; the measured effect is on printed text so handwriting rates remain unquantified.

### Gaps
- No study found that measures insertion/completion/normalisation rates specifically on handwritten English exam scripts. No hallucination rates for Qwen2.5-VL or Gemini on handwriting.
- The Amazon PDF's venue and date not confirmed.

## Q3. Commercial baselines: accuracy, price, privacy

### Takeaway
No peer-reviewed, independent handwriting comparison of Google Vision/Document AI, Azure Read, Textract and Gemini was found. Blog-level tests exist and conflict. Privacy terms differ sharply: Gemini free tier trains on content; Vision does not; Textract does unless opted out; Azure stores 24 h.

### Cited Findings
- [B] HackerNoon (Oleg Kokorin, CEO of Businessware Technologies, 10 Feb 2026), real hand-filled forms, dataset size not stated, field-level usability scoring, no numeric accuracy per model: best GPT-5 Mini and Gemini 2.5 Flash Lite; middle Azure, AWS, Claude Sonnet; weakest Google and Grok 4. Cost per 1,000 forms: Gemini 2.5 Flash Lite $0.37, GPT-5 Mini $5.06, Azure $10, Grok 4 $11.50, Claude Sonnet $18.70, Google $30, AWS $65. No hallucination discussion — [article](https://hackernoon.com/handwriting-vs-ai-real-performance-of-ai-on-handwritten-documents). Forms, not essays.
- [B] AIMultiple (vendor-affiliated blog) reports ~90% accuracy on 100 cursive samples with GPT-5, Gemini 3 Pro Preview and olmOCR-2-7B-1025-FP8 on top, and an earlier manuscript test where GPT-4o, Textract and Google Vision led — from search summary only, page not opened: [aimultiple.com](https://aimultiple.com/handwriting-recognition)
- Crosilla et al. (peer-review status not checked) show GPT-4o/Claude/Gemini-class models and Qwen2-VL beating Transkribus on modern English IAM — [paper](https://arxiv.org/pdf/2503.15195v2). They did not evaluate Google Vision, Azure or Textract.
- Gemini API: free tier covers Flash/Flash-Lite and 2.5 Pro; paid prices listed in table above; free tier content "Yes" used to improve products; paid "No" — [pricing](https://aistudio.google.com/docs/pricing), [terms](https://aistudio.google.com/docs/terms)
- Google Vision does not train on customer content — [data usage](https://docs.cloud.google.com/vision/docs/data-usage); Azure retains 24 h — [Azure doc](https://learn.microsoft.com/en-us/azure/ai-foundry/responsible-ai/document-intelligence/data-privacy-security); Textract opt-out needed — [FAQ](https://aws.amazon.com/textract/faqs/).

### Inferences
- [A] If the project's current Gemini API key is on an unpaid/free project, uploaded student scripts fall under the "may be used to improve products and human-reviewed" terms, and the terms say not to submit personal or confidential information. Use a billing-enabled Cloud project for any real student data, or anonymise/crop out names and IDs before upload. Terms also require API clients to not be aimed at under-18s; teacher-facing upload of student work is a legal question for the project to check (not a legal conclusion).
- [A] Textract, Vision and Azure return word-level text with boxes and no semantic "correction" (Vision/Azure/Textract are pipeline OCR; behaviour on handwriting inferred from architecture, not measured here), so they are useful cheap baselines and as a second opinion to detect VLM rewriting.

### Gaps
- Google Vision per-1,000 price and Azure Read per-1,000 price not verified (pages returned no figures).
- Azure and Google Document AI model-training terms for Azure not explicit in text received; Document AI (distinct from Vision) not examined.
- No independent numeric handwriting accuracy for Google/Azure/AWS.

## Q4. Fine-tuning feasibility on free GPUs (T4 16 GB / P100)

### Takeaway
LoRA/QLoRA on 2-4B-class VLMs (Qwen2.5-VL-3B, Qwen3-VL-2B/4B, small OCR models under 1B) is realistic on a 16 GB T4; 7-8B needs 4-bit and is borderline; 30B+ needs A100-class. Evidence is mostly secondary.

### Cited Findings
- QLoRA of Qwen2.5-VL-3B (4-bit NF4, bf16 compute) with an Arabic-English HTR base: test CER 0.169 to 0.081 and about 8 GB VRAM reported; the base was already an HTR-adapted model and training data included IAM — [Ketaba-OCR model page, NakbaNLP 2026 shared-task system](https://hface.pages.dev/HassanB4/Ketab-OCR-LoRA) (seen via search snippet only)
- A NakbaNLP paper used Qwen2-VL-2B with LoRA on a single Tesla T4 16 GB; best CER 0.10 on Arabic handwriting — search snippet, [ACL 2026 nakbanlp 1.43](https://aclanthology.org/2026.nakbanlp-1.43.pdf) (paper itself not opened)
- A Vietnamese handwriting LoRA (Qwen2-VL-1.2B derivative) used A100-40GB — search snippet
- Roboflow tutorial fine-tunes Qwen2.5-VL with LoRA and 4-bit quantisation on a Colab T4 (structured-JSON task) — [blog](https://blog.roboflow.com/fine-tune-qwen-2-5/)
- Qwen-VL fine-tuning repo warns not to combine quantisation (--bits 4/8) with vision-tower training — [repo](https://github.com/2U1/Qwen-VL-Series-Finetune) (via search snippet)
- Unsloth: supports Qwen3-VL fine-tuning, claims 1.7x faster with 60% less VRAM (baseline unspecified), free Colab notebooks for Qwen3-VL-8B; dense 2B/4B/8B/32B and MoE 30B-A3B/235B-A22B; 4-bit uploads for 2B/4B/8B/32B; no absolute VRAM table — [docs](https://unsloth.ai/docs/models/qwen3-vl-how-to-run-and-fine-tune). Free notebooks are Colab only per page (Kaggle not mentioned).
- Granite-Docling: T4 lacks bfloat16 support and can emit garbage unless float32 — [card](https://huggingface.co/ibm-granite/granite-docling-258M). Relevant to every bf16 model on T4.
- olmOCR card recommends FP8 variant except for further fine-tuning — [card](https://huggingface.co/allenai/olmOCR-2-7B-1025)

### Inferences
- [A] Candidates ranked for a T4: Qwen3-VL-2B/4B and Qwen2.5-VL-3B (QLoRA, language-model-only adapters, image resolution capped) first; Florence-2-large (0.8B), GOT-OCR2.0 (0.7B), PaddleOCR-VL (~1B) feasible; DeepSeek-OCR, dots.ocr (3B) probably feasible with 4-bit but not verified; Qwen2.5-VL-7B/Qwen3-VL-8B and olmOCR-7B borderline on 16 GB and slow; Qwen3-VL-32B and MoEs need A100-class.
- [A] T4 has no bf16: use fp16 or fp32 compute, which may cause numerical issues in some models; P100 also lacks bf16.
- CPU inference: sub-1B models (Granite-Docling 0.3B, Florence-2 0.8B, GOT 0.7B, PaddleOCR PP-OCRv5 0.07B, docTR) are plausible on CPU; 3B+ VLMs would be slow (not measured, not verified). Surya documents llama.cpp/mlx CPU/Apple paths.

### Gaps
- No measured VRAM/time numbers for LoRA on Qwen3-VL or DeepSeek-OCR/dots.ocr from pages I opened; Kaggle-specific notebooks not found.
- No result showing fine-tuned Qwen2.5-VL on English exam handwriting; no GNHK fine-tuning results found.
