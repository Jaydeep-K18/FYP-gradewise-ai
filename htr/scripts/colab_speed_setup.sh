#!/usr/bin/env bash
# Colab GPU speed benchmark: environment + public data (GNHK test only, no student scans).
# Run in /content/htr after unpacking the code bundle (gradewise_htr/, scripts/, tests/, models/*/calibration*.json,
# results/gnhk-test__deployed-cascade.predictions.jsonl, results/speed/gnhk-test-lines.sha1.json).
set -euo pipefail
cd /content/htr
nvidia-smi --query-gpu=name,memory.total,driver_version --format=csv,noheader
python -c "import os, platform, torch; print('python', platform.python_version(), '| cpus', os.cpu_count(), '| torch', torch.__version__, 'cuda', torch.version.cuda)"

# Same pinned versions as the laptop (torch: Colab's CUDA build). protobuf>=7.36.1 or the tokenizer silently changes.
grep -v -E '^(torch|torchvision)' requirements-train.txt > /tmp/req.txt
pip -q install -r /tmp/req.txt
# rapidocr-onnxruntime 1.4.4 (pure Python) declares Python < 3.13; Colab has 3.13, so install it without that check.
pip -q install onnxruntime==1.31.0 pyclipper shapely pyyaml six && pip -q install --no-deps --ignore-requires-python rapidocr-onnxruntime==1.4.4
python -c "import rapidocr_onnxruntime, onnxruntime; print('rapidocr ok, onnxruntime', onnxruntime.__version__)"
python -m pytest -q tests/test_data.py tests/test_metrics.py

# GNHK test pages from the same Hugging Face re-packaging the laptop used; the file must be byte-identical.
python - <<'EOF'
import hashlib, shutil
from pathlib import Path
from huggingface_hub import hf_hub_download, list_repo_files
repo = "radhakrishnadeshpande/gnhk-pagelevel"
name = next(f for f in list_repo_files(repo, repo_type="dataset") if Path(f).name.startswith("test-") and f.endswith(".parquet"))
dst = Path("data/public/gnhk"); dst.mkdir(parents=True, exist_ok=True)
shutil.copy(hf_hub_download(repo, name, repo_type="dataset"), dst / Path(name).name)
h = hashlib.sha256((dst / Path(name).name).read_bytes()).hexdigest()
assert h == "0394cdaad9ef1254c752dd5a0c016784041af3c58d29ee537a8869b6c8e48922", f"GNHK test parquet differs: {h}"
print("GNHK test parquet identical to the laptop copy")
EOF

# Line crops rebuilt with the same code; every crop's pixels must match the laptop's.
python -m gradewise_htr.gnhk --src data/public/gnhk --out data/processed/gnhk > /tmp/gnhk.log
python - <<'EOF'
import hashlib, json
from gradewise_htr.data import load_gray, read_manifest
exp = json.load(open("results/speed/gnhk-test-lines.sha1.json", encoding="utf-8"))
items = read_manifest("data/processed/gnhk/manifest.jsonl", {"test"})
bad = [it.id for it in items if exp.get(it.id) != [it.text, hashlib.sha1(load_gray(it.image_path).tobytes()).hexdigest()]]
assert len(items) == len(exp) and not bad, f"{len(items)} lines, {len(bad)} differ: {bad[:5]}"
print(f"all {len(items)} GNHK test line crops identical to the laptop's")
EOF
