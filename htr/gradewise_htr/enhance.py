"""Line-crop cleaning before recognition (experiment E7, docs/research/htr-experiments.md).

Real exam pages put things into a line crop that are not writing: notebook rules running under the
words, faint text showing through from the back of the sheet, and uneven light. The recogniser was
never told to ignore them. These steps remove them without binarising (binarising destroys faint
strokes, see preprocess.py):

- flatten: divide by the crop's own background estimate, so paper becomes uniformly white.
- faint:   pixels clearly lighter than the ink fade towards white (show-through, pencil guides).
- rules:   long horizontal strokes are whitened, except where a pen stroke crosses them.

Nothing here changes what is written: a stroke that is as dark as the ink stays as it is.
"""
from __future__ import annotations

import cv2
import numpy as np

MODES = ("none", "flat", "faint", "rules", "both")


def calibration_file(enhance: str = "none") -> str:
    """A model's confidence calibration depends on the crops it was fitted on: one file per cleaning mode."""
    return "calibration.json" if enhance in ("", "none") else f"calibration-{enhance}.json"


def _flatten(gray: np.ndarray) -> np.ndarray:
    h = gray.shape[0]
    k = max(7, (h // 3) | 1)
    bg = cv2.dilate(gray, np.ones((5, 5), np.uint8))       # thin ink drops out of the background
    bg = cv2.medianBlur(bg, min(k, 255))
    return cv2.divide(gray, np.maximum(bg, 1), scale=255)


def _levels(norm: np.ndarray) -> tuple[float, float]:
    """(ink level, paper level). Ink is a minority of a line crop's pixels, so a low percentile is
    ink and the 60th percentile is paper."""
    return float(np.percentile(norm, 3)), float(np.percentile(norm, 60))


def rule_pixels(norm: np.ndarray, threshold: float) -> np.ndarray:
    """Boolean mask of horizontal rule pixels that no pen stroke crosses. Rules are printed lighter
    than pen ink and break up when thresholded, so they are found on a lighter threshold after
    bridging small horizontal gaps. Longer than 4 line heights: a minus sign or fraction bar is not."""
    h, w = norm.shape
    ink = (norm < threshold).astype(np.uint8)
    bridged = cv2.morphologyEx(ink, cv2.MORPH_CLOSE, np.ones((1, 9), np.uint8))
    length = int(max(40, min(w * 0.3, 4 * h)))
    rules = np.zeros_like(ink)
    for dy in (-3, -2, -1, 0, 1, 2, 3):                      # crops are straightened; rules lean a little
        k = np.zeros((2 * abs(dy) + 1, length), np.uint8)
        cv2.line(k, (0, abs(dy) - dy), (length - 1, abs(dy) + dy), 1, 1)
        rules |= cv2.morphologyEx(bridged, cv2.MORPH_OPEN, k)
    if not rules.any():
        return np.zeros_like(ink, dtype=bool)
    rules = (cv2.dilate(rules, np.ones((3, 1), np.uint8)) & ink) > 0
    # Only the stretches of rule between letters are erased. A rule pixel with ink just above or
    # below it (beyond the rule's own thickness) is part of a letter crossing or resting on the
    # rule, and erasing it would break the letter.
    on = ink > 0
    pad = np.pad(on, ((8, 8), (0, 0)))
    touching = np.zeros_like(on)
    for d in range(4, 9):
        touching |= pad[8 - d: 8 - d + h] | pad[8 + d: 8 + d + h]
    touching = cv2.dilate(touching.astype(np.uint8), np.ones((1, 9), np.uint8)) > 0
    return rules & ~touching


def clean_line(gray: np.ndarray, mode: str = "both") -> np.ndarray:
    if mode == "none":
        return gray
    if mode not in MODES:
        raise ValueError(f"unknown enhance mode {mode!r}")
    norm = _flatten(gray)
    ink, paper = _levels(norm)
    if paper - ink < 30:                                      # blank or near-blank crop: nothing to clean
        return norm
    out = norm.astype(np.float32)
    threshold = ink + 0.55 * (paper - ink)
    if mode in ("rules", "both"):
        out[rule_pixels(norm, ink + 0.8 * (paper - ink))] = paper
    if mode in ("faint", "both"):
        hi = threshold + 0.5 * (paper - threshold)
        ramp = np.clip((out - threshold) / max(hi - threshold, 1.0), 0.0, 1.0)
        out = out + ramp * (255.0 - out)
    # Stretch so the ink is dark and the paper white, as in the data TrOCR was pretrained on.
    lo = min(ink, 200.0)
    out = (out - lo) * (255.0 / max(255.0 - lo, 1.0))
    return np.clip(out, 0, 255).astype(np.uint8)
