#!/usr/bin/env python3
"""M2 (phase `train`): fine-tune yolo11s.pt on car / bus / truck on 1 GPU.

- seed = int(sha256(NONCE)[:8], 16) for python / numpy / torch / ultralytics
- wall-clock budget via Ultralytics `time` (hours), default 50 min < 60 min limit (K5)
- train-log.csv: 1 line per optimizer step (nbs = batch, so no gradient accumulation)
- val-log.csv:   1 line per epoch, val_metric = mAP50 on validation
- copies best.pt to <results>/weights/best.pt (under ~/hw/results so recorder hashes it),
  writes train-config.json, model-card.json and curves.png

    NONCE=xxxxxxxxxxxx python train.py --data data/roadcount/data.yaml --results ~/hw/results/train
"""
from __future__ import annotations

import argparse
import csv
import os
import random
import shutil
import sys
import time

import numpy as np
import torch
from ultralytics import YOLO

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from common import (nonce_from_env, seed_from_nonce, sha256_file, tag_from_nonce,  # noqa: E402
                    utc_now, write_json)


def gpu_mem_mb() -> float:
    if torch.cuda.is_available():
        return round(torch.cuda.max_memory_reserved() / 2**20, 1)
    return 0.0


def plot_curves(train_csv: str, val_csv: str, out_png: str) -> None:
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    import pandas as pd

    tr, va = pd.read_csv(train_csv), pd.read_csv(val_csv)
    fig, ax = plt.subplots(1, 2, figsize=(12, 4.2))
    ax[0].plot(tr["step"], tr["train_loss"], lw=0.6, alpha=0.5, label="train_loss (step)")
    ax[0].plot(tr["step"], tr["train_loss"].rolling(50, min_periods=1).mean(), lw=1.6, label="train_loss (avg 50)")
    ax[0].plot(va["step"], va["val_loss"], "o-", lw=1.6, label="val_loss (epoch)")
    ax[0].set_xlabel("optimizer step"); ax[0].set_ylabel("loss"); ax[0].legend(); ax[0].grid(alpha=0.3)
    ax[1].plot(va["epoch"], va["val_metric"], "o-", color="tab:green")
    ax[1].set_xlabel("epoch"); ax[1].set_ylabel("mAP50 (validation)"); ax[1].grid(alpha=0.3)
    fig.suptitle(f"RoadCount · {tr['tag'].iloc[0]}")
    fig.tight_layout()
    fig.savefig(out_png, dpi=110)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--results", required=True, help="~/hw/results/train on the rented machine")
    ap.add_argument("--minutes", type=float, default=50.0, help="training budget (< 60)")
    ap.add_argument("--epochs", type=int, default=300, help="upper bound; the time budget decides")
    ap.add_argument("--batch", type=int, default=32)
    ap.add_argument("--imgsz", type=int, default=640)
    ap.add_argument("--lr0", type=float, default=0.01)
    ap.add_argument("--device", default="0")
    ap.add_argument("--workers", type=int, default=8)
    ap.add_argument("--project", default="runs")
    args = ap.parse_args()
    if args.minutes >= 60:
        raise SystemExit("--minutes must be < 60 (phase `train` limit)")

    nonce = nonce_from_env()
    tag, seed = tag_from_nonce(nonce), seed_from_nonce(nonce)
    os.makedirs(args.results, exist_ok=True)
    random.seed(seed); np.random.seed(seed); torch.manual_seed(seed)
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(seed)

    train_csv = os.path.join(args.results, "train-log.csv")
    val_csv = os.path.join(args.results, "val-log.csv")
    ft = open(train_csv, "w", newline="")
    fv = open(val_csv, "w", newline="")
    wt, wv = csv.writer(ft), csv.writer(fv)
    wt.writerow(["tag", "ts_utc", "step", "epoch", "train_loss", "lr", "gpu_mem_mb"])
    wv.writerow(["tag", "ts_utc", "epoch", "step", "val_loss", "val_metric"])
    state = {"step": 0, "best_epoch": 0, "best_map": -1.0}

    def on_train_batch_end(trainer):
        state["step"] += 1
        items = trainer.loss_items
        if items is None:
            loss = float("nan")
        elif isinstance(items, dict):  # newer Ultralytics: {"box": t, "cls": t, "dfl": t}
            loss = float(sum(float(v) for v in items.values()))
        else:
            loss = float(items.sum())
        lr = trainer.optimizer.param_groups[0]["lr"]
        wt.writerow([tag, utc_now(), state["step"], trainer.epoch + 1, f"{loss:.6f}", f"{lr:.8f}", gpu_mem_mb()])
        if state["step"] % 20 == 0:
            ft.flush()

    def on_fit_epoch_end(trainer):
        # Ultralytics re-validates best.pt after the last epoch; no new steps -> not a new epoch.
        if state["step"] == state.get("last_val_step"):
            return
        state["last_val_step"] = state["step"]
        m = trainer.metrics or {}
        val_loss = sum(float(v) for k, v in m.items() if k.startswith("val/") and k.endswith("_loss"))
        map50 = float(m.get("metrics/mAP50(B)", 0.0))
        epoch = trainer.epoch + 1
        if map50 > state["best_map"]:
            state["best_map"], state["best_epoch"] = map50, epoch
        wv.writerow([tag, utc_now(), epoch, state["step"], f"{val_loss:.6f}", f"{map50:.6f}"])
        fv.flush(); ft.flush()
        print(f"[{tag}] epoch {epoch} step {state['step']} val_loss {val_loss:.4f} mAP50 {map50:.4f}", flush=True)

    model = YOLO("yolo11s.pt")
    model.add_callback("on_train_batch_end", on_train_batch_end)
    model.add_callback("on_fit_epoch_end", on_fit_epoch_end)

    t0 = time.time()
    model.train(
        data=args.data, epochs=args.epochs, time=args.minutes / 60.0, imgsz=args.imgsz,
        batch=args.batch, nbs=args.batch, lr0=args.lr0, optimizer="SGD", device=args.device,
        workers=args.workers, seed=seed % (2**32), deterministic=True, patience=1000,
        project=args.project, name=tag, exist_ok=True, plots=False, verbose=True,
    )
    train_seconds = round(time.time() - t0, 1)
    ft.close(); fv.close()

    best_src = os.path.join(model.trainer.save_dir, "weights", "best.pt")
    wdir = os.path.join(args.results, "weights")
    os.makedirs(wdir, exist_ok=True)
    best = os.path.join(wdir, "best.pt")
    shutil.copy2(best_src, best)
    print(f"best.pt sha256 {sha256_file(best)}", flush=True)

    epochs_run = model.trainer.epoch + 1
    config = {
        "tag": tag, "base_model": "yolo11s.pt", "method": "finetune", "seed": seed,
        "epochs": epochs_run, "batch_size": args.batch, "learning_rate": args.lr0,
        "image_size": args.imgsz, "gpus": 1,
        "conf_threshold": None,  # chosen on validation by eval_val.py, then filled in
        "selected_checkpoint": "best.pt",
        "selected_from": "Ultralytics best.pt = highest fitness (0.1·mAP50 + 0.9·mAP50-95) on validation only",
        "best_epoch_map50": state["best_epoch"], "optimizer": "SGD", "nbs": args.batch,
        "time_budget_min": args.minutes, "train_seconds": train_seconds,
        "total_optimizer_steps": state["step"], "raw_conf_floor": 0.10,
        "splits_used": {"train": "train (2,634)", "val": "validation (458)", "test": "not used"},
        "classes": {"0": "car", "1": "bus", "2": "truck"},
    }
    write_json(os.path.join(args.results, "train-config.json"), config)
    write_json(os.path.join(args.results, "model-card.json"), {
        "tag": tag, "base_model": "yolo11s.pt", "train_seconds": train_seconds,
        "best_epoch": state["best_epoch"], "epochs": epochs_run, "seed": seed, "image_size": args.imgsz,
        "classes": ["car", "bus", "truck"],
        "files": [{"name": "best.pt", "sha256": sha256_file(best), "bytes": os.path.getsize(best)}],
    })
    plot_curves(train_csv, val_csv, os.path.join(args.results, "curves.png"))
    print(f"done: {epochs_run} epochs, {state['step']} steps, {train_seconds}s", flush=True)


if __name__ == "__main__":
    main()
