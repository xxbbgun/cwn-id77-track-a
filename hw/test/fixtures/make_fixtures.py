#!/usr/bin/env python3
"""Generate the test images listed in hw/docs/TEST-DATA.md.

    python hw/test/fixtures/make_fixtures.py hw/test/fixtures/out

In mock mode only the file name (counts) and the real pixel size (R4) matter.

Real photos: when the dataset (Francesco/vehicles-q0x2v, the same one used for training) has an
image whose labelled counts equal the counts in the file name (c5_b0_t0, c9_b0_t7, c8_b0_t8, ...),
one is picked at random with a fixed seed and its label boxes are stored inside the file (JPEG
comment / PNG text "rcboxes"). mock-ai draws those boxes, so the result dialog shows the real
vehicles boxed. photo.jpg is a random real photo without boxes (TC-MOCK-1).

Drawn scenes: counts the dataset does not have (c15_b0_t0, c31_b0_t0, c6_b4_t0, ...), or no
dataset at all (offline), draw the vehicles (blue car · orange bus · red truck) with the same grid
layout that mock-ai uses for its boxes (hw/app/mock-ai/server.js `layout`).

The G2 files are padded after the JPEG EOI marker to an exact byte size.
"""
import io
import json
import math
import random
import os
import re
import sys

from PIL import Image, ImageDraw

MAX_BYTES = 5 * 1024 * 1024  # 5,242,880
COLORS = {"car": (37, 99, 235), "bus": (234, 88, 12), "truck": (220, 38, 38)}
SIZE_PCT = {"car": (60, 50), "bus": (90, 60), "truck": (90, 75)}  # box width %, height % of a cell
MARGIN = 8


def counts_from_name(name: str) -> dict:
    m = re.match(r"^c(\d+)_b(\d+)_t(\d+)(?=$|\D)", os.path.basename(name), re.I)
    return {"car": int(m[1]), "bus": int(m[2]), "truck": int(m[3])} if m else {"car": 5, "bus": 0, "truck": 0}


