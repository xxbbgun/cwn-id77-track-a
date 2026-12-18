"""Shared helpers for RoadCount (problem 1, track A): nonce-derived values,
status rules R1-R3 + G7, answer counting and the quality metrics of section 6.

Every number here comes from problems/01_roadcount.md and the central README.
"""
from __future__ import annotations

import hashlib
import json
import os
from datetime import datetime, timezone

CLASSES = ["car", "bus", "truck"]

# Raw dataset category -> training class id (problem section 2). Category 0 ("vehicles") is unused.
RAW_TO_CLASS = {5: 0, 1: 1, 3: 1, 4: 1, 7: 1, 2: 2, 6: 2, 8: 2, 9: 2, 10: 2, 11: 2, 12: 2}

# Baseline = untrained yolo11s.pt: COCO class id -> our class name (problem section 3).
COCO_TO_CLASS = {2: "car", 5: "bus", 7: "truck"}

RAW_CONF_FLOOR = 0.10  # raw.boxes keeps every box with conf >= 0.10 (central README schema)


# ---------- nonce ----------

def nonce_from_env() -> str:
    nonce = os.environ.get("NONCE", "").strip()
    if not nonce:
        raise SystemExit("Set NONCE to the 12-character track-A nonce (export NONCE=...)")
    return nonce


def seed_from_nonce(nonce: str) -> int:
    return int(hashlib.sha256(nonce.encode()).hexdigest()[:8], 16)


def order_from_nonce(nonce: str, ids: list[str]) -> list[str]:
    return sorted(ids, key=lambda i: hashlib.sha256(f"{nonce}:{i}".encode()).hexdigest())


def tag_from_nonce(nonce: str, examinee: int = 77) -> str:
    return f"hw-{examinee}a-{nonce[:6]}"


# ---------- time / files ----------

def utc_now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def write_json(path: str, obj) -> None:
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
        f.write("\n")


def read_jsonl(path: str) -> list[dict]:
    with open(path, encoding="utf-8") as f:
        return [json.loads(line) for line in f if line.strip()]


# ---------- answer & status ----------

def answer_from_boxes(boxes: list[dict], conf_threshold: float) -> dict:
    """answer = count of boxes per class with conf >= conf_threshold (problem section 4)."""
    out = {c: 0 for c in CLASSES}
    for b in boxes:
        if b["conf"] >= conf_threshold and b["cls"] in out:
            out[b["cls"]] += 1
    return out


def status_of(counts: dict | None) -> str | None:
    """R1-R3 with G7 priority. R4 (image size) is not used by the quality metric."""
    if counts is None:
        return None
    car, bus, truck = int(counts["car"]), int(counts["bus"]), int(counts["truck"])
    t, h = car + bus + truck, bus + truck
    rank = 0  # 0 OK, 1 WARN, 2 ALERT
    if t >= 31:
        rank = 2
    elif t >= 16:
        rank = 1
    if t >= 1 and h * 100 > 40 * t:  # integer comparison, 40% exactly does not escalate
        rank = max(rank, 1)
    if truck >= 8:
        rank = 2
    return ["OK", "WARN", "ALERT"][rank]


def round1(x: float) -> float:
    """Half-up to 1 decimal place."""
    from decimal import ROUND_HALF_UP, Decimal
    return float(Decimal(str(x)).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))


def score(rows: list[dict], truth_key: str = "truth") -> dict:
    """status_agreement and per-class WAPE (problem section 6).
    A null answer counts as a status mismatch and as 0 of every class in WAPE."""
    n = len(rows)
    match = 0
    abs_err = {c: 0 for c in CLASSES}
    tot = {c: 0 for c in CLASSES}
    transitions: dict[str, int] = {}
    for r in rows:
        truth = r[truth_key]
        ans = r.get("answer")
        st_t, st_a = status_of(truth), status_of(ans)
        if ans is not None and st_t == st_a:
            match += 1
        key = f"{st_t}->{st_a}"
        transitions[key] = transitions.get(key, 0) + 1
        for c in CLASSES:
            a = int(ans[c]) if ans is not None else 0
            abs_err[c] += abs(a - int(truth[c]))
            tot[c] += int(truth[c])
    out = {"n": n, "status_matches": match,
           "status_agreement": round1(match / n * 100) if n else None}
    for c in CLASSES:
        out[f"wape_{c}"] = round1(abs_err[c] / tot[c] * 100) if tot[c] else None
    out["status_transitions"] = dict(sorted(transitions.items()))
    return out
