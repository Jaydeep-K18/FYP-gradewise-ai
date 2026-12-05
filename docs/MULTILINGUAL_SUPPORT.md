# Multilingual support: English, Hindi, Marathi, Gujarati

Last updated: 2026-12-05. Owner's decision (2026-12-04): **be honest about limits.**
- Add an answer-language setting.
- Route non-English scripts to the teacher instead of misreading them.
- Test AI grading on typed Hindi, Marathi and Gujarati answers.
- Write a roadmap for reading Indic handwriting.

## 1. Support matrix

| Capability | English | Hindi (Devanagari) | Marathi (Devanagari) | Gujarati | Hindi–English mix |
|---|---|---|---|---|---|
| Read handwriting (our HTR) | **Yes** (measured, §4) | **No** | **No** | **No** | English words only |
| What happens to a handwritten paper | Read, graded, routed | Not read. Every question gets *required* review, "script not supported" | same | same | Read. Every answer gets a *recommended* review warning that non-English words may be missing |
| Teacher types the answer in, AI suggests marks | Yes | **Yes, tested** (§3) | **Yes, tested** | **Yes, tested** | **Yes, tested** (1 answer) |
| Evidence quotes checked against the answer text | Yes | **Yes** (combining marks kept, §2) | Yes | Yes | Yes |
| Rubric / question paper language | English | English rubric tested; Hindi rubric not tested | same | same | English |
| CSV export opens correctly in Excel | Yes | **Yes** (UTF-8 BOM added) | Yes | Yes | Yes |
| Question-paper import (Gemini) | Yes | Not tested | Not tested | Not tested | Not tested |
| Interface language | English | — | — | — | — |

## 2. What was implemented

- **Answer-language setting per assessment** (`answerLanguage`: English, mixed, Hindi, Marathi, Gujarati; default English). It is shown on the assessment form with a hint saying what will happen.
- **Language-aware processing** (`server/src/pipeline/process.ts`). For Hindi, Marathi or Gujarati assessments, the paper is not sent to the handwriting model.
  - Every answer is stored as `notRead: 'script_not_supported'`, with no marks suggested.
  - Each answer is routed to *required* review with the reason `SCRIPT_NOT_SUPPORTED`. The teacher reads the scan and either marks it or types the answer in.
  - This avoids the worse failure: an English model reading Devanagari as confident English nonsense and an AI grading that.
- **Mixed assessments** are read. Every answer also gets a *recommended* `SCRIPT_NOT_SUPPORTED` reason saying non-English words may be missing or misread.
- **Typing in or correcting an answer** (`PUT /api/evaluations/:id/answer-text`). This is how a Hindi, Marathi or Gujarati answer gets an AI suggestion. See `docs/HTR_AND_EXTRACTION_IMPROVEMENTS.md` §7.
- **Unicode-correct text matching.** Normalisation used to strip combining marks, which removed Devanagari and Gujarati vowel signs (मात्रा). So "दान" and "दिन" compared equal, and an evidence quote could be "found" in the wrong words. Combining marks (`\p{M}`) are now kept; unit tests cover Hindi, Marathi and Gujarati quotes.
- **CSV export with a UTF-8 byte-order mark**, so Excel shows Indic names and text instead of mojibake.

## 3. Tested: AI grading of typed Indic answers

`server/scripts/eval-grading.ts multilingual` grades constructed typed answers through the real Gemini grader (prompt `grade-v1`, one question per call, temperature 0), exactly as a teacher-typed answer would be.

- **Data.** `server/scripts/fixtures/multilingual-typed-answers.json`, **constructed by the developers, not student work**.
  - 2 questions with English rubrics: photosynthesis, 3 marks, 3 criteria; Newton's first law, 2 marks, 2 criteria.
  - Each has a full, a partial and a wrong answer, written with the same content in English, Hindi, Marathi and Gujarati, plus one Hindi–English code-mixed answer.
  - The "intended" mark is the authors' judgement of the content, not a teacher's mark.

