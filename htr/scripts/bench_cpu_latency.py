"""
CPU inference latency probe for pretrained TrOCR handwriting checkpoints.

    htr/.venv/Scripts/python htr/scripts/bench_cpu_latency.py <line_image> [model ...]

Measures LATENCY ONLY. The default probe image is an IAM line used in the
Hugging Face TrOCR documentation; IAM is the fine-tuning set of these
checkpoints, so the transcription accuracy printed here is NOT evidence of
recognition quality. Real accuracy is measured later on held-out writers.

Also shows how a per-line confidence is obtained from token log-probabilities,
which the GradeWise review router will use (after calibration).
"""
import statistics
import sys
import time

import torch
from PIL import Image
from transformers import TrOCRProcessor, VisionEncoderDecoderModel

image_path = sys.argv[1]
models = sys.argv[2:] or ["microsoft/trocr-small-handwritten", "microsoft/trocr-base-handwritten"]
image = Image.open(image_path).convert("RGB")
torch.set_num_threads(max(1, torch.get_num_threads()))

for name in models:
    t0 = time.perf_counter()
    processor = TrOCRProcessor.from_pretrained(name)
    model = VisionEncoderDecoderModel.from_pretrained(name).eval()
    load_s = time.perf_counter() - t0
    params = sum(p.numel() for p in model.parameters()) / 1e6
    pixel_values = processor(images=image, return_tensors="pt").pixel_values

    for beams in (1, 4):
        times = []
        for i in range(4):  # first run is warm-up
            t = time.perf_counter()
            with torch.inference_mode():
                out = model.generate(pixel_values, num_beams=beams, max_new_tokens=64, output_scores=True, return_dict_in_generate=True)
            if i > 0:
                times.append(time.perf_counter() - t)
        text = processor.batch_decode(out.sequences, skip_special_tokens=True)[0]
        scores = model.compute_transition_scores(out.sequences, out.scores, getattr(out, "beam_indices", None), normalize_logits=True)
        mean_logp = scores[0][torch.isfinite(scores[0])].mean().item()
        print(
            f"{name} | {params:.0f}M params | load {load_s:.1f}s | beams={beams} | "
            f"median {statistics.median(times):.2f}s/line | mean token log-prob {mean_logp:.3f} | text: {text!r}"
        )
