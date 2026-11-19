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
