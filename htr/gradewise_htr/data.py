"""Line-level dataset manifests, loaders and augmentation.

Manifest: JSONL, one object per verified line image:
  id, dataset, split, image (path relative to the manifest's folder), text
  (verbatim transcription), writer, group, doc, page, box, source, verified.
Only lines with a human-verified (or original dataset) transcription may
appear in a training manifest; the annotation export enforces this.
"""
from __future__ import annotations

import json
import math
import random
from dataclasses import dataclass
from pathlib import Path

import cv2
import numpy as np
import torch
from PIL import Image
from torch.utils.data import Dataset


@dataclass
class Item:
    id: str
    image_path: Path
    text: str
    writer: str
    group: str
    split: str
    raw: dict


def read_manifest(path: str | Path, splits: set[str] | None = None,
                  writers: set[str] | None = None, exclude_writers: set[str] | None = None) -> list[Item]:
    path = Path(path)
    items = []
    with open(path, encoding="utf-8") as f:
        for line in f:
            if not line.strip():
                continue
            r = json.loads(line)
            if splits and r.get("split") not in splits:
                continue
            if writers is not None and r["writer"] not in writers:
                continue
            if exclude_writers and r["writer"] in exclude_writers:
                continue
            items.append(Item(r["id"], path.parent / r["image"], r["text"], r["writer"],
                              r.get("group", "?"), r.get("split", "?"), r))
    return items


def load_gray(p: Path) -> np.ndarray:
    im = cv2.imdecode(np.fromfile(str(p), dtype=np.uint8), cv2.IMREAD_GRAYSCALE)
    if im is None:
        raise FileNotFoundError(p)
    return im


class Augment:
    """Mild, label-preserving distortions for handwriting lines: slant (shear),
    small rotation, scale, stroke width (erode/dilate), blur, contrast/brightness,
    noise. Never alters the text content (no cut-out, no flips)."""

    def __init__(self, p: float = 0.8, seed: int | None = None):
        self.p = p
        self.rng = random.Random(seed)

    def __call__(self, g: np.ndarray) -> np.ndarray:
        r = self.rng
        if r.random() > self.p:
            return g
        h, w = g.shape
        # geometric: shear (slant) + rotation + scale in one affine
        shear = r.uniform(-0.35, 0.35)
        ang = math.radians(r.uniform(-2.0, 2.0))
        sx, sy = r.uniform(0.9, 1.1), r.uniform(0.9, 1.1)
        m = np.array([[sx * math.cos(ang), -math.sin(ang) + shear, 0],
                      [math.sin(ang), sy * math.cos(ang), 0]], np.float32)
        corners = np.array([[0, 0, 1], [w, 0, 1], [0, h, 1], [w, h, 1]], np.float32) @ m.T
        mn = corners.min(0); mx = corners.max(0)
        m[:, 2] -= mn
        g = cv2.warpAffine(g, m, (int(mx[0] - mn[0]) + 1, int(mx[1] - mn[1]) + 1),
                           flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=255)
        if r.random() < 0.3:
            k = np.ones((2, 2), np.uint8)
            g = cv2.erode(g, k) if r.random() < 0.5 else cv2.dilate(g, k)  # thicker / thinner strokes
        if r.random() < 0.3:
            g = cv2.GaussianBlur(g, (3, 3), r.uniform(0.3, 1.0))
        if r.random() < 0.5:
            a, b = r.uniform(0.75, 1.15), r.uniform(-25, 25)
            g = np.clip(g.astype(np.float32) * a + b + (255 - 255 * a) * 0.5, 0, 255).astype(np.uint8)
        if r.random() < 0.2:
            n = np.random.default_rng(r.randrange(1 << 30)).normal(0, r.uniform(2, 8), g.shape)
            g = np.clip(g + n, 0, 255).astype(np.uint8)
        return g


