"""Weight-space interpolation between a pretrained and a fine-tuned TrOCR checkpoint.

WiSE-FT (Wortsman et al., "Robust fine-tuning of zero-shot models", CVPR 2022):
    theta(alpha) = (1 - alpha) * theta_pretrained + alpha * theta_finetuned
No training and no new data: it trades a little in-domain accuracy for robustness under
distribution shift. Here the shift is from GNHK's in-the-wild phone photos (fine-tuning domain) to
other handwriting (e.g. CVL's scanned forms, IAM-like). alpha is chosen on validation data only.

    python -m gradewise_htr.wise --pre microsoft/trocr-small-handwritten --ft models/small \
        --alpha 0.5 --out models/wise/small-a0.50
"""
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import torch
from transformers import TrOCRProcessor, VisionEncoderDecoderModel


def interpolate(pre: str, ft: str, alpha: float) -> VisionEncoderDecoderModel:
    model = VisionEncoderDecoderModel.from_pretrained(ft)
    sd = model.state_dict()
    sd_pre = VisionEncoderDecoderModel.from_pretrained(pre).state_dict()
    missing = set(sd) ^ set(sd_pre)
    if missing:
        raise ValueError(f"checkpoints differ in parameters: {sorted(missing)[:5]}")
    with torch.no_grad():
        for k, v in sd.items():
            if v.dtype.is_floating_point:
                sd[k] = (1 - alpha) * sd_pre[k].to(v.dtype) + alpha * v
    model.load_state_dict(sd)
    return model


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pre", required=True, help="pretrained checkpoint (HF id or folder)")
    ap.add_argument("--ft", required=True, help="fine-tuned checkpoint folder")
    ap.add_argument("--alpha", type=float, required=True)
    ap.add_argument("--out", required=True)
    a = ap.parse_args()
    if not 0.0 <= a.alpha <= 1.0:
        raise SystemExit("alpha must be in [0, 1]")
    model = interpolate(a.pre, a.ft, a.alpha)
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    model.save_pretrained(out)
    TrOCRProcessor.from_pretrained(a.ft).save_pretrained(out)
    ft_meta_p = Path(a.ft) / "gradewise_model.json"
    ft_meta = json.loads(ft_meta_p.read_text()) if ft_meta_p.exists() else {}
    base = ft_meta.get("version", Path(a.ft).name)
    (out / "gradewise_model.json").write_text(json.dumps({
        "version": f"{base}-wise{a.alpha:.2f}", "method": "WiSE-FT weight interpolation", "base_model": a.pre,
        "pretrained": a.pre, "finetuned": a.ft, "finetuned_version": base, "alpha": a.alpha,
        "created": time.strftime("%Y-%m-%dT%H:%M:%S"),
    }, indent=2))
    print(f"saved {out} (alpha={a.alpha})")


if __name__ == "__main__":
    main()
