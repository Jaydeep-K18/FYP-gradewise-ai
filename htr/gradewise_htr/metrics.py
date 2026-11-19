"""Recognition metrics: corpus-level CER/WER, writer-level bootstrap intervals,
spelling-preservation and hallucination indicators.

CER/WER are corpus-level (total edits / total reference units), not the mean of
per-line rates, so long lines weigh more than short ones, as is standard.
"""
from __future__ import annotations

import random
from dataclasses import dataclass
from typing import Iterable, Sequence

import jiwer
from rapidfuzz.distance import Levenshtein

from .textnorm import NORMALISERS


@dataclass
class Sample:
    ref: str
    hyp: str
    writer: str = "?"


def _char_counts(ref: str, hyp: str) -> tuple[int, int]:
    return Levenshtein.distance(ref, hyp), len(ref)


def _word_counts(ref: str, hyp: str) -> tuple[int, int]:
    r, h = ref.split(), hyp.split()
    return Levenshtein.distance(r, h), len(r)


def error_counts(samples: Sequence[Sample], norm: str = "strict") -> dict:
    f = NORMALISERS[norm]
    ce = cn = we = wn = 0
    for s in samples:
        r, h = f(s.ref), f(s.hyp)
        e, n = _char_counts(r, h); ce += e; cn += n
        e, n = _word_counts(r, h); we += e; wn += n
    return {"char_edits": ce, "chars": cn, "word_edits": we, "words": wn}


def cer_wer(samples: Sequence[Sample], norm: str = "strict") -> tuple[float, float]:
    c = error_counts(samples, norm)
    return c["char_edits"] / max(c["chars"], 1), c["word_edits"] / max(c["words"], 1)


def writer_bootstrap(samples: Sequence[Sample], norm: str = "strict", iters: int = 2000,
                     seed: int = 13) -> dict:
    """95% CI by resampling WRITERS with replacement (lines of one writer are
    correlated, so resampling lines would understate uncertainty)."""
    by_writer: dict[str, list[Sample]] = {}
    for s in samples:
        by_writer.setdefault(s.writer, []).append(s)
    writers = sorted(by_writer)
    counts = {w: error_counts(by_writer[w], norm) for w in writers}
    rng = random.Random(seed)
    cers, wers = [], []
    for _ in range(iters):
        pick = [rng.choice(writers) for _ in writers]
        ce = sum(counts[w]["char_edits"] for w in pick); cn = sum(counts[w]["chars"] for w in pick)
        we = sum(counts[w]["word_edits"] for w in pick); wn = sum(counts[w]["words"] for w in pick)
        cers.append(ce / max(cn, 1)); wers.append(we / max(wn, 1))
    cers.sort(); wers.sort()
    lo, hi = int(0.025 * iters), int(0.975 * iters) - 1
    return {"writers": len(writers), "cer_ci95": [cers[lo], cers[hi]], "wer_ci95": [wers[lo], wers[hi]]}


def paired_bootstrap(a: Sequence[Sample], b: Sequence[Sample], norm: str = "strict",
                     iters: int = 2000, seed: int = 13) -> dict:
    """Writer-level paired bootstrap of CER(a) - CER(b) on the SAME references.
    Returns the observed difference, its 95% CI and the share of resamples in
    which b is not better than a (a one-sided p-value for 'b improves on a')."""
    assert len(a) == len(b)
    idx: dict[str, list[int]] = {}
    for i, s in enumerate(a):
        idx.setdefault(s.writer, []).append(i)
    writers = sorted(idx)
    ca = {w: error_counts([a[i] for i in idx[w]], norm) for w in writers}
    cb = {w: error_counts([b[i] for i in idx[w]], norm) for w in writers}
    rng = random.Random(seed)

    def cer(c, ws):
        return sum(c[w]["char_edits"] for w in ws) / max(sum(c[w]["chars"] for w in ws), 1)

    obs = cer(ca, writers) - cer(cb, writers)
    diffs = []
    for _ in range(iters):
        pick = [rng.choice(writers) for _ in writers]
        diffs.append(cer(ca, pick) - cer(cb, pick))
    diffs.sort()
    return {"cer_diff": obs, "ci95": [diffs[int(0.025 * iters)], diffs[int(0.975 * iters) - 1]],
            "p_not_better": sum(d <= 0 for d in diffs) / iters, "writers": len(writers)}


# ---- verbatim fidelity -------------------------------------------------------

def _align_words(ref: list[str], hyp: list[str]):
    out = jiwer.process_words(" ".join(ref) or "∅", " ".join(hyp) or "∅")
    return out.alignments[0]


def fidelity(samples: Iterable[Sample]) -> dict:
    """Word-level indicators that matter for grading evidence:
    - word_accuracy:  share of reference words reproduced exactly (case-sensitive)
    - insertion_rate: inserted hypothesis words per reference word (hallucination)
    - substitution_rate, deletion_rate
    Spelling preservation for KNOWN misspellings is computed separately by
    `misspelling_preservation` because it needs a list of intended misspellings.
    """
    hits = subs = dels = ins = n = 0
    for s in samples:
        r, h = s.ref.split(), s.hyp.split()
        if not r and not h:
            continue
        if not r:
            ins += len(h); continue
        if not h:
            dels += len(r); n += len(r); continue
        o = jiwer.process_words(" ".join(r), " ".join(h))
        hits += o.hits; subs += o.substitutions; dels += o.deletions; ins += o.insertions
        n += len(r)
    n = max(n, 1)
    return {"word_accuracy": hits / n, "substitution_rate": subs / n, "deletion_rate": dels / n,
            "insertion_rate": ins / n, "ref_words": n}


def misspelling_preservation(samples: Iterable[Sample], is_word) -> dict:
    """For every reference token that is NOT a dictionary word (per `is_word`),
    check whether the hypothesis reproduced it verbatim at the aligned position.
    A recogniser with a strong language prior 'fixes' such tokens; that is a
    failure for grading because the evidence no longer matches the paper."""
    total = kept = corrected_to_word = 0
    for s in samples:
        r, h = s.ref.split(), s.hyp.split()
        if not r or not h:
            continue
        o = jiwer.process_words(" ".join(r), " ".join(h))
        for chunk in o.alignments[0]:
            for k in range(chunk.ref_end_idx - chunk.ref_start_idx):
                tok = r[chunk.ref_start_idx + k]
                core = tok.strip(".,;:!?()[]\"'")
                if not core.isalpha() or is_word(core.lower()):
                    continue
                total += 1
                if chunk.type == "equal":
                    kept += 1
                elif chunk.type == "substitute":
                    hj = chunk.hyp_start_idx + k
                    if hj < chunk.hyp_end_idx and is_word(h[hj].strip(".,;:!?()[]\"'").lower()):
                        corrected_to_word += 1
    return {"non_dictionary_tokens": total, "preserved": kept,
            "preservation_rate": kept / total if total else None,
            "replaced_by_dictionary_word": corrected_to_word}