def layout(counts: dict, w: int, h: int) -> list:
    """Same integer math as layout() in hw/app/mock-ai/server.js: one cell per vehicle."""
    classes = [c for c in ("car", "bus", "truck") for _ in range(counts[c])]
    n = len(classes)
    if n == 0:
        return []
    cols = math.ceil(math.sqrt(n * w / h))
    rows = math.ceil(n / cols)
    cw, ch = (w - 2 * MARGIN) // cols, (h - 2 * MARGIN) // rows
    out = []
    for i, cls in enumerate(classes):
        x0, y0 = MARGIN + (i % cols) * cw, MARGIN + (i // cols) * ch
        bw, bh = cw * SIZE_PCT[cls][0] // 100, ch * SIZE_PCT[cls][1] // 100
        x1, y1 = x0 + (cw - bw) // 2, y0 + (ch - bh) // 2
        out.append((cls, [x1, y1, x1 + bw, y1 + bh]))
    return out


def scene(name: str, w: int, h: int) -> Image.Image:
    img = Image.new("RGB", (w, h), (88, 92, 98))           # asphalt
    d = ImageDraw.Draw(img)
    for x in range(w // 4, w, w // 4):                      # lane markings
        for y in range(0, h, 40):
            d.rectangle([x - 2, y, x + 2, y + 20], fill=(230, 230, 230))
    for cls, (x1, y1, x2, y2) in layout(counts_from_name(name), w, h):
        p = 4 if min(x2 - x1, y2 - y1) > 20 else 1          # vehicle sits inside its box, like a detection
        x1, y1, x2, y2 = x1 + p, y1 + p, x2 - p, y2 - p
        d.rounded_rectangle([x1, y1, x2, y2], radius=max(2, (x2 - x1) // 8), fill=COLORS[cls])
        ix, iy = (x2 - x1) // 5, (y2 - y1) // 4               # windscreen
        if x2 - x1 > 6 and y2 - y1 > 6:
            d.rectangle([x1 + ix, y1 + iy // 2, x2 - ix, y1 + iy + iy // 2], fill=(200, 225, 255))
    return img


DATASET = "Francesco/vehicles-q0x2v"
# Raw dataset category -> class name: same map as RAW_TO_CLASS / CLASSES in hw/app/ai/common.py
RAW_TO_NAME = {5: "car", 1: "bus", 3: "bus", 4: "bus", 7: "bus",
               2: "truck", 6: "truck", 8: "truck", 9: "truck", 10: "truck", 11: "truck", 12: "truck"}
PICK_SEED = 2661187656                           # SEED of nonce x7du74bgz3m6: same picks every run
_photos = None


def dataset_photos():
    """[(key, image bytes, [(cls, x1, y1, x2, y2)])] from the local Hugging Face cache, or []."""
    global _photos
    if _photos is None:
        _photos = []
        try:
            import pandas as pd
            from huggingface_hub import HfApi, hf_hub_download
            files = sorted(f for f in HfApi().list_repo_files(DATASET, repo_type="dataset")
                           if f.endswith(".parquet") and f.startswith(("data/train-", "data/validation-")))
            for f in files:
                for _, r in pd.read_parquet(hf_hub_download(DATASET, f, repo_type="dataset")).iterrows():
                    boxes = [(RAW_TO_NAME[int(c)], *(float(v) for v in b))
                             for b, c in zip(r["objects"]["bbox"], r["objects"]["category"]) if int(c) in RAW_TO_NAME]
                    _photos.append((f"{f.split('/')[1].split('-')[0]}_{int(r['image_id']):05d}", r["image"]["bytes"],
                                    [(c, x, y, x + bw, y + bh) for c, x, y, bw, bh in boxes]))
        except Exception as e:  # offline or no dataset: drawn scenes only
            print(f"dataset not available ({e.__class__.__name__}): drawn scenes only")
    return _photos


def real_photo(name: str, w: int, h: int, boxed: bool = True):
    """(PIL image w x h, boxes scaled to it, dataset key) for a random dataset photo whose counts
    equal the name's counts; photo.jpg (boxed=False) takes any photo. None when there is none."""
    want = counts_from_name(name)
    base = re.sub(r"_(h\d+|size_max.*|png|fail2|poison)$", "", os.path.splitext(os.path.basename(name))[0])
    rng = random.Random(f"{PICK_SEED}:{base}")  # c5_b0_t0_h319 picks the same photo as c5_b0_t0
    pool = [p for p in dataset_photos() if not boxed or
            {c: sum(b[0] == c for b in p[2]) for c in ("car", "bus", "truck")} == want]
    if not pool:
        return None
    key, data, boxes = rng.choice(pool)
    img = Image.open(io.BytesIO(data)).convert("RGB")
    sx, sy = w / img.width, h / img.height
    img = img.resize((w, h), Image.LANCZOS) if (w, h) != img.size else img
    scaled = [[c, round(x1 * sx), round(y1 * sy), round(x2 * sx), round(y2 * sy)] for c, x1, y1, x2, y2 in boxes]
    return img, (scaled if boxed else None), key


PICKS = {}  # file name -> dataset key, printed at the end (TEST-DATA.md)


def render(name: str, w: int, h: int, fmt: str) -> bytes:
    buf = io.BytesIO()
    photo = real_photo(name, w, h, boxed=os.path.basename(name) != "photo.jpg")
    if photo is None:
        scene(name, w, h).save(buf, fmt, **({"quality": 85} if fmt == "JPEG" else {}))
        return buf.getvalue()
    img, boxes, PICKS[os.path.basename(name)] = photo
    tag = json.dumps(boxes, separators=(",", ":")) if boxes is not None else None
    if fmt == "JPEG":
        img.save(buf, "JPEG", quality=90, **({"comment": ("rcboxes:" + tag).encode()} if tag else {}))
    else:
        from PIL.PngImagePlugin import PngInfo
        info = PngInfo()
        if tag:
            info.add_text("rcboxes", tag)
        img.save(buf, "PNG", pnginfo=info)
    return buf.getvalue()


def jpeg(name: str, w: int, h: int) -> bytes:
    return render(name, w, h, "JPEG")


def png(name: str, w: int, h: int) -> bytes:
    return render(name, w, h, "PNG")


def padded_jpeg(name: str, size: int) -> bytes:
    data = jpeg(name, 640, 640)
    return data + b"\0" * (size - len(data))  # bytes after EOI are ignored by decoders


FILES = {
    # R1 · R2 · R3 boundary table (640 x 640)
    **{f"{n}.jpg": (640, 640) for n in [
        "c15_b0_t0", "c16_b0_t0", "c17_b0_t0", "c30_b0_t0", "c31_b0_t0", "c32_b0_t0",
        "c7_b3_t0", "c6_b4_t0", "c5_b5_t0", "c9_b0_t7", "c8_b0_t8", "c7_b0_t9",
        "c5_b0_t0", "c0_b0_t0", "photo"]},
    # R4: short side 319 / 320 / 321, and G7 priority
    "c5_b0_t0_h319.jpg": (640, 319), "c5_b0_t0_h320.jpg": (640, 320), "c5_b0_t0_h321.jpg": (640, 321),
    "c2_b0_t8_h319.jpg": (640, 319),
    # G5 mock triggers
    "c3_b0_t0_fail2.jpg": (640, 640), "c3_b0_t0_poison.jpg": (640, 640),
}


def main(out: str) -> None:
    os.makedirs(out, exist_ok=True)
    for name, (w, h) in FILES.items():
        with open(os.path.join(out, name), "wb") as f:
            f.write(jpeg(name, w, h))
    with open(os.path.join(out, "c4_b0_t0_png.png"), "wb") as f:
        f.write(png("c4_b0_t0_png.png", 640, 640))
    for name, size in [("c4_b0_t0_size_max-1.jpg", MAX_BYTES - 1), ("c4_b0_t0_size_max.jpg", MAX_BYTES),
                       ("c4_b0_t0_size_max+1.jpg", MAX_BYTES + 1)]:
        with open(os.path.join(out, name), "wb") as f:
            f.write(padded_jpeg(name, size))
    with open(os.path.join(out, "c4_b0_t0_wrongtype.gif"), "wb") as f:
        Image.new("RGB", (640, 640)).save(f, "GIF")
    print(f"wrote {len(os.listdir(out))} files to {out}")
    for name, key in sorted(PICKS.items()):
        print(f"  real photo {name} <- {DATASET} {key}")


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "out"))
