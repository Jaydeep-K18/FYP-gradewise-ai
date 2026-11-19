"""Text-line segmentation for handwritten pages (ruled notebooks, phone photos).

TrOCR recognises ONE text line at a time, so pages must be split into lines.
Method (hybrid, CPU-only):

1. A pretrained text detector (PP-OCRv4 DB detector via RapidOCR/ONNX,
   Apache-2.0) proposes word/phrase boxes. It is used only to find WHERE text
   lines run (their vertical position and local slope), not to read anything.
2. Detector boxes are chained left-to-right into line "spines" following the
   local slope, so slanted handwriting is followed instead of cut.
3. Every ink connected component (after removing notebook rules and margins)
   is assigned to the nearest spine. This recovers words and punctuation the
   detector missed. Leftover ink clusters become extra lines flagged
   `no_detector_support`. Very large components (diagrams) are excluded and
   reported as figure regions.
4. Each line is cropped from the illumination-flattened page, and ink that
   belongs to neighbouring lines (ascenders/descenders) is whitened.

Boxes refer to the deskewed page image that is stored and shown to the
teacher/annotator; the original PDF is never modified.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from functools import lru_cache

import cv2
import numpy as np

from .preprocess import flatten_illumination, ink_mask, rotate, rule_mask, skew_from_boxes, to_gray


@dataclass
class Line:
    index: int
    box: tuple[int, int, int, int]          # x, y, w, h on the stored page image
    image: np.ndarray                       # grayscale crop given to the recogniser
    flags: list[str] = field(default_factory=list)


@dataclass
class SegmentedPage:
    rgb: np.ndarray                         # deskewed page (display image)
    skew_deg: float
    line_height: float                      # median detector box height (px)
    lines: list[Line]
    figures: list[tuple[int, int, int, int]]


@lru_cache(maxsize=1)
def _detector():
    from rapidocr_onnxruntime import RapidOCR
    return RapidOCR(det_box_thresh=0.4, max_side_len=2600)


def detect_boxes(rgb: np.ndarray) -> list[np.ndarray]:
    res, _ = _detector()(rgb, use_det=True, use_cls=False, use_rec=False)
    return [np.asarray(q, dtype=np.float32) for q in (res or [])]


@dataclass
class _Box:
    x0: float; x1: float; y0: float; y1: float; yl: float; yr: float  # yl/yr: centre-line y at left/right

    @property
    def h(self): return self.y1 - self.y0
    @property
    def w(self): return self.x1 - self.x0


def _to_box(q: np.ndarray) -> _Box:
    xs, ys = q[:, 0], q[:, 1]
    yl = (q[0, 1] + q[3, 1]) / 2
    yr = (q[1, 1] + q[2, 1]) / 2
    return _Box(xs.min(), xs.max(), ys.min(), ys.max(), yl, yr)


def _chain(boxes: list[_Box], hm: float) -> list[list[_Box]]:
    """Chain boxes left-to-right into line spines."""
    chains: list[list[_Box]] = []
    for b in sorted(boxes, key=lambda b: b.x0):
        best, best_cost = None, None
        bc = (b.yl + b.yr) / 2
        for c in chains:
            last = c[-1]
            gap = b.x0 - last.x1
            if gap < -0.35 * min(b.w, last.w) or gap > 4.0 * hm:
                continue
            # extrapolate last box's centre line to b's left edge
            slope = (last.yr - last.yl) / max(last.w, 1)
            slope = float(np.clip(slope, -0.25, 0.25))
            pred = last.yr + slope * max(gap, 0)
            dy = abs(b.yl - pred)
            if dy > 0.5 * hm and abs(bc - (last.yl + last.yr) / 2) > 0.5 * hm:
                continue
            cost = min(dy, abs(bc - (last.yl + last.yr) / 2)) / hm + 0.05 * max(gap, 0) / hm
            if best_cost is None or cost < best_cost:
                best, best_cost = c, cost
        if best is None:
            chains.append([b])
        else:
            best.append(b)
    return chains


def _merge_chains(chains: list[list[_Box]], hm: float) -> list[list[_Box]]:
    """Join chains that continue the same text row across a moderate gap, e.g. a
    margin label ("Q.", "Ans") and its line, or two phrases separated by spaces."""
    changed = True
    while changed:
        changed = False
        chains.sort(key=lambda c: c[0].x0)
        for i, a in enumerate(chains):
            la = a[-1]
            best, best_d = None, None
            for j, b in enumerate(chains):
                if i == j:
                    continue
                fb = b[0]
                gap = fb.x0 - la.x1
                if gap < -0.2 * hm or gap > 6.0 * hm:
                    continue
                d = min(abs(la.yr - fb.yl), abs((la.y0 + la.y1) / 2 - (fb.y0 + fb.y1) / 2))
                if d <= 0.5 * hm and (best_d is None or d < best_d):
                    best, best_d = j, d
            if best is not None:
                a.extend(chains[best]); chains.pop(best); changed = True
                break
    return chains


class _Spine:
    def __init__(self, boxes: list[_Box], flags=()):
        self.boxes = boxes
        self.flags = list(flags)
        xs, ys = [], []
        for b in boxes:
            xs += [b.x0, b.x1]; ys += [b.yl, b.yr]
        order = np.argsort(xs)
        self.xs = np.asarray(xs)[order]; self.ys = np.asarray(ys)[order]
        self.x0 = min(b.x0 for b in boxes); self.x1 = max(b.x1 for b in boxes)
        self.h = float(np.median([b.h for b in boxes]))

    def y_at(self, x: float) -> float:
        return float(np.interp(x, self.xs, self.ys))


def segment_page(rgb: np.ndarray, deskew: bool = True, drop_faint: bool = False) -> SegmentedPage:
    quads = detect_boxes(rgb)
    skew = skew_from_boxes(quads) if deskew else 0.0
    if skew:
        rgb = rotate(rgb, skew)
        quads = detect_boxes(rgb)
    H, W = rgb.shape[:2]
    boxes = [_to_box(q) for q in quads]
    boxes = [b for b in boxes if b.h > 6 and b.w > 6]
    hm = float(np.median([b.h for b in boxes])) if boxes else 40.0
    # drop boxes far taller than a line (detector merged several lines / figures)
    boxes = [b for b in boxes if b.h < 2.6 * hm]
    spines = [_Spine(c) for c in _merge_chains(_chain(boxes, hm), hm)]

    norm = flatten_illumination(to_gray(rgb))
    ink = ink_mask(norm)
    text_ink = cv2.bitwise_and(ink, cv2.bitwise_not(rule_mask(ink, hm)))
    text_ink = cv2.morphologyEx(text_ink, cv2.MORPH_OPEN, np.ones((2, 2), np.uint8))

    n, labels, stats, cents = cv2.connectedComponentsWithStats(text_ink, connectivity=8)
    NOISE, FIGURE, RULE = -1, -2, -3
    owner = np.full(n, NOISE, dtype=np.int32)
    figures: list[tuple[int, int, int, int]] = []
    min_area = max(6, int(0.004 * hm * hm))
    unassigned = []
    for i in range(1, n):
        x, y, w, h, area = stats[i]
        if area < min_area:
            continue
        if w > 2.5 * hm and h < 0.45 * hm:
            owner[i] = RULE
            continue
        if h > 3.2 * hm or (w > 0.45 * W and h > 1.6 * hm):
            owner[i] = FIGURE
            figures.append((int(x), int(y), int(w), int(h)))
            continue
        cx, cy = cents[i]
        best, best_cost = -1, 0.9
        for si, s in enumerate(spines):
            if cx < s.x0 - 1.2 * hm or cx > s.x1 + 1.2 * hm:
                continue
            ly = s.y_at(cx)
            d = 0.0 if y <= ly <= y + h else min(abs(y - ly), abs(y + h - ly))
            cost = (abs(cy - ly) * 0.5 + d) / hm
            if cost < best_cost:
                best, best_cost = si, cost
        if best >= 0:
            owner[i] = best
        elif area >= 4 * min_area:
            unassigned.append(i)

    # leftover ink clusters -> extra lines the detector missed
    if unassigned:
        m = np.isin(labels, unassigned).astype(np.uint8) * 255
        m = cv2.dilate(m, cv2.getStructuringElement(cv2.MORPH_RECT, (max(9, int(1.2 * hm)), 3)))
        k, blab, bst, _ = cv2.connectedComponentsWithStats(m, connectivity=8)
        for j in range(1, k):
            x, y, w, h, _a = bst[j]
            members = [i for i in unassigned if blab[int(cents[i][1]), int(cents[i][0])] == j]
            ink_area = sum(int(stats[i][4]) for i in members)
            if w < 0.8 * hm or ink_area < 4 * hm or h > 2.6 * hm:
                continue
            cy = y + h / 2
            spines.append(_Spine([_Box(x, x + w, y, y + h, cy, cy)], flags=["no_detector_support"]))
            for i in members:
                owner[i] = len(spines) - 1

    own_by_spine: dict[int, list[int]] = {}
    for i in np.nonzero(owner >= 0)[0]:
        own_by_spine.setdefault(int(owner[i]), []).append(int(i))
    kernel = np.ones((3, 3), np.uint8)
    lines: list[Line] = []
    for si, comps in own_by_spine.items():
        sp = spines[si]
        st = stats[comps]
        ink_area = int(st[:, 4].sum())
        pad = max(4, int(0.12 * hm))
        x0 = max(0, int(st[:, 0].min()) - pad)
        x1 = min(W, int((st[:, 0] + st[:, 2]).max()) + pad)
        if x1 - x0 < 0.6 * hm or ink_area < 3 * hm:
            continue
        # band above/below the (possibly slanted) centre line that holds this line's ink
        cyl = np.array([sp.y_at(cents[i][0]) for i in comps])
        rel_top = cyl - st[:, 1]
        rel_bot = st[:, 1] + st[:, 3] - cyl
        top = float(np.clip(rel_top.max(), 0.45 * hm, 1.3 * hm)) + pad
        bot = float(np.clip(rel_bot.max(), 0.45 * hm, 1.3 * hm)) + pad
        xs = np.arange(x0, x1, dtype=np.float32)
        yc = np.interp(xs, sp.xs, sp.ys).astype(np.float32)
        ry0 = max(0, int(np.floor(yc.min() - top)) - 2)
        ry1 = min(H, int(np.ceil(yc.max() + bot)) + 2)
        sub = norm[ry0:ry1, x0:x1].copy()
        lab = labels[ry0:ry1, x0:x1]
        lab_owner = owner[lab]
        own = lab_owner == si
        foreign = ((lab_owner >= 0) & ~own) | (lab_owner == FIGURE)
        if foreign.any():
            foreign = cv2.dilate(foreign.astype(np.uint8), kernel) > 0
            sub[foreign & ~own] = 255
        offs = np.arange(-int(round(top)), int(round(bot)), dtype=np.float32)
        map_x = np.broadcast_to(xs - x0, (len(offs), len(xs))).astype(np.float32)
        map_y = (yc[None, :] + offs[:, None] - ry0).astype(np.float32)
        crop = cv2.remap(sub, map_x, map_y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=255)
        # Reported box = the line's own ink (plus a small margin); the crop above is the wider straightened band.
        by0 = max(0, int(st[:, 1].min()) - pad); by1 = min(H, int((st[:, 1] + st[:, 3]).max()) + pad)
        flags = list(sp.flags)
        # page edges, pens, binding shadows: dark blobs without detector support
        dark = float((crop < 90).mean())
        near_border = x0 < 0.02 * W or x1 > 0.98 * W or by0 < 0.02 * H or by1 > 0.98 * H
        if dark > 0.3 or ("no_detector_support" in flags and (near_border or dark > 0.12)):
            continue
        if yc.max() - yc.min() > 1.2 * hm:
            flags.append("strong_slant")
        lines.append(Line(-1, (x0, by0, x1 - x0, by1 - by0), crop, flags))

    # Lines whose ink is far lighter than the page's typical line: usually bleed-through from the
    # reverse side. Page-relative because pen colour differs between writers.
    if lines:
        darkness = []
        for l in lines:
            ink = l.image[l.image < 200]
            darkness.append(float(np.percentile(ink, 20)) if ink.size > 30 else 255.0)
        m = float(np.median(darkness))
        kept = []
        for l, d in zip(lines, darkness):
            if d > max(2.5 * m, m + 25):
                if drop_faint:
                    continue
                l.flags.append("faint")
            kept.append(l)
        lines = kept

    # reading order: top-to-bottom by the centre line at the left edge, left-to-right within a row
    def key_y(l: Line) -> float:
        return l.box[1] + l.box[3] / 2
    lines.sort(key=key_y)
    ordered: list[Line] = []
    i = 0
    while i < len(lines):
        row = [lines[i]]
        cy = key_y(lines[i])
        j = i + 1
        while j < len(lines) and key_y(lines[j]) - cy < 0.5 * hm:
            row.append(lines[j]); j += 1
        ordered += sorted(row, key=lambda l: l.box[0])
        i = j
    for k, l in enumerate(ordered):
        l.index = k + 1
    return SegmentedPage(rgb=rgb, skew_deg=skew, line_height=hm, lines=ordered, figures=figures)


def draw_overlay(page: SegmentedPage) -> np.ndarray:
    vis = page.rgb.copy()
    for l in page.lines:
        x, y, w, h = l.box
        color = (220, 0, 0) if not l.flags else (230, 140, 0)
        cv2.rectangle(vis, (x, y), (x + w, y + h), color, 3)
        cv2.putText(vis, str(l.index), (max(0, x - 40), y + h // 2 + 10), cv2.FONT_HERSHEY_SIMPLEX, 1.0, color, 2)
    for x, y, w, h in page.figures:
        cv2.rectangle(vis, (x, y), (x + w, y + h), (0, 160, 0), 3)
    return vis
