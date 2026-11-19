"""Pack code + line-level training data into one zip for a cloud GPU (Colab/Kaggle).

    python -m gradewise_htr.bundle --release data/releases/hw-v1 --out colab_bundle.zip

Contains ONLY: the gradewise_htr package, requirements, the processed GNHK lines
(CC BY 4.0) and, if given, one frozen release of human-verified contributor
lines (pseudonymous; lines flagged as personal data are already excluded).
Never contains raw scans, page images or data/private/.
"""
from __future__ import annotations

import argparse
import zipfile
from pathlib import Path


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--release", default=None)
    ap.add_argument("--no-gnhk", action="store_true")
    ap.add_argument("--out", default="colab_bundle.zip")
    a = ap.parse_args()
    roots = [Path("gradewise_htr"), Path("requirements.txt"), Path("tests")]
    if not a.no_gnhk:
        roots.append(Path("data/processed/gnhk"))
    if a.release:
        rel = Path(a.release)
        assert rel.parent.name == "releases" and (rel / "release.json").exists(), "not a frozen release"
        roots.append(rel)
    n = 0
    with zipfile.ZipFile(a.out, "w", compression=zipfile.ZIP_STORED) as z:
        for r in roots:
            files = [r] if r.is_file() else sorted(p for p in r.rglob("*") if p.is_file())
            for f in files:
                if "__pycache__" in f.parts or "private" in f.parts or "raw" in f.parts:
                    continue
                z.write(f, f.as_posix()); n += 1
    print(f"{a.out}: {n} files, {Path(a.out).stat().st_size / 1e6:.0f} MB")


if __name__ == "__main__":
    main()
