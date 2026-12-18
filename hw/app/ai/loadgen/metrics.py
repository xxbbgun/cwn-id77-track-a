"""Serving metrics exactly as the central README defines them for hw_checker (track A).

- counted requests of a level: level_start + warmup <= t_start < level_start + warmup + measure
- error rate = counted errors / counted * 100
- p95: nearest rank on counted successes, xs[ceil(q * len(xs)) - 1]
- throughput = counted successes / measure
- capacity = highest n of run 1 that passed (p95 <= SLO and error rate < 1 %), 0 if none
- failover errors by t_start - t0 in [0, 30), [30, 40), [40, 90)
"""
from __future__ import annotations

import math
from collections import defaultdict
from datetime import datetime

SLO_P95_MS = 500.0
SLO_ERROR_PCT = 1.0
WARMUP_S = 10.0
MEASURE_S = 60.0


def ts(s: str) -> float:
    return datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp()


def nearest_rank(xs: list[float], q: float) -> float | None:
    if not xs:
        return None
    xs = sorted(xs)
    return xs[math.ceil(q * len(xs)) - 1]


def level_stats(rows: list[dict], warmup: float = WARMUP_S, measure: float = MEASURE_S,
                slo_ms: float = SLO_P95_MS) -> dict:
    start = ts(rows[0]["level_start"])
    lo, hi = start + warmup, start + warmup + measure
    counted = [r for r in rows if lo <= ts(r["t_start"]) < hi]
    ok = [r for r in counted if not r["error"]]
    lat = [(ts(r["t_end"]) - ts(r["t_start"])) * 1000 for r in ok]
    p95 = nearest_rank(lat, 0.95)
    err_pct = (len(counted) - len(ok)) / len(counted) * 100 if counted else 100.0
    passed = bool(counted) and p95 is not None and p95 <= slo_ms and err_pct < SLO_ERROR_PCT
    return {"n": rows[0]["n"], "run": rows[0]["run"], "requests": len(counted),
            "errors": len(counted) - len(ok), "error_rate_pct": round(err_pct, 4),
            "p95_ms": round(p95, 3) if p95 is not None else None,
            "throughput_rps": round(len(ok) / measure, 4), "pass": passed}


def by_level(rows: list[dict], config: str) -> dict[tuple[int, int], list[dict]]:
    out: dict[tuple[int, int], list[dict]] = defaultdict(list)
    for r in rows:
        if r["config"] == config:
            out[(r["n"], r["run"])].append(r)
    return dict(sorted(out.items()))


def config_summary(rows: list[dict], config: str, **kw) -> dict:
    levels = [level_stats(rs, **kw) for rs in by_level(rows, config).values()]
    first = [lv for lv in levels if lv["run"] == 1]
    capacity = max([lv["n"] for lv in first if lv["pass"]], default=0)
    for lv in levels:
        lv.pop("errors")
    return {"capacity": capacity, "levels": levels}


def failover_summary(rows: list[dict], t0_utc: str) -> dict:
    fo = [r for r in rows if r["config"] == "failover"]
    if not fo:
        return {}
    run = min(r["run"] for r in fo)
    fo = [r for r in fo if r["run"] == run]
    t0 = ts(t0_utc)
    buckets = {"errors_0_30": (0, 30), "errors_30_40": (30, 40), "errors_40_90": (40, 90)}
    out = {"n_users": fo[0]["n"]}
    for k, (a, b) in buckets.items():
        out[k] = sum(1 for r in fo if r["error"] and a <= ts(r["t_start"]) - t0 < b)
    out["pass"] = out["errors_40_90"] == 0
    return out
