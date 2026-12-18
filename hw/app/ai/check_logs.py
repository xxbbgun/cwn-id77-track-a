#!/usr/bin/env python3
"""Self-check before teardown, modelled on hw_checker K7 / K8 / K9 / K10 / K11:
- every request_id in predictions / baseline_predictions / val_predictions / loadgen_raw is in
  nginx_access.log exactly once, x_upstream equals $upstream_addr, |t_end - $msec| <= 2.0 s
- every $upstream_addr is 127.0.0.1 on 8101-8104 / 8201-8204; each GPU group >= 20 % in eval and c3
- answer recomputed from raw matches; conf values are not constant
- summary.json equals a fresh recomputation; failover: GPU-1 connect error in nginx_error.log
  within 10 s (+1) of stop_utc

    python check_logs.py --results ~/hw/results
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from collections import Counter
from datetime import datetime, timezone

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
sys.path.insert(0, os.path.join(HERE, "loadgen"))
from common import answer_from_boxes  # noqa: E402
from metrics import config_summary, failover_summary, ts  # noqa: E402

PORT_OK = re.compile(r"^127\.0\.0\.1:(810[1-4]|820[1-4])$")
problems: list[str] = []


def bad(msg: str):
    problems.append(msg)
    print("FAIL", msg)


def read_jsonl(path):
    if not os.path.exists(path):
        return None
    with open(path) as f:
        return [json.loads(l) for l in f if l.strip()]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--results", default=os.path.expanduser("~/hw/results"))
    ap.add_argument("--warmup", type=float, default=10.0, help="rehearsal only")
    ap.add_argument("--measure", type=float, default=60.0, help="rehearsal only")
    args = ap.parse_args()
    R = args.results

    log = {}
    dup = Counter()
    with open(f"{R}/serving/nginx_access.log") as f:
        for line in f:
            p = line.rstrip("\n").split("|")
            if len(p) != 9:
                bad(f"access log line with {len(p)} fields: {line[:80]}")
                continue
            dup[p[0]] += 1
            log[p[0]] = {"msec": float(p[1]), "addr": p[2], "status": p[5], "tag": p[8]}
            for a in p[2].split(", "):
                if a != "-" and not PORT_OK.match(a.split(" : ")[0]):
                    bad(f"upstream outside the allowed ports: {a}")
    for rid, c in dup.items():
        if c > 1:
            bad(f"request_id {rid} appears {c} times in nginx_access.log")
    tags = {v["tag"] for v in log.values()}
    print(f"access log: {len(log)} requests, tags {sorted(tags)}")

    files = {"train/val_predictions.jsonl": "t_recv", "quality/predictions.jsonl": "t_recv",
             "quality/baseline_predictions.jsonl": "t_recv", "serving/loadgen_raw.jsonl": "t_end"}
    for name, end_key in files.items():
        rows = read_jsonl(f"{R}/{name}")
        if rows is None:
            print(f"skip {name} (missing)")
            continue
        missing = drift = addr = 0
        groups = Counter()
        for r in rows:
            rid = r.get("request_id")
            if rid is None:
                continue  # no response headers (connect error / timeout)
            e = log.get(rid)
            if e is None:
                missing += 1
                continue
            if (r.get("x_upstream") or "-") != e["addr"]:
                addr += 1
            if r.get(end_key) and abs(ts(r[end_key]) - e["msec"]) > 2.0:
                drift += 1
            if name != "serving/loadgen_raw.jsonl" or r.get("config") == "c3":
                last = e["addr"].split(", ")[-1]
                groups["gpu0" if ":81" in last else "gpu1"] += 1
        if missing:
            bad(f"{name}: {missing} request_id not in nginx_access.log")
        if addr:
            bad(f"{name}: {addr} x_upstream differ from $upstream_addr")
        if drift:
            bad(f"{name}: {drift} rows end more than 2.0 s from $msec")
        tot = sum(groups.values())
        if tot and min(groups["gpu0"], groups["gpu1"]) / tot < 0.20:
            bad(f"{name}: one GPU group got < 20 % ({dict(groups)})")
        if name != "serving/loadgen_raw.jsonl":
            mism = sum(1 for r in rows if r.get("answer") is not None
                       and answer_from_boxes(r["raw"]["boxes"], r["raw"]["conf_threshold"]) != r["answer"])
            confs = {b["conf"] for r in rows if r.get("raw") for b in r["raw"]["boxes"]}
            if mism:
                bad(f"{name}: {mism} answers differ from raw")
            if len(confs) < 2:
                bad(f"{name}: conf values are constant")
            for m, c in Counter(r["model"] for r in rows).items():
                print(f"  {name} model={m}: {c} rows, errors {sum(1 for r in rows if r['model'] == m and r['error'])}")
        print(f"ok-check {name}: {len(rows)} rows, groups {dict(groups)}")

    raw = read_jsonl(f"{R}/serving/loadgen_raw.jsonl")
    sp = f"{R}/serving/summary.json"
    if raw and os.path.exists(sp):
        with open(sp) as f:
            reported = json.load(f)
        kw = {"warmup": args.warmup, "measure": args.measure, "slo_ms": 500.0}
        for c in ("c1", "c2", "c3"):
            fresh = config_summary(raw, c, **kw)
            if fresh != reported.get(c):
                bad(f"summary.json {c} differs from recomputation")
        tl = f"{R}/serving/failover_timeline.json"
        if os.path.exists(tl):
            with open(tl) as f:
                t = json.load(f)
            if failover_summary(raw, t["t0_utc"]) != reported.get("failover"):
                bad("summary.json failover differs from recomputation")
            stop = ts(t["stop_utc"])
            hit = False
            with open(f"{R}/serving/nginx_error.log") as f:
                for line in f:
                    m = re.match(r"(\d{4}/\d\d/\d\d \d\d:\d\d:\d\d)", line)
                    if m and ":82" in line:
                        when = datetime.strptime(m.group(1), "%Y/%m/%d %H:%M:%S").replace(tzinfo=timezone.utc).timestamp()
                        hit |= -1 <= when - stop <= 11
            if not hit:
                bad("no GPU-1 upstream error in nginx_error.log within 10 s of stop_utc")
            print(f"failover: stop {t['stop_utc']}, error-log evidence {'found' if hit else 'MISSING'}")

    print("ALL OK" if not problems else f"{len(problems)} problem(s)")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
