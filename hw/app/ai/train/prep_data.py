#!/usr/bin/env python3
"""M1 (phase `setup`): download Francesco/vehicles-q0x2v, convert 12 raw categories to
3 classes, write a YOLO dataset plus split.json, class-map.json and DATA-CARD.md.

Only the `train` (2,634) and `validation` (458) splits are downloaded. The `test` split is
never touched (problem section 2).

    python prep_data.py --out data/roadcount --results hw/results/train
    python prep_data.py --out /tmp/rc_small --results /tmp/rc_small_results --limit 120   # rehearsal
"""
from __future__ import annotations

import argparse
import io
import os
import sys
from collections import Counter

import pandas as pd
from huggingface_hub import HfApi, hf_hub_download
from PIL import Image

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from common import CLASSES, RAW_TO_CLASS, sha256_bytes, status_of, write_json  # noqa: E402

REPO = "Francesco/vehicles-q0x2v"
SPLITS = {"train": ("train", 2634), "val": ("validation", 458)}  # ours -> (HF split, expected count)


def parquet_for(split: str) -> str:
    files = [f for f in HfApi().list_repo_files(REPO, repo_type="dataset")
             if f.startswith(f"data/{split}-") and f.endswith(".parquet")]
    if len(files) != 1:
        raise SystemExit(f"expected 1 parquet for split {split}, got {files}")
    return hf_hub_download(REPO, files[0], repo_type="dataset")


def convert(split_ours: str, hf_split: str, out: str, limit: int | None):
    df = pd.read_parquet(parquet_for(hf_split))
    if limit:
        df = df.head(limit)
    img_dir = os.path.join(out, "images", split_ours)
    lbl_dir = os.path.join(out, "labels", split_ours)
    os.makedirs(img_dir, exist_ok=True)
    os.makedirs(lbl_dir, exist_ok=True)

    split_rows, truths = [], []
    boxes_per_class, images_with_class, dropped = Counter(), Counter(), Counter()
    for _, row in df.iterrows():
        data = row["image"]["bytes"]
        im = Image.open(io.BytesIO(data))
        w, h = im.size
        ext = {"JPEG": "jpg", "PNG": "png"}.get(im.format, "jpg")
        item_id = f"{split_ours}_{int(row['image_id']):05d}"
        with open(os.path.join(img_dir, f"{item_id}.{ext}"), "wb") as f:
            f.write(data)  # original bytes, so sha256 of the file == sha256 in split.json

        objs = row["objects"]
        counts = {c: 0 for c in CLASSES}
        lines = []
        for bbox, cat in zip(objs["bbox"], objs["category"]):
            cat = int(cat)
            if cat not in RAW_TO_CLASS:
                dropped[cat] += 1
                continue
            cls = RAW_TO_CLASS[cat]
            x, y, bw, bh = (float(v) for v in bbox)  # COCO xywh in pixels
            cx, cy = (x + bw / 2) / w, (y + bh / 2) / h
            lines.append(f"{cls} {cx:.6f} {cy:.6f} {bw / w:.6f} {bh / h:.6f}")
            counts[CLASSES[cls]] += 1
        with open(os.path.join(lbl_dir, f"{item_id}.txt"), "w") as f:
            f.write("\n".join(lines) + ("\n" if lines else ""))

        for c in CLASSES:
            boxes_per_class[c] += counts[c]
            images_with_class[c] += counts[c] > 0
        split_rows.append({"id": item_id, "sha256": sha256_bytes(data)})
        truths.append({"id": item_id, "file": f"{item_id}.{ext}", "width": w, "height": h, **counts})
    return split_rows, truths, boxes_per_class, images_with_class, dropped


