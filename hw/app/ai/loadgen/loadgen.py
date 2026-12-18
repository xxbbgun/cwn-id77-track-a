#!/usr/bin/env python3
"""C3 / C4 (phases `load`, `failover`): closed-loop load through NGINX http://127.0.0.1:8080.

    # capacity of one config (run on the GPU node, NGINX reloaded with that config's file)
    NONCE=... python loadgen.py --config c1 --hidden ~/hidden_eval
    NONCE=... python loadgen.py --config c2 --hidden ~/hidden_eval
    NONCE=... python loadgen.py --config c3 --hidden ~/hidden_eval
    # failover on c3: N_f = max(1, floor(capacity_c3 * 0.5)), stop GPU-1 group at second 30
    NONCE=... python loadgen.py --config failover --hidden ~/hidden_eval

Each simulated user u sends, waits for the reply, then sends its next request j with image
ORDER[(u + j) % len(ORDER)], think time 0. Levels 1,2,4,...,256 run in order; each is 10 s warm-up + 60 s measured; the run
stops after 2 failed levels in a row. Every request (warm-up and errors included) is appended to
results/serving/loadgen_raw.jsonl as it completes. --warmup/--measure/--levels exist only for
rehearsal; the defaults are the protocol.
"""
from __future__ import annotations

import argparse
import itertools
import json
import math
import os
import subprocess
import sys
import threading
import time

import requests

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, ".."))
sys.path.insert(0, os.path.join(HERE, "..", "eval"))
from client import api_key, iso, payload, post  # noqa: E402
from common import nonce_from_env, order_from_nonce, tag_from_nonce  # noqa: E402
from metrics import config_summary, level_stats  # noqa: E402
from run_eval import load_hidden, load_val  # noqa: E402

LEVELS = [1, 2, 4, 8, 16, 32, 48, 64, 96, 128, 192, 256]


class Writer:
    def __init__(self, path: str):
        os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
        self.path, self.lock = path, threading.Lock()
        self.rows = [json.loads(l) for l in open(path) if l.strip()] if os.path.exists(path) else []
        self.f = open(path, "a")

    def write(self, row: dict):
        with self.lock:
            self.f.write(json.dumps(row) + "\n")
            self.f.flush()
            self.rows.append(row)

    def next_run(self, config: str, n: int) -> int:
        return 1 + max([r["run"] for r in self.rows if r["config"] == config and r["n"] == n], default=0)


def run_level(args, ctx, config: str, n: int, seconds: float) -> list[dict]:
    """n users, closed loop, send until level_start + seconds; returns the rows of this level."""
    run = ctx["writer"].next_run(config, n)
    level_start = time.time()
    level_iso = iso(level_start)
    until = level_start + seconds
    rows: list[dict] = []

    def user(u: int):
        s = requests.Session()
        for j in itertools.count():  # README: user u, request j -> ORDER[(u + j) % len(ORDER)]
            if time.time() >= until:
                break
            item_id, body = ctx["items"][(u + j) % len(ctx["items"])]
            r = post(s, ctx["url"], ctx["key"], body)
            row = {"tag": ctx["tag"], "config": config, "n": n, "run": run, "user": u, "item_id": item_id,
                   "level_start": level_iso, "t_start": iso(r["t_start"]), "t_first": iso(r["t_first"]),
                   "t_end": iso(r["t_end"]), "status": r["status"], "error": r["error"],
                   "request_id": r["request_id"], "x_upstream": r["x_upstream"]}
            ctx["writer"].write(row)
            rows.append(row)

    threads = [threading.Thread(target=user, args=(u,), daemon=True) for u in range(n)]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    return rows


def capacity_run(args, ctx):
    fails = 0
    for n in args.levels:
        rows = run_level(args, ctx, args.config, n, args.warmup + args.measure)
        st = level_stats(rows, args.warmup, args.measure, args.slo_ms)
        print(json.dumps({"config": args.config, **st}), flush=True)
        fails = 0 if st["pass"] else fails + 1
        if fails == 2:
            print("stop: 2 levels in a row failed the SLO")
            break


