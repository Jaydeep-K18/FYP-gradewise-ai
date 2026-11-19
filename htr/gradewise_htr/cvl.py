"""External, unseen-writer benchmark: a seeded sample of CVL test lines (Kleber et al., ICDAR 2013;
CC BY-NC, non-commercial research). Nothing from CVL is ever used for training or model selection.

Only the sampled line images are fetched (HTTP range requests on the 4.2 GB Zenodo archive).
Line text is rebuilt from CVL's word annotations, which are stored in the word image file names
(`WWWW-T-L-I-word.tif`). CVL word labels carry no punctuation, so for CVL the primary metric is
content CER/WER (case- and punctuation-insensitive); strict scores are reported too.
Lines of the German text are excluded (the models are English).

    python -m gradewise_htr.cvl --per-writer 2 --out data/processed/cvl                 # test writers (283)
    python -m gradewise_htr.cvl --subset trainset --per-writer 8 --out data/processed/cvl-val  # 27 other writers

The `trainset` sample is used ONLY to choose a hyper-parameter (never to train): its writers are
disjoint from the test writers, but they copied the same texts, which is stated with any result.
"""
from __future__ import annotations

import argparse
import collections
import io
import json
import random
import re
import zipfile
from pathlib import Path

import cv2
import numpy as np
from PIL import Image

from .preprocess import flatten_illumination
from .remotezip import HttpRangeFile

URL = "https://zenodo.org/records/1492267/files/cvl-database-1-1.zip?download=1"
WORD = r"/{subset}/words/(\d{{4}})/(\d{{4}})-(\d+)-(\d+)-(\d+)-(.+)\.tif$"
GERMAN_HINTS = {"und", "der", "die", "das", "ich", "nicht", "ein", "mit", "zu", "ist", "den", "mich"}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--per-writer", type=int, default=2)
    ap.add_argument("--seed", type=int, default=13)
    ap.add_argument("--out", default="data/processed/cvl")
    ap.add_argument("--subset", choices=["testset", "trainset"], default="testset")
    a = ap.parse_args()
    word_re = re.compile(WORD.format(subset=a.subset))
    split = "test" if a.subset == "testset" else "val"
    out = Path(a.out); (out / "lines").mkdir(parents=True, exist_ok=True)
    z = zipfile.ZipFile(HttpRangeFile(URL))
    names = z.namelist()

    words: dict[tuple[str, str, int], list[tuple[int, str]]] = collections.defaultdict(list)
    for n in names:
        m = word_re.search(n)
        if m:
            w, _w2, text_id, line, idx, word = m.groups()
            words[(w, text_id, int(line))].append((int(idx), word))
    vocab: dict[str, collections.Counter] = collections.defaultdict(collections.Counter)
    for (_, t, _), ws in words.items():
        vocab[t].update(x.lower() for _, x in ws)
    german = {t for t, c in vocab.items() if sum(c[h] for h in GERMAN_HINTS) > 0.08 * sum(c.values())}
    print("text ids:", sorted(vocab), "german:", sorted(german))

    line_files = {n for n in names if f"/{a.subset}/lines/" in n and n.endswith(".tif")}
    by_writer: dict[str, list[tuple[str, int]]] = collections.defaultdict(list)
    for (w, t, line) in words:
        if t in german:
            continue
        if f"cvl-database-1-1/{a.subset}/lines/{w}/{w}-{t}-{line}.tif" in line_files:
            by_writer[w].append((t, line))
    rng = random.Random(a.seed)
    picks = []
    for w in sorted(by_writer):
        cand = sorted(by_writer[w]); rng.shuffle(cand)
        picks += [(w, t, line) for t, line in cand[: a.per_writer]]
    print(f"writers {len(by_writer)}, sampled lines {len(picks)}")

    with open(out / "manifest.jsonl", "w", encoding="utf-8") as mf:
        for k, (w, t, line) in enumerate(picks):
            text = " ".join(x for _, x in sorted(words[(w, t, line)]))
            img = Image.open(io.BytesIO(z.read(f"cvl-database-1-1/{a.subset}/lines/{w}/{w}-{t}-{line}.tif")))
            gray = np.asarray(img.convert("L"))
            norm = flatten_illumination(gray)
            rel = f"lines/{w}-{t}-{line}.png"
            cv2.imwrite(str(out / rel), norm)
            mf.write(json.dumps({"id": f"cvl/{w}-{t}-{line}", "dataset": "cvl", "split": split, "image": rel,
                                 "text": text, "writer": f"cvl:{w}", "group": f"text{t}",
                                 "source": {"name": "CVL 1.1", "licence": "CC BY-NC 3.0 (readme) / CC BY-NC 4.0 (Zenodo)",
                                            "annotation": "word labels from CVL word file names"}},
                                ensure_ascii=False) + "\n")
            if k % 50 == 0:
                print(f"{k}/{len(picks)}", flush=True)
    (out / "summary.json").write_text(json.dumps({"lines": len(picks), "writers": len({p[0] for p in picks}),
                                                  "german_text_ids_excluded": sorted(german), "seed": a.seed, "subset": a.subset,
                                                  "per_writer": a.per_writer}, indent=2))
    print("done")


if __name__ == "__main__":
    main()
