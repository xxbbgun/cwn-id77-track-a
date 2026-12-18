#!/usr/bin/env python3
"""M3 step 1 (phase `eval`): pick ONE conf_threshold on our validation split only.
Runs Baseline (untrained yolo11s.pt, COCO car/bus/truck) and the trained best.pt in-process,
sweeps conf 0.10-0.90 on the trained model, writes val_summary.json and fills conf_threshold
into train-config.json and model-card.json.

The official val_predictions.jsonl is NOT written here: it comes from run_eval.py, which sends
every image through NGINX (request_id / x_upstream from the response headers).

    NONCE=... python eval_val.py --data data/roadcount --results ~/hw/results/train
"""
from __future__ import annotations

import argparse
import json
import os
import sys

from ultralytics import YOLO

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from common import (CLASSES, COCO_TO_CLASS, RAW_CONF_FLOOR, answer_from_boxes,  # noqa: E402
                    nonce_from_env, score, tag_from_nonce, utc_now, write_json)

SWEEP = [round(0.10 + 0.05 * i, 2) for i in range(17)]  # 0.10 .. 0.90


def predict_raw(model, path, mapping, imgsz, device, agnostic):
    """All boxes with conf >= 0.10, class names mapped to car/bus/truck (others dropped)."""
    r = model.predict(path, imgsz=imgsz, conf=RAW_CONF_FLOOR, iou=0.7, device=device,
                      agnostic_nms=agnostic, verbose=False, max_det=300)[0]
    boxes = []
    for cls_id, conf, xyxy in zip(r.boxes.cls.tolist(), r.boxes.conf.tolist(), r.boxes.xyxy.tolist()):
        name = mapping.get(int(cls_id))
        if name is None:
            continue
        boxes.append({"cls": name, "conf": round(float(conf), 4), "xyxy": [round(v, 1) for v in xyxy]})
    return boxes


def run(model_name, weights, mapping, truths, img_dir, imgsz, device, agnostic, tag):
    model = YOLO(weights)
    rows = []
    for t in truths:
        t_send = utc_now()
        boxes = predict_raw(model, os.path.join(img_dir, t["file"]), mapping, imgsz, device, agnostic)
        rows.append({"tag": tag, "id": t["id"], "model": model_name, "t_send": t_send,
                     "t_recv": utc_now(), "raw": {"boxes": boxes, "imgsz": imgsz},
                     "truth": {c: t[c] for c in CLASSES}})
    return rows


def with_threshold(rows, conf):
    out = []
    for r in rows:
        r = dict(r, raw=dict(r["raw"], conf_threshold=conf))
        r["answer"] = answer_from_boxes(r["raw"]["boxes"], conf)
        out.append(r)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True, help="folder written by prep_data.py")
    ap.add_argument("--results", required=True)
    ap.add_argument("--weights", default=None, help="default <results>/weights/best.pt")
    ap.add_argument("--imgsz", type=int, default=640)
    ap.add_argument("--device", default="0")
    ap.add_argument("--agnostic", action="store_true", help="class-agnostic NMS for both models")
    args = ap.parse_args()

    tag = tag_from_nonce(nonce_from_env())
    weights = args.weights or os.path.join(args.results, "weights", "best.pt")
    with open(os.path.join(args.data, "truth_val.json")) as f:
        truths = json.load(f)
    img_dir = os.path.join(args.data, "images", "val")

    trained = run("trained", weights, dict(enumerate(CLASSES)), truths, img_dir,
                  args.imgsz, args.device, args.agnostic, tag)
    baseline = run("baseline", "yolo11s.pt", COCO_TO_CLASS, truths, img_dir,
                   args.imgsz, args.device, args.agnostic, tag)

    sweep = []
    for c in SWEEP:
        s = score(with_threshold(trained, c))
        sweep.append({"conf": c, "status_agreement": s["status_agreement"],
                      "mean_wape": round(sum(s[f"wape_{k}"] or 0 for k in CLASSES) / 3, 1)})
    best = max(sweep, key=lambda x: (x["status_agreement"], -x["mean_wape"]))
    conf = best["conf"]

    tr, bl = with_threshold(trained, conf), with_threshold(baseline, conf)

    s_tr, s_bl = score(tr), score(bl)
    summary = {"tag": tag, "evaluated_utc": utc_now(), "n_val": len(truths), "imgsz": args.imgsz,
               "conf_threshold": conf, "agnostic_nms": args.agnostic,
               "conf_selected_by": "max status_agreement of trained on validation (tie: lower mean WAPE)",
               "note": "in-process selection run; official val_predictions.jsonl comes from run_eval.py via NGINX",
               "baseline": s_bl, "trained": s_tr,
               "delta_status_agreement": round(s_tr["status_agreement"] - s_bl["status_agreement"], 1),
               "conf_sweep_trained": sweep}
    write_json(os.path.join(args.results, "val_summary.json"), summary)

    for name in ("train-config.json", "model-card.json"):
        p = os.path.join(args.results, name)
        if os.path.exists(p):
            with open(p) as f:
                d = json.load(f)
            d["conf_threshold"] = conf
            d["agnostic_nms"] = args.agnostic
            if name == "model-card.json":
                d["val"] = {"trained": s_tr, "baseline": s_bl}
            write_json(p, d)

    print(json.dumps({"conf_threshold": conf, "baseline": s_bl["status_agreement"],
                      "trained": s_tr["status_agreement"], "delta": summary["delta_status_agreement"]}))


if __name__ == "__main__":
    main()