def failover_run(args, ctx):
    n = args.n
    if not n:
        cap = config_summary(ctx["writer"].rows, "c3", warmup=args.warmup, measure=args.measure,
                             slo_ms=args.slo_ms)["capacity"]
        n = max(1, math.floor(cap * 0.5))
    run_dir = os.path.expanduser("~/hw/run")
    stopped = sorted(f"127.0.0.1:{f[6:10]}" for f in os.listdir(run_dir)
                     if f.startswith("serve_82") and f.endswith(".pid")) if os.path.isdir(run_dir) else []
    timeline = {"tag": ctx["tag"], "t0_utc": None, "stop_utc": None, "restart_utc": None,
                "stopped_upstreams": stopped, "n_users": n}

    def stopper(t0: float):
        time.sleep(max(0.0, t0 + args.stop_at - time.time()))
        timeline["stop_utc"] = iso(time.time())
        subprocess.run(args.stop_cmd, shell=True, check=False)
        print(f"stopped GPU-1 group at {timeline['stop_utc']}", flush=True)

    t0 = time.time()
    timeline["t0_utc"] = iso(t0)
    th = threading.Thread(target=stopper, args=(t0,), daemon=True)
    th.start()
    rows = run_level(args, ctx, "failover", n, args.duration)
    th.join()
    # wait until 90 s have passed before bringing the group back
    time.sleep(max(0.0, t0 + args.duration - time.time()))
    timeline["restart_utc"] = iso(time.time())
    subprocess.run(args.start_cmd, shell=True, check=False)
    with open(args.timeline, "w") as f:
        json.dump(timeline, f, indent=2)
    from metrics import failover_summary
    print(json.dumps(failover_summary(rows, timeline["t0_utc"])))
    print(f"wrote {args.timeline}")


def main():
    launch = os.path.join(HERE, "..", "serve", "launch.sh")
    ap = argparse.ArgumentParser()
    ap.add_argument("--config", choices=["c1", "c2", "c3", "failover"], required=True)
    ap.add_argument("--hidden", help="hidden_eval/ folder (the protocol's input)")
    ap.add_argument("--data", help="rehearsal only: prep_data.py folder, uses validation images")
    ap.add_argument("--url", default="http://127.0.0.1:8080")
    ap.add_argument("--out", default=os.path.expanduser("~/hw/results/serving/loadgen_raw.jsonl"))
    ap.add_argument("--levels", default=",".join(map(str, LEVELS)))
    ap.add_argument("--warmup", type=float, default=10.0)
    ap.add_argument("--measure", type=float, default=60.0)
    ap.add_argument("--slo-ms", type=float, default=500.0)
    ap.add_argument("--n", type=int, default=0, help="failover users (default from c3 capacity)")
    ap.add_argument("--duration", type=float, default=90.0)
    ap.add_argument("--stop-at", type=float, default=30.0)
    ap.add_argument("--stop-cmd", default=f"bash {launch} stop 1")
    ap.add_argument("--start-cmd", default=f"bash {launch} start-group 1")
    ap.add_argument("--timeline", default=os.path.expanduser("~/hw/results/serving/failover_timeline.json"))
    args = ap.parse_args()
    args.levels = [int(x) for x in args.levels.split(",")]

    nonce = nonce_from_env()
    if args.hidden:
        items = load_hidden(args.hidden)
    elif args.data:
        items = load_val(args.data)
    else:
        raise SystemExit("--hidden is required")
    order = order_from_nonce(nonce, list(items))
    pre = []
    for i in order:
        with open(items[i]["path"], "rb") as f:
            pre.append((i, payload(i, os.path.basename(items[i]["path"]), f.read())))
    ctx = {"tag": tag_from_nonce(nonce), "key": api_key(), "url": args.url.rstrip("/") + "/predict",
           "items": pre, "writer": Writer(args.out)}
    (failover_run if args.config == "failover" else capacity_run)(args, ctx)


if __name__ == "__main__":
    main()
