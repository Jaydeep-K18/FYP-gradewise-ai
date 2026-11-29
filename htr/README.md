# GradeWise HTR — our own handwriting recogniser

The project's own handwriting recognition model (HTR), trained and evaluated on line images with transcriptions verified by a person.

```
scan (PDF/image) → pages → deskew + illumination flattening → text-line segmentation
   → fine-tuned TrOCR cascade (small reads every line, base re-reads uncertain ones; CPU)
   → lines + calibrated confidence + ink coverage → GradeWise (question association,
   rubric grading on TEXT only, review routing, teacher approval)
```

| Module | Purpose |
|---|---|
| `gradewise_htr/pages.py` | PDF/image → page images (originals never modified) |
| `gradewise_htr/preprocess.py` | grayscale, illumination flattening, ruled-line removal, deskew |
| `gradewise_htr/segment.py` | line segmentation: PP-OCRv4 text detector (ONNX) as line seeds + ink assignment + straightened line crops |
| `gradewise_htr/recognize.py` | TrOCR inference with per-line confidence (token log-probabilities) |
| `gradewise_htr/ingest.py` | contributor scans → pseudonymous page/line images + model drafts for annotation |
| `gradewise_htr/gnhk.py` | GNHK (CC BY 4.0) → line images with the same preprocessing |
| `gradewise_htr/data.py` | manifests, dataset loader, label format, augmentation |
| `gradewise_htr/train.py` | fine-tuning (CPU or CUDA), validation-based model selection, checkpoints, logs |
| `gradewise_htr/evaluate.py` | CER/WER (strict + content), writer bootstrap CIs, per-group errors, spelling preservation, confidence AUROC, latency |
| `gradewise_htr/calibrate.py` | calibrated line confidence + low-confidence threshold for review routing |
| `gradewise_htr/experiment.py` | leave-one-writer-out experiment on verified contributor lines |
| `gradewise_htr/bundle.py`, `notebooks/train_colab.ipynb` | GPU training on Colab/Kaggle |
| `gradewise_htr/service.py` | `htr-service` (FastAPI) used by the GradeWise worker; runs the small→base cascade |
| `gradewise_htr/cascade.py` | the cascade rule, and an offline tool to score it from saved predictions |
| `gradewise_htr/enhance.py` | experimental line-crop cleaning (E7; not deployed: it made full pages worse); `--enhance` on evaluate, calibrate, cascade and eval_pipeline |
| `gradewise_htr/wise.py` | WiSE-FT weight interpolation between a pretrained and a fine-tuned checkpoint (no training) |
| `gradewise_htr/cvl.py`, `remotezip.py` | external unseen-writer benchmark: a seeded sample of CVL lines fetched by HTTP range requests |
| `gradewise_htr/eval_pipeline.py` | end-to-end page evaluation (segmentation + recognition, optional cascade, ink coverage) |

## Setup (Windows, CPU)

```bash
python -m venv --system-site-packages htr/.venv      # reuses an installed CPU torch if present
htr/.venv/Scripts/python -m pip install -r htr/requirements.txt
cd htr && .venv/Scripts/python -m pytest -q tests
```

## Data workflow

```bash
cd htr
# 1. contributors' scans: data/raw/<writer-folder>/*.pdf  (folders map to W001, W002, ... in data/private/)
.venv/Scripts/python -m gradewise_htr.ingest segment --raw data/raw --out data/work/custom
.venv/Scripts/python -m gradewise_htr.ingest draft --out data/work/custom --model models/current
cd .. && npm run htr:import -w server        # then annotate in the app: Handwriting data
# 2. after verifying lines and recording consent: create a release in the app (e.g. hw-v1)
# 3. public data
cd htr && .venv/Scripts/python -m gradewise_htr.gnhk --src data/public/gnhk --out data/processed/gnhk
```

## Train and evaluate

```bash
# stage 1: GNHK (CPU run E1 used exactly this)
python -m gradewise_htr.train --run-name e1-gnhk-small --train data/processed/gnhk/manifest.jsonl:train \
    --val data/processed/gnhk/manifest.jsonl:val --epochs 2 --batch-size 16 --lr 3e-5 --eval-every 170
python -m gradewise_htr.evaluate run --model models/runs/e1-gnhk-small/best \
    --manifest data/processed/gnhk/manifest.jsonl:test --name gnhk-test__e1
# stage 2: writer-independent experiment on verified contributor lines
python -m gradewise_htr.experiment lowo --release data/releases/hw-v1 --init models/runs/e1-gnhk-small/best \
    --replay data/processed/gnhk/manifest.jsonl:train --name e2 --epochs 6
```

GPU: `python -m gradewise_htr.bundle --release data/releases/hw-v1`, upload `colab_bundle.zip` to Drive, and run `notebooks/train_colab.ipynb`.

## Run the service

```bash
# models/current = the deployed checkpoint (a copy of a runs/*/best folder, optionally with calibration.json)
htr/.venv/Scripts/python -m uvicorn --app-dir htr gradewise_htr.service:app --host 127.0.0.1 --port 8100
```

The GradeWise worker calls it when `TRANSCRIPTION_ENGINE=htr` (the default). `gemini-vision` remains only as a labelled baseline.

## Rules this code enforces

- Training manifests contain only lines a person approved, from writers whose consent is recorded, and never lines flagged as personal data (`server/src/services/htrDataset.ts#createRelease`).
- Transcriptions are stored verbatim. Normalisation is applied only when scoring, and both strict and content-level scores are reported.
- Model selection uses validation data only. Test writers are excluded from training (asserted in `train.py`/`experiment.py`).
- `data/`, `models/` and the pseudonym map are gitignored.
