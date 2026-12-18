"""Unit tests for metrics.py against the central README definitions.   python test_metrics.py"""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from metrics import config_summary, failover_summary, level_stats, nearest_rank  # noqa: E402

T0 = 1_800_000_000.0


def iso(t):
    from datetime import datetime, timezone
    return datetime.fromtimestamp(t, timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def row(n, start_off, lat_ms, error=None, run=1, config="c1"):
    s = T0 + start_off
    return {"config": config, "n": n, "run": run, "level_start": iso(T0), "t_start": iso(s),
            "t_end": None if error else iso(s + lat_ms / 1000), "error": error}


def test_nearest_rank():
    xs = list(range(1, 21))  # 20 values: p95 = 19th, p5 = 1st (README example)
    assert nearest_rank(xs, 0.95) == 19
    assert nearest_rank(xs, 0.05) == 1


def test_window_edges():
    rows = [row(1, 9.999, 100), row(1, 10.0, 100), row(1, 69.999, 100), row(1, 70.0, 100)]
    st = level_stats(rows)
    assert st["requests"] == 2, st          # +10 counted, +70 not
    assert abs(st["throughput_rps"] - 2 / 60) < 1e-4


def test_slo_and_capacity():
    ok = [row(1, 10 + i * 0.5, 100) for i in range(100)]
    slow = [row(2, 10 + i * 0.5, 600, config="c1") for i in range(100)]
    errs = [row(4, 10 + i * 0.5, 100) for i in range(99)] + [row(4, 59, 0, error="HTTP 502")]
    s = config_summary(ok + slow + errs, "c1")
    lv = {x["n"]: x for x in s["levels"]}
    assert lv[1]["pass"] and not lv[2]["pass"] and not lv[4]["pass"]   # 1 % error is not < 1 %
    assert lv[4]["error_rate_pct"] == 1.0
    assert s["capacity"] == 1


def test_capacity_uses_run1():
    rows = [row(2, 15, 900, run=1), row(2, 15, 100, run=2), row(1, 15, 100, run=1)]
    assert config_summary(rows, "c1")["capacity"] == 1


def test_failover_buckets():
    rows = [dict(row(4, o, 0, error="x"), config="failover") for o in (0, 29.999, 30, 39.999, 40, 89)]
    f = failover_summary(rows, iso(T0))
    assert (f["errors_0_30"], f["errors_30_40"], f["errors_40_90"]) == (2, 2, 2)
    assert f["pass"] is False


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
