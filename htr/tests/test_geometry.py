"""Geometry and calibration helpers (boxes and numbers only; no handwriting data)."""
import json
import math

from gradewise_htr.segment import _Box, _chain, _merge_chains
from gradewise_htr.service import Calibrator, _to_original


def box(x0, x1, yc, h=40, slope=0.0):
    w = x1 - x0
    return _Box(x0, x1, yc - h / 2, yc + h / 2, yc, yc + slope * w)


def test_chain_follows_one_row_and_separates_rows():
    boxes = [box(100, 300, 500), box(320, 500, 502), box(100, 300, 600), box(320, 520, 598)]
    chains = _chain(boxes, 40)
    assert sorted(len(c) for c in chains) == [2, 2]
    rows = sorted(round(sum((b.yl + b.yr) / 2 for b in c) / len(c)) for c in chains)
    assert rows == [501, 599]


def test_merge_joins_margin_label_but_not_next_row():
    label, text, below = box(20, 60, 500), box(220, 900, 505), box(220, 900, 600)
    merged = _merge_chains([[label], [text], [below]], 40)
    assert sorted(len(c) for c in merged) == [1, 2]


def test_to_original_without_skew_is_normalised_box():
    assert _to_original((100, 200, 300, 50), 0.0, 1000, 2000) == [100, 100, 125, 400]


def test_to_original_with_skew_stays_inside_page():
    b = _to_original((400, 900, 200, 40), 3.0, 1000, 2000)
    assert 0 <= b[0] < b[2] <= 1000 and 0 <= b[1] < b[3] <= 1000


def test_uncalibrated_confidence_is_geometric_mean_probability(tmp_path):
    cal = Calibrator(str(tmp_path))
    assert not cal.calibrated
    assert math.isclose(cal(-0.5, 0.2, 10), math.exp(-0.5))


def test_calibrated_confidence_uses_fitted_logistic(tmp_path):
    (tmp_path / "calibration.json").write_text(json.dumps({
        "type": "logistic", "features": ["mean_logprob", "min_prob", "log_len"],
        "coef": [2.0, 1.0, 0.0], "intercept": 0.5, "lowThreshold": 0.7}))
    cal = Calibrator(str(tmp_path))
    assert cal.calibrated and cal.low_threshold == 0.7
    assert math.isclose(cal(-0.1, 0.5, 20), 1 / (1 + math.exp(-(0.5 + 2 * -0.1 + 0.5))))


def test_cascade_keeps_the_more_confident_reading_and_fast_wins_ties():
    from gradewise_htr.cascade import choose
    fast, main = {"hyp": "a"}, {"hyp": "b"}
    assert choose(fast, 0.4, main, 0.7)[2] == "main"
    assert choose(fast, 0.7, main, 0.4)[2] == "fast"
    assert choose(fast, 0.5, main, 0.5)[2] == "fast"
    assert choose(fast, 0.5, None, None)[2] == "fast"


def test_service_cascade_rereads_only_uncertain_lines(monkeypatch, tmp_path):
    from gradewise_htr import service

    class Rec:
        def __init__(self, version, p):  # p: line id -> geometric-mean token probability
            self.version, self.p, self.seen = version, p, []

        def recognize(self, images, batch_size=8):
            self.seen += images
            return [{"text": f"{self.version}-{i}", "mean_logprob": math.log(self.p[i]), "min_prob": 0.5} for i in images]

    fast = Rec("small", {0: 0.95, 1: 0.5, 2: 0.6})
    main = Rec("base", {1: 0.8, 2: 0.3})
    cal = Calibrator(str(tmp_path))  # uncalibrated: confidence = exp(mean_logprob)
    monkeypatch.setattr(service, "_get", lambda: ((main, cal), (fast, cal)))
    monkeypatch.setattr(service, "CASCADE_T", 0.9)
    monkeypatch.setattr(service, "ENHANCE", "none")  # the stand-in "images" are ids, not pixels
    out = service.recognise_lines([0, 1, 2])
    assert main.seen == [1, 2]  # the confident line is not re-read
    assert [o[0]["text"] for o in out] == ["small-0", "base-1", "small-2"]  # more confident reading wins
    assert [o[3] for o in out] == ["small", "base", "small"]


def test_vertical_rule_mask_finds_tilted_margin_line_not_short_strokes():
    import cv2
    import numpy as np
    from gradewise_htr.preprocess import vertical_rule_mask
    ink = np.zeros((1600, 800), np.uint8)
    cv2.line(ink, (200, 50), (215, 1550), 255, 2)   # margin line leaning ~0.6 degrees
    cv2.line(ink, (500, 400), (500, 460), 255, 2)   # a 60 px handwriting stroke
    m = vertical_rule_mask(ink) > 0
    assert m[800, 205:212].any()
    assert not m[420, 495:506].any()


def test_wise_selection_prefers_larger_alpha_within_tolerance():
    from gradewise_htr.select_wise import choose
    assert choose({"0.50": 0.1096, "0.75": 0.1054, "1.00": 0.1226}) == "0.75"
    assert choose({"0.50": 0.1050, "0.75": 0.1065}) == "0.75"   # 0.15 pts apart: tie -> larger alpha
    assert choose({"0.50": 0.1000, "0.75": 0.1030}) == "0.50"   # 0.3 pts apart: lower score wins


def test_service_stops_reading_when_the_caller_has_gone(monkeypatch):
    import threading
    from gradewise_htr import service

    read = []
    monkeypatch.setattr(service, "segment_page", lambda rgb: read.append(rgb) or (_ for _ in ()).throw(AssertionError("read")))
    gone = threading.Event()
    gone.set()
    assert service._read_pages([type("P", (), {"rgb": 1, "number": 1})()], gone) is None
    assert read == []                      # no page was read for a caller that disconnected
    assert service._lock.acquire(timeout=0.1)  # and the recogniser is free for the next paper
    service._lock.release()


def test_service_reports_pages_read_while_a_paper_is_open(monkeypatch):
    import threading
    from fastapi import HTTPException
    from gradewise_htr import service

    class Seg:
        rgb = __import__("numpy").zeros((10, 10, 3), "uint8")
        lines, figures, skew_deg, ink_coverage = [], [], 0.0, 1.0

    monkeypatch.setattr(service, "segment_page", lambda rgb: Seg())
    calls = []
    pages = [type("P", (), {"rgb": 1, "number": n})() for n in (1, 2)]
    out = service._read_pages(pages, threading.Event(), lambda read, waiting: calls.append((read, waiting)))
    assert len(out) == 2
    assert calls == [(0, True), (0, False), (1, False), (2, False)]  # waiting, started, then each page
    try:
        service.progress("not-a-request")
        raise AssertionError("expected 404")
    except HTTPException as e:
        assert e.status_code == 404