def data_card(stats: dict, limit: int | None) -> str:
    lines = ["# DATA-CARD · RoadCount (ข้อ 1)", "",
             f"- Dataset: [`{REPO}`](https://huggingface.co/datasets/{REPO}) (Hugging Face)",
             "- ใช้ split `train` ทั้งหมดเป็นชุดเทรน และ split `validation` ทั้งหมดเป็น validation",
             "- **ไม่ได้ดาวน์โหลดหรือใช้ split `test`** ในการเทรน เลือก checkpoint หรือเลือก `conf_threshold`",
             "- แปลงเฉลยดิบ 12 ชนิดเป็น 3 คลาสตาม [class-map.json](class-map.json): "
             "`car` ← 5 · `bus` ← 1, 3, 4, 7 · `truck` ← 2, 6, 8, 9, 10, 11, 12 · category 0 (`vehicles`) ไม่อยู่ในตาราง จึงตัดทิ้ง",
             ""]
    if limit:
        lines += [f"> ⚠️ ชุดซ้อม: จำกัด {limit} ภาพต่อ split ไม่ใช่ข้อมูลที่ใช้ส่งจริง", ""]
    lines += ["## จำนวนภาพ", "", "| split | จำนวนภาพ | ที่โจทย์กำหนด |", "|---|---|---|"]
    for s, st in stats.items():
        lines.append(f"| {s} | {st['n']:,} | {SPLITS[s][1]:,} |")
    lines += ["", "## จำนวนกรอบแยกตามคลาส", "",
              "| split | คลาส | จำนวนกรอบ | จำนวนภาพที่มีคลาสนี้ |", "|---|---|---|---|"]
    for s, st in stats.items():
        for c in CLASSES:
            lines.append(f"| {s} | `{c}` | {st['boxes'][c]:,} | {st['images_with'][c]:,} |")
        lines.append(f"| {s} | รวม | {sum(st['boxes'].values()):,} | — |")
    lines += ["", "## รถต่อภาพและสถานะจากเฉลย (R1–R3 + G7)", "",
              "| split | เฉลี่ยคันต่อภาพ | มากสุด | `OK` | `WARN` | `ALERT` | กรอบ category 0 ที่ตัดทิ้ง |",
              "|---|---|---|---|---|---|---|"]
    for s, st in stats.items():
        lines.append(f"| {s} | {st['mean_T']:.1f} | {st['max_T']} | {st['status']['OK']:,} | "
                     f"{st['status']['WARN']:,} | {st['status']['ALERT']:,} | {sum(st['dropped'].values()):,} |")
    lines += ["", "ภาพทุกภาพเป็น 640 × 640 จึงไม่มีภาพที่เข้า R4", ""]
    return "\n".join(lines)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True, help="YOLO dataset folder (not committed)")
    ap.add_argument("--results", required=True, help="hw/results/train")
    ap.add_argument("--limit", type=int, default=None, help="rehearsal only: images per split")
    args = ap.parse_args()

    split_json, stats = {}, {}
    for ours, (hf_split, expected) in SPLITS.items():
        rows, truths, boxes, with_cls, dropped = convert(ours, hf_split, args.out, args.limit)
        if not args.limit and len(rows) != expected:
            raise SystemExit(f"{ours}: got {len(rows)} images, problem requires {expected}")
        split_json[ours] = rows
        write_json(os.path.join(args.out, f"truth_{ours}.json"), truths)
        totals = [t["car"] + t["bus"] + t["truck"] for t in truths]
        stats[ours] = {"n": len(rows), "boxes": boxes, "images_with": with_cls, "dropped": dropped,
                       "mean_T": sum(totals) / len(totals), "max_T": max(totals),
                       "status": Counter(status_of(t) for t in truths)}
        print(f"{ours}: {len(rows)} images, boxes {dict(boxes)}, dropped {dict(dropped)}")

    with open(os.path.join(args.out, "data.yaml"), "w") as f:
        f.write(f"path: {os.path.abspath(args.out)}\ntrain: images/train\nval: images/val\n"
                "names:\n  0: car\n  1: bus\n  2: truck\n")
    write_json(os.path.join(args.results, "split.json"), split_json)
    write_json(os.path.join(args.results, "class-map.json"), {
        "dataset": REPO,
        "classes": {"0": "car", "1": "bus", "2": "truck"},
        "raw_to_class": {str(k): CLASSES[v] for k, v in sorted(RAW_TO_CLASS.items())},
        "dropped_raw_categories": [0],
    })
    with open(os.path.join(args.results, "DATA-CARD.md"), "w", encoding="utf-8") as f:
        f.write(data_card(stats, args.limit))
    print("wrote", args.results)


if __name__ == "__main__":
    main()
