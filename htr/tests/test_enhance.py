"""Line-crop cleaning (enhance.py). Drawn shapes only: these check the image operations, not reading."""
import json

import cv2
import numpy as np

from gradewise_htr.enhance import calibration_file, clean_line, rule_pixels, _flatten, _levels
from gradewise_htr.service import Calibrator


def _crop(rule=True, stroke=True, shade=False):
    img = np.full((60, 400), 235, np.uint8)
    if shade:  # uneven light, as in a phone photo
        img = (img * np.linspace(0.75, 1.0, 400)[None, :]).astype(np.uint8)
    if rule:
        cv2.line(img, (0, 45), (399, 45), 150, 2)      # printed rule, lighter than ink
    if stroke:
        cv2.line(img, (200, 10), (200, 55), 40, 3)      # a pen stroke crossing the rule
        cv2.circle(img, (120, 30), 10, 40, 3)           # a letter-like loop away from the rule
    return img


def test_none_returns_the_crop_unchanged():
    img = _crop()
    assert clean_line(img, "none") is img


def test_flat_evens_out_the_paper_and_keeps_the_ink_dark():
    out = clean_line(_crop(shade=True), "flat")
    paper = out[5:20, 300:400]
    assert paper.min() > 230 and paper.max() - paper.min() < 15   # uniform white paper
    assert out[30, 200] < 60                                       # the stroke is still dark


def test_rule_is_erased_between_letters_but_not_where_a_stroke_crosses_it():
    img = _crop()
    norm = _flatten(img)
    ink, paper = _levels(norm)
    mask = rule_pixels(norm, ink + 0.8 * (paper - ink))
    assert mask[44:47, 300:390].mean() > 0.5        # the rule between letters is found
    assert not mask[40:50, 197:204].any()           # where the stroke crosses, nothing is erased
    out = clean_line(img, "rules")
    assert out[45, 350] > 200 and out[45, 200] < 80


def test_blank_crop_is_not_stretched_into_noise():
    img = np.full((40, 200), 230, np.uint8)
    img[::7, ::11] = 222
    out = clean_line(img, "both")
    assert out.min() > 200


def test_each_mode_has_its_own_calibration_file(tmp_path):
    assert calibration_file("none") == "calibration.json"
    assert calibration_file("flat") == "calibration-flat.json"
    (tmp_path / "calibration-flat.json").write_text(json.dumps(
        {"features": ["mean_logprob", "min_prob", "log_len"], "coef": [1.0, 0.0, 0.0], "intercept": 0.0, "lowThreshold": 0.7}))
    assert Calibrator(str(tmp_path), "flat").calibrated
    assert not Calibrator(str(tmp_path), "none").calibrated

