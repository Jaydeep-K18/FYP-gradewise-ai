"""Page preprocessing: grayscale, illumination flattening, deskew.

Grayscale (not binarised) images are what the recogniser receives: TrOCR is
pretrained on grayscale-like RGB and binarisation destroys faint strokes.
"""
from __future__ import annotations

import cv2
import numpy as np


def to_gray(rgb: np.ndarray) -> np.ndarray:
    return cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)


def flatten_illumination(gray: np.ndarray) -> np.ndarray:
    """Divide by an estimate of the paper background so shadows, vignetting and
    phone-camera gradients become uniform white. Ink (thin, dark) is removed
    from the background estimate by a dilation before the median blur."""
    k = max(15, (min(gray.shape) // 100) | 1)
    bg = cv2.dilate(gray, np.ones((k, k), np.uint8))
    bg = cv2.medianBlur(bg, 2 * k + 1)
    out = cv2.divide(gray, np.maximum(bg, 1), scale=255)
    return out


def ink_mask(norm: np.ndarray) -> np.ndarray:
    """Binary ink mask (255 = ink) from an illumination-flattened page."""
    return cv2.adaptiveThreshold(norm, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
                                 cv2.THRESH_BINARY_INV, 31, 18)


def _line_kernel(length: int, angle_deg: float) -> np.ndarray:
    dy = int(round(np.tan(np.radians(angle_deg)) * (length - 1) / 2))
    k = np.zeros((2 * abs(dy) + 1, length), np.uint8)
    c = abs(dy)
    cv2.line(k, (0, c - dy), (length - 1, c + dy), 1, 1)
    return k


def rule_mask(ink: np.ndarray, line_height: float = 40.0) -> np.ndarray:
    """Long, thin, near-horizontal strokes (notebook rules, underlines; tilted by
    up to +-5 degrees in phone photos) and vertical margin lines. Found by
    morphological opening with thin line kernels at several angles."""
    h, w = ink.shape
    length = int(max(60, 2.5 * line_height))
    m = np.zeros_like(ink)
    for a in range(-5, 6):
        m = cv2.bitwise_or(m, cv2.morphologyEx(ink, cv2.MORPH_OPEN, _line_kernel(length, a)))
    m = cv2.bitwise_or(m, vertical_rule_mask(ink))
    return cv2.dilate(m, np.ones((3, 1), np.uint8))


def vertical_rule_mask(ink: np.ndarray) -> np.ndarray:
    """Long straight vertical strokes: notebook margin lines, which lean by a degree or two in
    phone photos. Handwriting has no straight vertical stroke this long (1/16 of the page)."""
    vlen = int(max(60, ink.shape[0] // 16))
    m = np.zeros_like(ink)
    for a in (-2, -1, 0, 1, 2):
        m = cv2.bitwise_or(m, cv2.morphologyEx(ink, cv2.MORPH_OPEN, np.ascontiguousarray(_line_kernel(vlen, a).T)))
    return cv2.dilate(m, np.ones((1, 5), np.uint8))


def rotate(img: np.ndarray, angle_deg: float, border: int = 255) -> np.ndarray:
    h, w = img.shape[:2]
    m = cv2.getRotationMatrix2D((w / 2, h / 2), angle_deg, 1.0)
    return cv2.warpAffine(img, m, (w, h), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT,
                          borderValue=(border,) * (3 if img.ndim == 3 else 1))


def skew_from_boxes(quads: list[np.ndarray]) -> float:
    """Median angle (degrees, counter-clockwise positive for cv2) of the top edges
    of wide detector boxes. 0 when there is too little evidence."""
    angles = []
    for q in quads:
        (x0, y0), (x1, y1) = q[0], q[1]
        if x1 - x0 > 60:
            angles.append(np.degrees(np.arctan2(y1 - y0, x1 - x0)))
    if len(angles) < 5:
        return 0.0
    a = float(np.median(angles))
    return a if 0.4 <= abs(a) <= 15 else 0.0
