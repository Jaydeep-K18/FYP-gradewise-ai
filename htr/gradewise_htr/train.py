"""Fine-tune a TrOCR checkpoint on verified text-line manifests.

Runs on CPU (small experiments) or a CUDA GPU (Colab/Kaggle), same code.

    python -m gradewise_htr.train --run-name e1-gnhk \
        --train data/processed/gnhk/manifest.jsonl:train \
        --val   data/processed/gnhk/manifest.jsonl:val \
        --epochs 2 --batch-size 16 --lr 5e-5

Model selection uses ONLY the validation split (strict CER, greedy decoding).
The test split is never read here.
"""
from __future__ import annotations

import argparse
import json
import math
import os
import platform
import random
import time
from pathlib import Path

import numpy as np
import torch
from torch.utils.data import DataLoader
from transformers import TrOCRProcessor, VisionEncoderDecoderModel, get_linear_schedule_with_warmup

from .data import Augment, LineDataset, StrongAugment, collate, load_gray, read_manifest
from .metrics import Sample, cer_wer
from .recognize import Recognizer


def parse_spec(spec: str):
    path, _, splits = spec.partition(":")
    return path, (set(splits.split(",")) if splits else None)


def load_items(specs, include=None, exclude=None):
    items = []
    for s in specs:
        p, sp = parse_spec(s)
        items += read_manifest(p, sp, writers=include, exclude_writers=exclude)
    return items


def set_seed(seed: int):
    random.seed(seed); np.random.seed(seed); torch.manual_seed(seed)


@torch.inference_mode()
def validate(model, processor, items, device, batch_size=16, max_new_tokens=96):
    model.eval()
    preds = []
    for s in range(0, len(items), batch_size):
        chunk = items[s:s + batch_size]
        imgs = [Recognizer.to_pil(load_gray(it.image_path)) for it in chunk]
        pv = processor(images=imgs, return_tensors="pt").pixel_values.to(device)
        out = model.generate(pv, num_beams=1, max_new_tokens=max_new_tokens)
        preds += [t.strip() for t in processor.batch_decode(out, skip_special_tokens=True)]
    model.train()
    samples = [Sample(it.text, p, it.writer) for it, p in zip(items, preds)]
    cer, wer = cer_wer(samples, "strict")
    ccer, cwer = cer_wer(samples, "content")
    return {"cer": cer, "wer": wer, "content_cer": ccer, "content_wer": cwer, "n": len(items)}, preds


