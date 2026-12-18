"""Unit tests for common.py against the numbers written in problems/01_roadcount.md.

    python -m pytest hw/app/ai/test_common.py   (or: python hw/app/ai/test_common.py)
"""
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from common import answer_from_boxes, order_from_nonce, score, seed_from_nonce, status_of  # noqa: E402


def c(car, bus, truck):
    return {"car": car, "bus": bus, "truck": truck}


def test_boundary_table_section5():
    cases = [  # (counts, expected) — R1 / R2 / R3 rows of the boundary table
        (c(15, 0, 0), "OK"), (c(16, 0, 0), "WARN"), (c(17, 0, 0), "WARN"),
        (c(30, 0, 0), "WARN"), (c(31, 0, 0), "ALERT"), (c(32, 0, 0), "ALERT"),
        (c(7, 3, 0), "OK"), (c(6, 4, 0), "OK"), (c(5, 5, 0), "WARN"),
        (c(9, 0, 7), "WARN"), (c(8, 0, 8), "ALERT"), (c(7, 0, 9), "ALERT"),
        (c(0, 0, 0), "OK"), (c(5, 0, 0), "OK"),
    ]
    for counts, want in cases:
        assert status_of(counts) == want, (counts, want)


def test_worked_example_section6():
    rows = [
        {"truth": c(12, 1, 2), "answer": c(13, 1, 2)},
        {"truth": c(20, 0, 1), "answer": c(18, 0, 1)},
        {"truth": c(3, 1, 8), "answer": c(3, 1, 7)},
        {"truth": c(5, 0, 0), "answer": c(5, 0, 0)},
    ]
    s = score(rows)
    assert s["status_agreement"] == 50.0
    assert s["wape_car"] == 7.5
    assert s["wape_bus"] == 0.0
    assert s["wape_truck"] == 9.1


def test_null_answer_counts_as_wrong_and_zero():
    s = score([{"truth": c(5, 0, 0), "answer": None}])
    assert s["status_agreement"] == 0.0 and s["wape_car"] == 100.0


def test_answer_threshold_inclusive():
    boxes = [{"cls": "car", "conf": 0.25}, {"cls": "car", "conf": 0.2499}, {"cls": "bus", "conf": 0.9}]
    assert answer_from_boxes(boxes, 0.25) == c(1, 1, 0)


def test_nonce_formulas_central_readme():
    nonce = "k7m2qx9d4tza"  # example value from the central README
    import hashlib
    assert seed_from_nonce(nonce) == int(hashlib.sha256(nonce.encode()).hexdigest()[:8], 16)
    assert sorted(order_from_nonce(nonce, ["a", "b", "c"])) == ["a", "b", "c"]


if __name__ == "__main__":
    for name, fn in list(globals().items()):
        if name.startswith("test_"):
            fn()
            print("ok", name)
