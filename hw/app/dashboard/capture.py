#!/usr/bin/env python3
"""Timelapse frames (spec ขั้นที่ 4 ข้อ 2–3 · K15): every 20 s while phase is `train` or `eval`.

- screenshots http://127.0.0.1:8765 (server.py) at 1280 × 720 as JPEG quality 70 (≤ 150 KB:
  quality steps down only if a frame is over the cap)
- names train_0001.jpg … / eval_0001.jpg …, numbering continues from frames already sent
- copies each frame to the box at ~/evidence/evidence/live/timelapse/frames/ right away, so it
  arrives well inside 60 s of the time printed on it; recorder hashes it into heartbeat.jsonl
- local copies stay in ~/.hw77a/frames (outside the repo)

    python capture.py                 # leave running from before `phase train` until eval ends
    DRY_RUN=1 FRAMES_DIR=/tmp/x python capture.py   # rehearsal: keep frames locally, do not send
    python capture.py make-mp4        # on the box: ffmpeg → timelapse/train.mp4, eval.mp4
"""
from __future__ import annotations

import io
import json
import os
import sys
import time
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "ai", "modal_box"))
URL = f"http://127.0.0.1:{os.environ.get('DASH_PORT', '8765')}"
LOCAL_DIR = os.path.expanduser(os.environ.get("FRAMES_DIR", "~/.hw77a/frames"))
REMOTE_DIR = "/root/evidence/evidence/live/timelapse/frames"
EVERY = 20
CAP = 150 * 1024
DRY = os.environ.get("DRY_RUN") == "1"
PHASES = ("train", "eval")


def phase() -> str:
    with urllib.request.urlopen(f"{URL}/api/state", timeout=5) as r:
        return (json.load(r).get("state") or {}).get("phase", "")


def jpeg(png: bytes) -> bytes:
    from PIL import Image  # noqa: PLC0415
    im = Image.open(io.BytesIO(png)).convert("RGB")
    if im.width != 1280:
        im = im.resize((1280, round(im.height * 1280 / im.width)))
    for q in (70, 62, 55, 48):
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=q, optimize=True)
        if buf.tell() <= CAP:
            return buf.getvalue()
    return buf.getvalue()


def next_index(ph: str) -> int:
    nums = [int(f[len(ph) + 1:-4]) for f in os.listdir(LOCAL_DIR) if f.startswith(ph + "_") and f.endswith(".jpg")]
    return max(nums, default=0) + 1


def loop():
    from playwright.sync_api import sync_playwright  # noqa: PLC0415
    os.makedirs(LOCAL_DIR, exist_ok=True)
    sb = None
    if not DRY:
        import box  # noqa: PLC0415
        sb = box.sandbox()
    with sync_playwright() as pw:
        page = pw.chromium.launch().new_page(viewport={"width": 1280, "height": 720})
        page.goto(URL, wait_until="load")
        nxt = time.time()
        while True:
            nxt += EVERY
            try:
                ph = phase()
                if ph in PHASES:
                    page.wait_for_timeout(300)
                    data = jpeg(page.screenshot(type="png"))
                    name = f"{ph}_{next_index(ph):04d}.jpg"
                    with open(os.path.join(LOCAL_DIR, name), "wb") as f:
                        f.write(data)
                    t0 = time.time()
                    if sb is not None:
                        box.put_bytes(sb, data, f"{REMOTE_DIR}/{name}")
                    print(f"{time.strftime('%H:%M:%S', time.gmtime())}Z {name} {len(data)//1024} KB "
                          f"{'kept locally' if DRY else f'sent in {time.time()-t0:.1f}s'}", flush=True)
                else:
                    print(f"{time.strftime('%H:%M:%S', time.gmtime())}Z phase={ph or '-'}: no frame", flush=True)
            except Exception as e:  # noqa: BLE001
                print(f"frame failed: {e}", flush=True)
                if not DRY:
                    try:
                        sb = box.sandbox()
                    except SystemExit as se:
                        print(se, flush=True)
            time.sleep(max(0, nxt - time.time()))


def make_mp4():
    import box  # noqa: PLC0415
    cmd = ("cd /root/evidence/evidence/live/timelapse && "
           "for p in train eval; do ls frames/${p}_*.jpg >/dev/null 2>&1 || continue; "
           "ffmpeg -y -loglevel error -framerate 1 -i frames/${p}_%04d.jpg -vf scale=1280:-2 -c:v libx264 "
           "-crf 28 -preset slow -pix_fmt yuv420p $p.mp4 && ls -l $p.mp4; done")
    box.run(box.sandbox(), cmd)


if __name__ == "__main__":
    make_mp4() if sys.argv[1:] == ["make-mp4"] else loop()
