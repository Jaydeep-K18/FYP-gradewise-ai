"""Ingest contributor handwriting (PDF/images) for annotation.

    python -m gradewise_htr.ingest segment --raw data/raw --out data/work/custom
    python -m gradewise_htr.ingest draft   --out data/work/custom --model <dir|hub id>

segment: every file under raw/<writer-folder>/ is rendered page by page,
         deskewed, segmented into lines; page + line images and a doc.json are
         written under out/<docId>/. Originals are only read, never modified.
draft:   adds machine draft transcriptions (model name/version + confidence)
         to lines. Drafts are suggestions for the human annotator, never labels.

Privacy: writer folders map to pseudonyms W001, W002, ... and documents to
content-hash IDs. The mapping to real file names lives only in
data/private/ (gitignored); nothing identifying is written to doc.json.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import time
from pathlib import Path

import cv2

from .pages import IMAGE_EXT, load_file
from .segment import segment_page

PRIVATE = Path("data/private")


def _load_json(p: Path, default):
    return json.loads(p.read_text(encoding="utf-8")) if p.exists() else default


def _save_json(p: Path, obj):
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(p.suffix + ".tmp")
    tmp.write_text(json.dumps(obj, indent=1, ensure_ascii=False), encoding="utf-8")
    tmp.replace(p)


def writer_ids(raw: Path) -> dict[str, str]:
    path = PRIVATE / "writers.json"
    m = _load_json(path, {})
    for d in sorted(p.name for p in raw.iterdir() if p.is_dir()):
        if d not in m:
            m[d] = f"W{len(m) + 1:03d}"
    _save_json(path, m)
    return m


def cmd_segment(a):
    raw, out = Path(a.raw), Path(a.out)
    wmap = writer_ids(raw)
    sources = _load_json(PRIVATE / "sources.json", {})
    for folder, wid in wmap.items():
        for f in sorted((raw / folder).iterdir()):
            if f.suffix.lower() not in IMAGE_EXT | {".pdf"}:
                continue
            data = f.read_bytes()
            doc_id = "D" + hashlib.sha256(data).hexdigest()[:10]
            sources[doc_id] = {"path": str(f.relative_to(raw)), "writer": wid, "bytes": len(data)}
            ddir = out / doc_id
            if (ddir / "doc.json").exists() and not a.force:
                print(f"skip {doc_id} (exists)"); continue
            if a.force and (ddir / "lines").exists():
                import shutil
                shutil.rmtree(ddir / "lines")  # derived crops only; originals live in data/raw
            (ddir / "lines").mkdir(parents=True, exist_ok=True)
            t0 = time.time()
            doc = {"docId": doc_id, "writerId": wid, "source": "gradewise-hw", "pages": [],
                   "segmenter": "rapidocr-ppocrv4-det+ink-v1", "created": time.strftime("%Y-%m-%dT%H:%M:%S")}
            for pg in load_file(f):
                sp = segment_page(pg.rgb)
                page_rel = f"page-{pg.number:03d}.jpg"
                cv2.imwrite(str(ddir / page_rel), cv2.cvtColor(sp.rgb, cv2.COLOR_RGB2BGR), [cv2.IMWRITE_JPEG_QUALITY, 88])
                lines = []
                for ln in sp.lines:
                    rel = f"lines/p{pg.number:03d}-l{ln.index:03d}.png"
                    cv2.imwrite(str(ddir / rel), ln.image)
                    lines.append({"lineId": f"{doc_id}-p{pg.number:03d}-l{ln.index:03d}", "index": ln.index,
                                  "box": list(map(int, ln.box)), "flags": ln.flags, "image": rel,
                                  "width": int(ln.image.shape[1]), "height": int(ln.image.shape[0])})
                doc["pages"].append({"page": pg.number, "image": page_rel, "width": int(sp.rgb.shape[1]),
                                     "height": int(sp.rgb.shape[0]), "skewDeg": round(sp.skew_deg, 2),
                                     "lineHeight": round(sp.line_height, 1),
                                     "figures": [list(map(int, b)) for b in sp.figures], "lines": lines})
            _save_json(ddir / "doc.json", doc)
            n = sum(len(p["lines"]) for p in doc["pages"])
            print(f"{wid} {doc_id}: {len(doc['pages'])} pages, {n} lines, {time.time() - t0:.0f}s", flush=True)
    _save_json(PRIVATE / "sources.json", sources)


def ink_darkness(gray) -> float:
    """20th percentile of ink-pixel intensity (lower = darker ink)."""
    import numpy as np
    ink = gray[gray < 200]
    return float(np.percentile(ink, 20)) if ink.size > 30 else 255.0


def flag_faint(doc: dict, ddir: Path) -> int:
    """Flag lines whose ink is much lighter than the page's typical line:
    usually bleed-through from the reverse side of thin notebook paper.
    Page-relative because pen colour (black vs blue) differs between writers."""
    import numpy as np
    from .data import load_gray
    n = 0
    for p in doc["pages"]:
        vals = [ink_darkness(load_gray(ddir / ln["image"])) for ln in p["lines"]]
        if not vals:
            continue
        m = float(np.median(vals))
        for ln, v in zip(p["lines"], vals):
            ln["inkDarkness"] = round(v, 1)
            faint = v > max(2.5 * m, m + 25)
            if faint and "faint" not in ln["flags"]:
                ln["flags"].append("faint"); n += 1
    return n


def cmd_draft(a):
    from .data import load_gray
    from .recognize import Recognizer
    rec = Recognizer(a.model, num_beams=a.beams)
    for dj in sorted(Path(a.out).glob("*/doc.json")):
        doc = json.loads(dj.read_text(encoding="utf-8"))
        if not doc.get("faintChecked"):
            print(f"{doc['docId']}: {flag_faint(doc, dj.parent)} faint lines flagged", flush=True)
            doc["faintChecked"] = True
            _save_json(dj, doc)
        todo = [ln for p in doc["pages"] for ln in p["lines"]
                if a.force or (ln.get("draft") or {}).get("model") != rec.version]
        if not todo:
            continue
        t0 = time.time()
        for s in range(0, len(todo), 256):  # length-sorted batching inside each chunk
            chunk = todo[s:s + 256]
            res = rec.recognize([load_gray(dj.parent / ln["image"]) for ln in chunk], batch_size=a.batch_size)
            for ln, r in zip(chunk, res):
                ln["draft"] = {"text": r["text"], "model": rec.version, "meanLogprob": round(r["mean_logprob"], 4),
                               "minProb": round(r["min_prob"], 4), "beams": a.beams}
            _save_json(dj, doc)  # checkpoint progress
        print(f"{doc['docId']}: drafted {len(todo)} lines in {time.time() - t0:.0f}s", flush=True)


def main():
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    s = sub.add_parser("segment"); s.add_argument("--raw", default="data/raw"); s.add_argument("--out", default="data/work/custom")
    s.add_argument("--force", action="store_true"); s.set_defaults(fn=cmd_segment)
    d = sub.add_parser("draft"); d.add_argument("--out", default="data/work/custom")
    d.add_argument("--model", default="microsoft/trocr-small-handwritten"); d.add_argument("--beams", type=int, default=1)
    d.add_argument("--batch-size", type=int, default=8); d.add_argument("--force", action="store_true")
    d.set_defaults(fn=cmd_draft)
    a = ap.parse_args()
    a.fn(a)


if __name__ == "__main__":
    main()
