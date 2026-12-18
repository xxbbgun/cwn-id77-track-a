#!/usr/bin/env python3
"""M3 / C2 (phase `eval`): send every item through NGINX (http://127.0.0.1:8080) in ORDER,
4 requests at a time, 1 request per item, no retries. Writes one JSON line per item as it
completes (predictions.jsonl schema of the central README).

    # validation (M3) -> results/train/val_predictions.jsonl (both models in one file, with truth)
    NONCE=... python run_eval.py --split val --data ~/data/roadcount --model trained \
        --out ~/hw/results/train/val_predictions.jsonl
    # hidden set (C2)
    NONCE=... python run_eval.py --split hidden --hidden ~/hidden_eval --model trained \
        --out ~/hw/results/quality/predictions.jsonl
    NONCE=... python run_eval.py --split hidden --hidden ~/hidden_eval --model baseline \
        --out ~/hw/results/quality/baseline_predictions.jsonl

The upstreams must already serve --model (launch.sh c3 <model>); a reply from the other model
stops the run.
"""
from __future__ import annotations

import argparse
import csv
import glob
import json
import os
import sys
import threading
from concurrent.futures import ThreadPoolExecutor

import requests

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from client import api_key, iso, payload, post  # noqa: E402
from common import (CLASSES, nonce_from_env, order_from_nonce, score,  # noqa: E402
                    sha256_file, tag_from_nonce)


def load_val(data_dir: str) -> dict:
    with open(os.path.join(data_dir, "truth_val.json")) as f:
        truths = json.load(f)
    return {t["id"]: {"path": os.path.join(data_dir, "images", "val", t["file"]),
                      "truth": {c: t[c] for c in CLASSES}} for t in truths}


def load_hidden(hidden_dir: str) -> dict:
    items = {}
    with open(os.path.join(hidden_dir, "manifest.csv")) as f:
        for row in csv.DictReader(f):
            paths = [p for p in glob.glob(os.path.join(hidden_dir, row["id"] + ".*")) if not p.endswith(".csv")]
            if len(paths) != 1:
                raise SystemExit(f"{row['id']}: expected 1 file, found {paths}")
            if sha256_file(paths[0]) != row["sha256"]:
                raise SystemExit(f"{row['id']}: sha256 does not match manifest.csv")
            items[row["id"]] = {"path": paths[0], "truth": None}
    return items


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--split", choices=["val", "hidden"], required=True)
    ap.add_argument("--model", choices=["trained", "baseline"])
    ap.add_argument("--out")
    ap.add_argument("--print-order", type=int, default=0,
                    help="print the first N items of ORDER (file paths) and exit, e.g. 10 for step C1")
    ap.add_argument("--data", help="prep_data.py folder (val)")
    ap.add_argument("--hidden", help="hidden_eval/ folder with manifest.csv (hidden)")
    ap.add_argument("--url", default="http://127.0.0.1:8080")
    ap.add_argument("--concurrency", type=int, default=4)
    ap.add_argument("--limit", type=int, default=0, help="rehearsal only: first N of ORDER")
    args = ap.parse_args()

    nonce = nonce_from_env()
    tag = tag_from_nonce(nonce)
    items = load_val(args.data) if args.split == "val" else load_hidden(args.hidden)
    order = order_from_nonce(nonce, list(items))
    if args.print_order:
        for i in order[:args.print_order]:
            print(items[i]["path"])
        return
    if not (args.model and args.out):
        ap.error("--model and --out are required")
    if args.limit:
        order = order[:args.limit]

    key = api_key()
    os.makedirs(os.path.dirname(os.path.abspath(args.out)), exist_ok=True)
    done = set()
    if os.path.exists(args.out):  # never send an item twice for the same model
        with open(args.out) as f:
            done = {(r["id"], r["model"]) for r in map(json.loads, filter(str.strip, f))}
    todo = [i for i in order if (i, args.model) not in done]
    if len(todo) < len(order):
        print(f"skip {len(order) - len(todo)} items already in {args.out} for model={args.model}")

    lock = threading.Lock()
    local = threading.local()
    stop = threading.Event()
    rows = []
    out = open(args.out, "a")

    def one(item_id: str):
        if stop.is_set():
            return
        if not hasattr(local, "s"):
            local.s = requests.Session()
        it = items[item_id]
        with open(it["path"], "rb") as f:
            body = payload(item_id, os.path.basename(it["path"]), f.read())
        r = post(local.s, args.url.rstrip("/") + "/predict", key, body)
        b = r["body"] or {}
        err = r["error"]
        if not err and b.get("model") != args.model:
            stop.set()  # wrong servers are up: do not record this item, so a rerun can send it
            print(f"{item_id}: reply from model={b.get('model')}, expected {args.model}", file=sys.stderr)
            return
        row = {"tag": tag, "id": item_id, "model": args.model, "request_id": r["request_id"],
               "x_upstream": r["x_upstream"], "t_send": iso(r["t_start"]),
               "t_recv": iso(r["t_end"] or r["t_start"]), "status": r["status"],
               "raw": b.get("raw"), "answer": None if err else b.get("answer"), "error": err}
        if row["raw"]:
            row["raw"] = {k: row["raw"][k] for k in ("boxes", "conf_threshold", "imgsz") if k in row["raw"]}
        if it["truth"] is not None:
            row["truth"] = it["truth"]
        with lock:
            out.write(json.dumps(row, ensure_ascii=False) + "\n")
            out.flush()
            rows.append(row)
            if len(rows) % 50 == 0:
                print(f"{len(rows)}/{len(todo)}", flush=True)

    with ThreadPoolExecutor(args.concurrency) as pool:
        list(pool.map(one, todo))
    out.close()

    if stop.is_set():
        raise SystemExit(f"STOPPED: upstreams are not serving model={args.model}. Run launch.sh c3 {args.model}")
    errors = sum(1 for r in rows if r["error"])
    ups = {}
    for r in rows:
        for u in (r["x_upstream"] or "none").split(", "):
            ups[u] = ups.get(u, 0) + 1
    summary = {"split": args.split, "model": args.model, "sent": len(rows), "errors": errors, "upstreams": ups}
    if args.split == "val" and rows:
        summary["score"] = score(rows)
    print(json.dumps(summary, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