def save(model, processor, out: Path, meta: dict):
    out.mkdir(parents=True, exist_ok=True)
    model.save_pretrained(out)
    processor.save_pretrained(out)
    (out / "gradewise_model.json").write_text(json.dumps(meta, indent=2))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--run-name", required=True)
    ap.add_argument("--model", default="microsoft/trocr-small-handwritten")
    ap.add_argument("--train", action="append", required=True, help="manifest.jsonl[:split,split]")
    ap.add_argument("--val", action="append", required=True)
    ap.add_argument("--include-writers", default=None, help="comma list; train only on these writers")
    ap.add_argument("--exclude-writers", default=None, help="comma list; never train on these writers")
    ap.add_argument("--out-dir", default="models/runs")
    ap.add_argument("--epochs", type=float, default=2)
    ap.add_argument("--max-steps", type=int, default=0)
    ap.add_argument("--batch-size", type=int, default=16)
    ap.add_argument("--grad-accum", type=int, default=1)
    ap.add_argument("--lr", type=float, default=5e-5)
    ap.add_argument("--warmup", type=float, default=0.1, help="fraction of steps")
    ap.add_argument("--weight-decay", type=float, default=0.01)
    ap.add_argument("--label-smoothing", type=float, default=0.0)
    ap.add_argument("--no-augment", action="store_true")
    ap.add_argument("--augment", choices=["mild", "strong"], default="mild")
    ap.add_argument("--eval-every", type=int, default=0, help="optimizer steps; 0 = once per epoch")
    ap.add_argument("--val-limit", type=int, default=0)
    ap.add_argument("--limit-train", type=int, default=0)
    ap.add_argument("--seed", type=int, default=13)
    ap.add_argument("--device", default="cuda" if torch.cuda.is_available() else "cpu")
    ap.add_argument("--fp16", action="store_true")
    ap.add_argument("--threads", type=int, default=0)
    ap.add_argument("--workers", type=int, default=0)
    a = ap.parse_args()

    if a.threads:
        torch.set_num_threads(a.threads)
    set_seed(a.seed)
    run_dir = Path(a.out_dir) / a.run_name
    run_dir.mkdir(parents=True, exist_ok=True)
    inc = set(a.include_writers.split(",")) if a.include_writers else None
    exc = set(a.exclude_writers.split(",")) if a.exclude_writers else None
    train_items = load_items(a.train, inc, exc)
    val_items = load_items(a.val)
    if exc:
        leak = {it.writer for it in train_items} & exc
        assert not leak, f"writer leakage: {leak}"
    if a.limit_train:
        rng = random.Random(a.seed); rng.shuffle(train_items); train_items = train_items[: a.limit_train]
    if a.val_limit:
        val_items = val_items[: a.val_limit]
    overlap = {it.writer for it in train_items} & {it.writer for it in val_items}

    processor = TrOCRProcessor.from_pretrained(a.model)
    model = VisionEncoderDecoderModel.from_pretrained(a.model)
    gc = model.generation_config
    model.config.decoder_start_token_id = gc.decoder_start_token_id
    model.config.pad_token_id = gc.pad_token_id
    model.config.eos_token_id = gc.eos_token_id
    device = torch.device(a.device)
    model.to(device).train()

    aug = None if a.no_augment else (StrongAugment(seed=a.seed) if a.augment == "strong" else Augment(seed=a.seed))
    ds = LineDataset(train_items, processor, augment=aug)
    dl = DataLoader(ds, batch_size=a.batch_size, shuffle=True, collate_fn=collate, num_workers=a.workers,
                    generator=torch.Generator().manual_seed(a.seed), drop_last=False)
    steps_per_epoch = math.ceil(len(dl) / a.grad_accum)
    total = a.max_steps or int(math.ceil(steps_per_epoch * a.epochs))
    opt = torch.optim.AdamW(model.parameters(), lr=a.lr, weight_decay=a.weight_decay)
    sched = get_linear_schedule_with_warmup(opt, int(a.warmup * total), total)
    scaler = torch.amp.GradScaler("cuda", enabled=a.fp16 and device.type == "cuda")
    eval_every = a.eval_every or steps_per_epoch
    loss_fn = torch.nn.CrossEntropyLoss(ignore_index=-100, label_smoothing=a.label_smoothing)

    run = {
        "run_name": a.run_name, "base_model": a.model, "args": vars(a),
        "train_lines": len(train_items), "train_writers": len({i.writer for i in train_items}),
        "val_lines": len(val_items), "val_writers": len({i.writer for i in val_items}),
        "train_val_writer_overlap": len(overlap),
        "device": str(device), "gpu": torch.cuda.get_device_name(0) if device.type == "cuda" else None,
        "cpu": platform.processor(), "torch": torch.__version__, "threads": torch.get_num_threads(),
        "steps_total": total, "steps_per_epoch": steps_per_epoch,
    }
    (run_dir / "run.json").write_text(json.dumps(run, indent=2))
    log = open(run_dir / "train_log.jsonl", "a", encoding="utf-8")

    def log_event(**kw):
        kw["time"] = time.time()
        log.write(json.dumps(kw) + "\n"); log.flush()
        print(json.dumps(kw), flush=True)

    t_start = time.time()
    base_val, _ = validate(model, processor, val_items, device)
    log_event(event="val", step=0, **base_val)
    best = base_val["cer"]
    best_step = 0
    step = micro = 0
    running = []
    done = False
    while not done:
        for batch in dl:
            pv = batch["pixel_values"].to(device); labels = batch["labels"].to(device)
            with torch.autocast(device_type="cuda", dtype=torch.float16, enabled=a.fp16 and device.type == "cuda"):
                out = model(pixel_values=pv, labels=labels)
                logits = out.logits
                loss = loss_fn(logits.reshape(-1, logits.shape[-1]).float(), labels.reshape(-1)) / a.grad_accum
            scaler.scale(loss).backward()
            running.append(loss.item() * a.grad_accum)
            micro += 1
            if micro % a.grad_accum:
                continue
            scaler.unscale_(opt)
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            scaler.step(opt); scaler.update(); opt.zero_grad(set_to_none=True); sched.step()
            step += 1
            if step % 10 == 0:
                log_event(event="train", step=step, epoch=round(step / steps_per_epoch, 3),
                          loss=float(np.mean(running)), lr=sched.get_last_lr()[0],
                          elapsed_min=round((time.time() - t_start) / 60, 2))
                running = []
            if step % eval_every == 0 or step == total:
                v, preds = validate(model, processor, val_items, device)
                log_event(event="val", step=step, **v)
                if v["cer"] < best:
                    best, best_step = v["cer"], step
                    save(model, processor, run_dir / "best", {
                        "version": f"gw-{a.run_name}-s{step}", "base_model": a.model, "step": step,
                        "val": v, "train_lines": len(train_items), "created": time.strftime("%Y-%m-%dT%H:%M:%S"),
                    })
            if step >= total:
                done = True
                break
    minutes = (time.time() - t_start) / 60
    run.update({"train_minutes": round(minutes, 1), "best_val_cer": best, "best_step": best_step,
                "baseline_val": base_val, "improved": best_step > 0})
    (run_dir / "run.json").write_text(json.dumps(run, indent=2))
    log_event(event="done", best_val_cer=best, best_step=best_step, minutes=round(minutes, 1))


if __name__ == "__main__":
    main()
