"""Convert GNHK (CC BY 4.0; Lee, Chung & Lee, ICDAR 2021) page annotations into
text-line images + a JSONL manifest, using the SAME preprocessing as our own
pages (long side 2200 px, illumination flattening, straightened line bands).

Source used: the Hugging Face re-packaging `radhakrishnadeshpande/gnhk-pagelevel`,
which keeps the original GNHK JSON word annotations unchanged in `annotations`.
We rebuild lines from those original word polygons and `line_idx` values; we do
NOT use the re-packager's cleaned page text.

Kept lines: every word is handwritten (type H) and has a real transcription.
Dropped lines: any word is %math% (symbol without text), %SC% (scribbled /
crossed out) or %NA% (illegible), or any word is printed (type P). Drop counts
are reported so the filtering is auditable.

Writer identity is not published for GNHK; the page is used as the grouping
unit (an image is one writer's note, but one writer may own several pages).

    python -m gradewise_htr.gnhk --src data/public/gnhk --out data/processed/gnhk
"""
from __future__ import annotations

import argparse
import collections
import io
import json
import random
from pathlib import Path

import cv2
import numpy as np
import pyarrow.parquet as pq
from PIL import Image, ImageOps

from .pages import TARGET_LONG_SIDE
from .preprocess import flatten_illumination, to_gray


def band_crop(norm: np.ndarray, cx: np.ndarray, cy: np.ndarray, x0: int, x1: int,
              top: float, bot: float) -> tuple[np.ndarray, tuple[int, int, int, int]]:
    """Straightened crop of the band [centre-top, centre+bot] following the
    piecewise-linear centre line through (cx, cy)."""
    H, W = norm.shape
    x0, x1 = max(0, x0), min(W, x1)
    xs = np.arange(x0, x1, dtype=np.float32)
    order = np.argsort(cx)
    yc = np.interp(xs, cx[order], cy[order]).astype(np.float32)
    offs = np.arange(-int(round(top)), int(round(bot)), dtype=np.float32)
    map_x = np.broadcast_to(xs, (len(offs), len(xs))).astype(np.float32)
    map_y = (yc[None, :] + offs[:, None]).astype(np.float32)
    crop = cv2.remap(norm, map_x, map_y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=255)
    by0 = max(0, int(yc.min() - top)); by1 = min(H, int(yc.max() + bot))
    return crop, (int(x0), by0, int(x1 - x0), by1 - by0)


def convert_page(img: Image.Image, words: list[dict]):
    img = ImageOps.exif_transpose(img).convert("RGB")
    f = TARGET_LONG_SIDE / max(img.size)
    img = img.resize((round(img.width * f), round(img.height * f)), Image.LANCZOS)
    norm = flatten_illumination(to_gray(np.asarray(img)))
    lines: dict[int, list[dict]] = collections.defaultdict(list)
    for w in words:
        lines[int(w["line_idx"])].append(w)
    drop = collections.Counter()
    out = []
    for li, ws in sorted(lines.items()):
        if any(w["type"] != "H" for w in ws):
            drop["printed"] += 1; continue
        texts = [w["text"] for w in ws]
        if any(t in ("%math%", "%SC%", "%NA%") or "%" in t for t in texts):
            drop["math/scribble/illegible"] += 1; continue
        if any(not t.strip() for t in texts):
            drop["empty_word"] += 1; continue
        P = []
        for w in ws:
            p = w["polygon"]
            P.append(np.array([[p["x0"], p["y0"]], [p["x1"], p["y1"]], [p["x2"], p["y2"]], [p["x3"], p["y3"]]],
                              np.float32) * f)
        order = np.argsort([q[:, 0].min() for q in P])
        P = [P[i] for i in order]; texts = [texts[i] for i in order]
        cx, cy, tops, bots, hs = [], [], [], [], []
        for q in P:
            lm = (q[0] + q[3]) / 2; rm = (q[1] + q[2]) / 2
            for m in (lm, rm):
                cx.append(m[0]); cy.append(m[1])
            c = (lm[1] + rm[1]) / 2
            tops.append(c - q[:, 1].min()); bots.append(q[:, 1].max() - c)
            hs.append(q[:, 1].max() - q[:, 1].min())
        hm = float(np.median(hs))
        pad = max(4, int(0.12 * hm))
        top = float(np.clip(max(tops), 0.3 * hm, 1.5 * hm)) + pad
        bot = float(np.clip(max(bots), 0.3 * hm, 1.5 * hm)) + pad
        x0 = int(min(q[:, 0].min() for q in P)) - pad
        x1 = int(max(q[:, 0].max() for q in P)) + pad
        if x1 - x0 < 8:
            drop["degenerate"] += 1; continue
        crop, box = band_crop(norm, np.array(cx), np.array(cy), x0, x1, top, bot)
        out.append((li, " ".join(texts), crop, box))
    return out, drop


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--src", default="data/public/gnhk")
    ap.add_argument("--out", default="data/processed/gnhk")
    ap.add_argument("--val-fraction", type=float, default=0.1)
    ap.add_argument("--seed", type=int, default=13)
    a = ap.parse_args()
    src, out = Path(a.src), Path(a.out)
    (out / "lines").mkdir(parents=True, exist_ok=True)
    files = {"train": sorted(src.glob("train-*.parquet")), "test": sorted(src.glob("test-*.parquet"))}
    train_pages = []
    for f in files["train"]:
        train_pages += pq.read_table(f, columns=["filename"]).column("filename").to_pylist()
    rng = random.Random(a.seed)
    shuffled = sorted(train_pages); rng.shuffle(shuffled)
    val_pages = set(shuffled[: round(len(shuffled) * a.val_fraction)])
    drops = collections.Counter(); n_lines = collections.Counter()
    with open(out / "manifest.jsonl", "w", encoding="utf-8") as mf:
        for split, fl in files.items():
            for f in fl:
                pf = pq.ParquetFile(f)
                for rg in range(pf.num_row_groups):
                    for row in pf.read_row_group(rg, columns=["image", "filename", "annotations"]).to_pylist():
                        page = Path(row["filename"]).stem
                        img = Image.open(io.BytesIO(row["image"]["bytes"]))
                        lines, d = convert_page(img, json.loads(row["annotations"]))
                        drops.update(d)
                        s = split if split == "test" else ("val" if row["filename"] in val_pages else "train")
                        for li, text, crop, box in lines:
                            rel = f"lines/{page}_L{li:02d}.png"
                            cv2.imwrite(str(out / rel), crop)
                            region = page.split("_")[1] if page.count("_") >= 2 else "?"
                            mf.write(json.dumps({
                                "id": f"gnhk/{page}/L{li:02d}", "dataset": "gnhk", "split": s,
                                "image": rel, "text": text, "writer": f"gnhk:{page}", "group": region,
                                "doc": page, "page": 1, "box": list(box),
                                "source": {"name": "GNHK", "licence": "CC BY 4.0",
                                           "annotation": "original GNHK word annotations"},
                            }, ensure_ascii=False) + "\n")
                            n_lines[s] += 1
                        print(f"{split}:{page} lines={len(lines)}", flush=True)
    summary = {"lines": dict(n_lines), "dropped_lines": dict(drops), "val_pages": len(val_pages),
               "train_pages": len(train_pages) - len(val_pages)}
    (out / "summary.json").write_text(json.dumps(summary, indent=2))
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
