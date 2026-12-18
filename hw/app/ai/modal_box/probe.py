#!/usr/bin/env python3
"""Snapshot for the Live Training Dashboard. Runs on the GPU box (or locally with HW_HOME=<dir>).

Prints one JSON object: utc, phase, evidence short sha, GPUs (nvidia-smi), train curve (binned),
val curve, eval progress per predictions file. Reads files only; writes nothing.
"""
from __future__ import annotations

import csv
import json
import os
import subprocess
from collections import Counter
from datetime import datetime, timezone

HOME = os.environ.get("HW_HOME", os.path.expanduser("~"))
HW = os.path.join(HOME, "hw")
MAX_POINTS = 240


def sh(*args: str) -> str:
    try:
        return subprocess.run(args, capture_output=True, text=True, timeout=10).stdout.strip()
    except (OSError, subprocess.TimeoutExpired):
        return ""


def gpus() -> list[dict]:
    out = sh("nvidia-smi", "--query-gpu=index,name,utilization.gpu,memory.used,memory.total,power.draw,temperature.gpu",
             "--format=csv,noheader,nounits")
    rows = []
    for line in out.splitlines():
        p = [x.strip() for x in line.split(",")]
        if len(p) == 7:
            num = lambda v: float(v) if v.replace(".", "", 1).isdigit() else None  # noqa: E731
            rows.append({"index": int(p[0]), "name": p[1], "util": num(p[2]), "mem_used": num(p[3]),
                         "mem_total": num(p[4]), "power": num(p[5]), "temp": num(p[6])})
    return rows


def read_csv(path: str) -> list[dict]:
    try:
        with open(path, newline="") as f:
            return list(csv.DictReader(f))
    except OSError:
        return []


def train_curve() -> dict:
    tr = read_csv(f"{HW}/results/train/train-log.csv")
    va = read_csv(f"{HW}/results/train/val-log.csv")
    pts = []
    if tr:
        size = max(1, len(tr) // MAX_POINTS)
        for i in range(0, len(tr), size):
            chunk = tr[i:i + size]
            pts.append([int(chunk[-1]["step"]), sum(float(r["train_loss"]) for r in chunk) / len(chunk)])
    last = tr[-1] if tr else {}
    return {"train": pts, "val": [[int(r["step"]), float(r["val_loss"]), float(r["val_metric"]), int(r["epoch"])]
                                  for r in va],
            "last": {k: last.get(k) for k in ("ts_utc", "step", "epoch", "train_loss", "lr", "gpu_mem_mb")},
            "first_ts": tr[0]["ts_utc"] if tr else None}


def eval_progress() -> list[dict]:
    total_hidden = max(0, len(read_csv(f"{HOME}/hidden_eval/manifest.csv")))
    out = []
    for label, rel in (("baseline · hidden", "quality/baseline_predictions.jsonl"),
                       ("trained · hidden", "quality/predictions.jsonl"),
                       ("val (both models)", "train/val_predictions.jsonl")):
        path = f"{HW}/results/{rel}"
        if not os.path.exists(path):
            continue
        n = err = 0
        ups: Counter = Counter()
        with open(path) as f:
            for line in f:
                try:
                    r = json.loads(line)
                except ValueError:
                    continue
                n += 1
                err += 1 if r.get("error") else 0
                for u in (r.get("x_upstream") or "none").split(", "):
                    ups[u] += 1
        out.append({"label": label, "done": n, "total": total_hidden if "hidden" in label else None,
                    "errors": err, "upstreams": dict(sorted(ups.items()))})
    return out


def main():
    phase = ""
    try:
        phase = open(f"{HW}/PHASE").read().strip()
    except OSError:
        pass
    print(json.dumps({
        "utc": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "phase": phase,
        "evidence_sha": sh("git", "-C", f"{HOME}/evidence", "rev-parse", "--short", "HEAD"),
        "gpus": gpus(),
        "curve": train_curve(),
        "eval": eval_progress(),
    }))


if __name__ == "__main__":
    main()
