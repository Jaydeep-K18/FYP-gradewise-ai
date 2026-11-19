"""Load scanned PDFs and images as page images, never modifying the originals."""
from __future__ import annotations

import io
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import pymupdf
from PIL import Image, ImageOps

TARGET_LONG_SIDE = 2200  # px; A4 at ~190 dpi, x-height of handwriting ~25-40 px
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".tif", ".tiff", ".bmp", ".webp"}


@dataclass
class Page:
    number: int          # 1-based page number in the source document
    rgb: np.ndarray      # H x W x 3 uint8, upright as displayed by a PDF viewer
    scale: float         # rendered px per PDF point (or 1.0 for images)


def _fit(w: float, h: float, long_side: int) -> float:
    return long_side / max(w, h)


def load_pages(data: bytes, filename: str, long_side: int = TARGET_LONG_SIDE,
               max_pages: int = 200) -> list[Page]:
    ext = Path(filename).suffix.lower()
    if ext == ".pdf" or data[:5] == b"%PDF-":
        doc = pymupdf.open(stream=data, filetype="pdf")
        if doc.page_count > max_pages:
            raise ValueError(f"PDF has {doc.page_count} pages; limit is {max_pages}")
        pages = []
        for i, pg in enumerate(doc):
            z = _fit(pg.rect.width, pg.rect.height, long_side)
            pix = pg.get_pixmap(matrix=pymupdf.Matrix(z, z), colorspace=pymupdf.csRGB, alpha=False)
            arr = np.frombuffer(pix.samples, np.uint8).reshape(pix.height, pix.width, 3).copy()
            pages.append(Page(i + 1, arr, z))
        return pages
    if ext in IMAGE_EXT or ext == "":
        im = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")
        z = _fit(im.width, im.height, long_side)
        if abs(z - 1) > 0.05:
            im = im.resize((round(im.width * z), round(im.height * z)), Image.LANCZOS)
        return [Page(1, np.asarray(im).copy(), z)]
    raise ValueError(f"Unsupported file type: {ext}")


def load_file(path: str | Path, **kw) -> list[Page]:
    p = Path(path)
    return load_pages(p.read_bytes(), p.name, **kw)
