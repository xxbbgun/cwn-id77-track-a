#!/usr/bin/env python3
"""C3 / C4: build results/serving/summary.json from loadgen_raw.jsonl and failover_timeline.json
only (the same data hw_checker recomputes from).

    python summarize.py --dir ~/hw/results/serving
"""
from __future__ import annotations

import argparse
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from metrics import (MEASURE_S, SLO_ERROR_PCT, SLO_P95_MS, WARMUP_S,  # noqa: E402
                     config_summary, failover_summary)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", default=os.path.expanduser("~/hw/results/serving"))
    ap.add_argument("--warmup", type=float, default=WARMUP_S, help="rehearsal only")
    ap.add_argument("--measure", type=float, default=MEASURE_S, help="rehearsal only")
    args = ap.parse_args()

    with open(os.path.join(args.dir, "loadgen_raw.jsonl")) as f:
        rows = [json.loads(l) for l in f if l.strip()]
    kw = {"warmup": args.warmup, "measure": args.measure, "slo_ms": SLO_P95_MS}
    summary = {"slo": {"p95_ms": SLO_P95_MS, "error_rate_pct_lt": SLO_ERROR_PCT}}
    for c in ("c1", "c2", "c3"):
        summary[c] = config_summary(rows, c, **kw)
    tl_path = os.path.join(args.dir, "failover_timeline.json")
    if os.path.exists(tl_path):
        with open(tl_path) as f:
            summary["failover"] = failover_summary(rows, json.load(f)["t0_utc"])

    with open(os.path.join(args.dir, "summary.json"), "w") as f:
        json.dump(summary, f, indent=2)
    for c in ("c1", "c2", "c3"):
        print(f"{c}: capacity {summary[c]['capacity']}")
        for lv in summary[c]["levels"]:
            print(f"   n={lv['n']:>3} run={lv['run']} req={lv['requests']:>6} p95={lv['p95_ms']} ms "
                  f"err={lv['error_rate_pct']}% thr={lv['throughput_rps']} rps {'PASS' if lv['pass'] else 'fail'}")
    if "failover" in summary:
        print("failover:", summary["failover"])
    caps = [summary[c]["capacity"] for c in ("c1", "c2", "c3")]
    if caps[0] and caps[1]:
        print(f"c2/c1 = {caps[1] / caps[0]:.2f}" + (f" · c3/c2 = {caps[2] / caps[1]:.2f}" if caps[2] else ""))
    print(f"wrote {os.path.join(args.dir, 'summary.json')}")


if __name__ == "__main__":
    main()
