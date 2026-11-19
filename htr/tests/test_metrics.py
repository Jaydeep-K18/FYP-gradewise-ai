"""Unit tests for scoring code (strings only; no handwriting data)."""
from gradewise_htr.metrics import Sample, cer_wer, error_counts, fidelity, misspelling_preservation, paired_bootstrap, writer_bootstrap
from gradewise_htr.textnorm import content, strict
from gradewise_htr.evaluate import auroc


def test_normalisation_keeps_spelling_and_case_in_strict():
    assert strict("  Teh  “quick” fox – ok ") == 'Teh "quick" fox - ok'
    assert content("Teh, Quick!  fox") == "teh quick fox"


def test_corpus_level_cer_wer():
    s = [Sample("abcd", "abed", "w1"), Sample("hello world", "hello word", "w2")]
    c = error_counts(s, "strict")
    assert c["char_edits"] == 2 and c["chars"] == 15
    cer, wer = cer_wer(s, "strict")
    assert abs(cer - 2 / 15) < 1e-9 and abs(wer - 2 / 3) < 1e-9


def test_content_normalisation_ignores_case_and_punctuation():
    s = [Sample("Hello, World.", "hello world", "w")]
    assert cer_wer(s, "strict")[0] > 0
    assert cer_wer(s, "content") == (0.0, 0.0)


def test_bootstrap_ci_contains_point_estimate():
    s = [Sample("aaaa", "aaab", f"w{i % 5}") for i in range(50)] + [Sample("bbbb", "bbbb", "w9")] * 10
    ci = writer_bootstrap(s, iters=500)
    cer = cer_wer(s)[0]
    assert ci["cer_ci95"][0] <= cer <= ci["cer_ci95"][1]
    assert ci["writers"] == 6


def test_paired_bootstrap_detects_clear_improvement():
    refs = [f"line number {i}" for i in range(40)]
    a = [Sample(r, r.replace("number", "numbr"), f"w{i % 8}") for i, r in enumerate(refs)]
    b = [Sample(r, r, f"w{i % 8}") for i, r in enumerate(refs)]
    out = paired_bootstrap(a, b, iters=500)
    assert out["cer_diff"] > 0 and out["p_not_better"] == 0


def test_fidelity_counts_insertions_as_hallucination():
    f = fidelity([Sample("the cat sat", "the big cat sat", "w")])
    assert f["insertion_rate"] == 1 / 3 and f["word_accuracy"] == 1.0


def test_misspelling_preservation():
    words = {"the", "membership", "period", "of"}
    is_word = lambda w: w in words
    kept = misspelling_preservation([Sample("period of memtorship", "period of memtorship", "w")], is_word)
    fixed = misspelling_preservation([Sample("period of memtorship", "period of membership", "w")], is_word)
    assert kept["preservation_rate"] == 1.0
    assert fixed["preservation_rate"] == 0.0 and fixed["replaced_by_dictionary_word"] == 1


def test_auroc_low_score_flags_bad_lines():
    scores = [-2.0, -1.5, -0.1, -0.05]
    bad = [True, True, False, False]
    assert auroc(scores, bad) == 1.0
    assert auroc([0.0, 0.0], [True, False]) == 0.5
