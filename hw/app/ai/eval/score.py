#!/usr/bin/env python3
"""Recompute status_agreement and WAPE from a predictions file that carries `truth`
(val_predictions.jsonl), per model. Also checks that every `answer` equals the count
recomputed from `raw` (what K9 / M3b checks).

    python score.py hw/results/train/val_predictions.jsonl
"""
from __future__ import annotations

import json
import os
import sys
from collections import defaultdict

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from common import answer_from_boxes, read_jsonl, score  # noqa: E402


def main(path: str) -> int:
    rows = read_jsonl(path)
    by_model = defaultdict(list)
    bad = 0
    for r in rows:
        if r.get("answer") is not None:
            again = answer_from_boxes(r["raw"]["boxes"], r["raw"]["conf_threshold"])
            if again != r["answer"]:
                bad += 1
        by_model[r["model"]].append(r)
    out = {m: score(rs) for m, rs in by_model.items()}
    out["answer_mismatch_with_raw"] = bad
    print(json.dumps(out, ensure_ascii=False, indent=2))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