| Language | Answers | Marks equal to intended | Same marks as the English version | Evidence quotes found verbatim in the answer | Review level |
|---|---|---|---|---|---|
| English | 6 | 6 | — | 9 / 9 | all routine |
| Hindi | 6 | 6 | 6 / 6 | 9 / 9 | all routine |
| Marathi | 6 | 6 | 6 / 6 | 8 / 8 | all routine |
| Gujarati | 6 | 6 | 6 / 6 | 8 / 8 | all routine |
| Hindi–English mix | 1 | 1 | 1 / 1 | 3 / 3 | routine |

Report: `htr/results/grading/multilingual-2026-12-04T18-24-19.json`. 26 calls, served by `gemini-3.5-flash-lite` and `gemini-3.8-flash`.

**What this shows.** For typed answers, the grader judges meaning across these languages against an English rubric. It quotes evidence in the answer's own script without translating it, so the deterministic quote check works. No prompt change was needed, so the prompt stays `grade-v1`.

**What it does not show.**
- 25 short, clear-cut answers are a smoke test, not an accuracy estimate.
- It does not test handwriting, rubrics written in Indic languages, long answers, or subtle partial credit.
- It does not test grading agreement with a real teacher.

## 4. Why the handwriting model reads English only

- TrOCR's tokenizer has no Devanagari or Gujarati characters. The model cannot output them, however it is fine-tuned.
- All training and evaluation data (GNHK, CVL, IAM pretraining) is English.
- Measured English accuracy: `docs/HTR_AND_EXTRACTION_IMPROVEMENTS.md` §2.

## 5. Roadmap for reading Indic handwriting (future work)

| Step | What | Data / tools (verification status) |
|---|---|---|
| 1 | Line-level ground truth from consenting students writing Hindi, Marathi and Gujarati answers, using the existing Handwriting data workflow (consent, verbatim transcription, releases) | The annotation workspace already supports any Unicode text |
| 2 | Word-level pretraining data | **IIIT-INDIC-HW-WORDS** (Gongidi & Jawahar, ICDAR 2021): about 872K words, 135 writers, 8 scripts including **Gujarati**; listed as CC BY 4.0 on the ILOCR portal. **IIIT-HW-Dev** (Devanagari, earlier IIIT release). Licences to be confirmed before use |
| 3 | Line-level Devanagari data | **No modern line-level Hindi/Marathi handwriting dataset with an open licence was found** in a quick search (2026-12-05). AnciDev (BHASHA 2025) has 3,000 lines of *ancient* manuscripts; DohaScript (arXiv 2602.18089, 2026) is 531 writers copying the same 89 Hindi words. So step 1 is essential |
| 4 | Model | A recogniser with an Indic character set: a CTC model (PyLaia-style, works with any alphabet) trained on step 2 and fine-tuned on step 1, or a TrOCR variant with a new decoder vocabulary. Select by CER on held-out contributor writers |
| 5 | Script detection per line | Route each line to the English or the Indic recogniser. Needed for mixed answers |
| 6 | Evaluation | CER/WER per script and per writer, the same confidence analysis as for English, and the same "never routine if reading was doubtful" rule |

Until then, Indic answers are read by the teacher, who can type them in to get an AI suggestion.

## Sources

- [IIIT-INDIC-HW-WORDS project page (CVIT, IIIT Hyderabad)](https://cvit.iiit.ac.in/research/projects/cvit-projects/iiit-indic-hw-words) · [paper](https://cdn.iiit.ac.in/cdn/cvit.iiit.ac.in/images/ConferencePapers/2021/iiit-indic-hw-words.pdf) · [ILOCR dataset listing](https://ilocr.iiit.ac.in/dataset/17/)
- [AnciDev, BHASHA 2025](https://aclanthology.org/2025.bhasha-1.8/)
- [DohaScript, arXiv 2602.18089](https://arxiv.org/abs/2602.18089)