class StrongAugment(Augment):
    """Stronger, still label-preserving distortions aimed at unseen writers: everything in
    Augment with wider ranges, plus elastic stroke distortion (smooth random displacement
    field), random stroke thickness changes and paper-texture noise."""

    def __call__(self, g: np.ndarray) -> np.ndarray:
        r = self.rng
        if r.random() > self.p:
            return g
        h, w = g.shape
        shear = r.uniform(-0.5, 0.5)
        ang = math.radians(r.uniform(-3.0, 3.0))
        sx, sy = r.uniform(0.8, 1.2), r.uniform(0.85, 1.15)
        m = np.array([[sx * math.cos(ang), -math.sin(ang) + shear, 0],
                      [math.sin(ang), sy * math.cos(ang), 0]], np.float32)
        corners = np.array([[0, 0, 1], [w, 0, 1], [0, h, 1], [w, h, 1]], np.float32) @ m.T
        mn = corners.min(0); mx = corners.max(0)
        m[:, 2] -= mn
        g = cv2.warpAffine(g, m, (int(mx[0] - mn[0]) + 1, int(mx[1] - mn[1]) + 1),
                           flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=255)
        if r.random() < 0.5:  # elastic distortion: smooth displacement, amplitude ~1-3% of line height
            hh, ww = g.shape
            rs = np.random.default_rng(r.randrange(1 << 30))
            amp = r.uniform(0.01, 0.03) * hh * 4
            sigma = max(4.0, hh / 6)
            dx = cv2.GaussianBlur(rs.uniform(-1, 1, (hh, ww)).astype(np.float32), (0, 0), sigma) * amp
            dy = cv2.GaussianBlur(rs.uniform(-1, 1, (hh, ww)).astype(np.float32), (0, 0), sigma) * amp
            gx, gy = np.meshgrid(np.arange(ww, dtype=np.float32), np.arange(hh, dtype=np.float32))
            g = cv2.remap(g, gx + dx, gy + dy, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=255)
        if r.random() < 0.4:
            k = np.ones((2, 2) if r.random() < 0.7 else (3, 3), np.uint8)
            g = cv2.erode(g, k) if r.random() < 0.5 else cv2.dilate(g, k)
        if r.random() < 0.3:
            g = cv2.GaussianBlur(g, (3, 3), r.uniform(0.3, 1.2))
        if r.random() < 0.6:
            a, b = r.uniform(0.6, 1.2), r.uniform(-35, 35)
            g = np.clip(g.astype(np.float32) * a + b + (255 - 255 * a) * 0.5, 0, 255).astype(np.uint8)
        if r.random() < 0.3:
            n = np.random.default_rng(r.randrange(1 << 30)).normal(0, r.uniform(3, 12), g.shape)
            g = np.clip(g + n, 0, 255).astype(np.uint8)
        return g


class LineDataset(Dataset):
    def __init__(self, items: list[Item], processor, max_target_len: int = 128, augment: Augment | None = None):
        self.items = items
        self.processor = processor
        self.tok = processor.tokenizer
        self.max_len = max_target_len
        self.augment = augment

    def __len__(self):
        return len(self.items)

    def labels_for(self, text: str) -> list[int]:
        # TrOCR handwritten checkpoints emit: </s>(start) t1 .. tn </s>; no <s>.
        ids = self.tok(text, add_special_tokens=True).input_ids
        if ids and ids[0] == self.tok.bos_token_id:
            ids = ids[1:]
        return ids[: self.max_len]

    def __getitem__(self, i):
        it = self.items[i]
        g = load_gray(it.image_path)
        if self.augment:
            g = self.augment(g)
        pv = self.processor(images=Image.fromarray(g).convert("RGB"), return_tensors="pt").pixel_values[0]
        return {"pixel_values": pv, "labels": torch.tensor(self.labels_for(it.text), dtype=torch.long)}


def collate(batch):
    pv = torch.stack([b["pixel_values"] for b in batch])
    L = max(len(b["labels"]) for b in batch)
    labels = torch.full((len(batch), L), -100, dtype=torch.long)
    for i, b in enumerate(batch):
        labels[i, : len(b["labels"])] = b["labels"]
    return {"pixel_values": pv, "labels": labels}
