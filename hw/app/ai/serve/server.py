#!/usr/bin/env python3
"""Model server (track A): FastAPI + Ultralytics YOLO with micro-batching. Same API contract as
mock-ai (hw/docs/DESIGN.md section 5): POST /predict {item_id, attempt, filename, image_b64}.

Environment
  PORT            listen port (GPU 0: 8101-8104 · GPU 1: 8201-8204 · local demo: any)
  MODEL           trained | baseline           (baseline = untrained yolo11s.pt, COCO car/bus/truck)
  WEIGHTS         path to best.pt (trained)    default ~/hw/results/train/weights/best.pt
  TRAIN_CONFIG    train-config.json with conf_threshold / image_size / agnostic_nms
  CONF_THRESHOLD  overrides train-config       IMGSZ overrides train-config
  DEVICE          0 | mps | cpu                (set CUDA_VISIBLE_DEVICES per GPU group on the GPU box)
  MAX_BATCH       micro-batch size (1 = one image at a time, config c1)   BATCH_WAIT_MS default 5
  AI_API_KEY      expected "Authorization: Bearer <key>" (NGINX checks it first; empty = no check here)

    MODEL=trained DEVICE=0 PORT=8101 AI_API_KEY=... uvicorn server:app --host 127.0.0.1 --port 8101
"""
from __future__ import annotations

import asyncio
import base64
import io
import json
import os
import time

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse
from PIL import Image
from ultralytics import YOLO

CLASSES = ["car", "bus", "truck"]
COCO_TO_CLASS = {2: "car", 5: "bus", 7: "truck"}
RAW_CONF_FLOOR = 0.10

MODEL_KIND = os.environ.get("MODEL", "trained")
WEIGHTS = os.path.expanduser(os.environ.get("WEIGHTS", "~/hw/results/train/weights/best.pt"))
cfg_path = os.path.expanduser(os.environ.get("TRAIN_CONFIG", "~/hw/results/train/train-config.json"))
cfg = json.load(open(cfg_path)) if os.path.exists(cfg_path) else {}
CONF = float(os.environ.get("CONF_THRESHOLD") or cfg.get("conf_threshold") or 0.25)
IMGSZ = int(os.environ.get("IMGSZ") or cfg.get("image_size") or 640)
AGNOSTIC = bool(cfg.get("agnostic_nms", False))
DEVICE = os.environ.get("DEVICE", "0")
MAX_BATCH = max(1, int(os.environ.get("MAX_BATCH", "32")))
BATCH_WAIT = int(os.environ.get("BATCH_WAIT_MS", "5")) / 1000
API_KEY = os.environ.get("AI_API_KEY", "")
PORT = int(os.environ.get("PORT", "8101"))

if MODEL_KIND == "baseline":
    model, mapping = YOLO("yolo11s.pt"), COCO_TO_CLASS
else:
    model, mapping = YOLO(WEIGHTS), dict(enumerate(CLASSES))

app = FastAPI()
queue: asyncio.Queue = asyncio.Queue()


def infer(images: list[Image.Image]) -> list[list[dict]]:
    results = model.predict(images, imgsz=IMGSZ, conf=RAW_CONF_FLOOR, iou=0.7, device=DEVICE,
                            agnostic_nms=AGNOSTIC, max_det=300, verbose=False)
    out = []
    for r in results:
        boxes = []
        for cls_id, conf, xyxy in zip(r.boxes.cls.tolist(), r.boxes.conf.tolist(), r.boxes.xyxy.tolist()):
            name = mapping.get(int(cls_id))
            if name is not None:
                boxes.append({"cls": name, "conf": round(float(conf), 4), "xyxy": [round(v, 1) for v in xyxy]})
        out.append(boxes)
    return out


async def batcher():
    """Collect up to MAX_BATCH requests (waiting at most BATCH_WAIT) and run them as one GPU batch."""
    loop = asyncio.get_running_loop()
    while True:
        first = await queue.get()
        batch = [first]
        deadline = time.monotonic() + BATCH_WAIT
        while len(batch) < MAX_BATCH:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                break
            try:
                batch.append(await asyncio.wait_for(queue.get(), remaining))
            except asyncio.TimeoutError:
                break
        try:
            outs = await loop.run_in_executor(None, infer, [img for img, _ in batch])
            for (_, fut), boxes in zip(batch, outs):
                if not fut.done():
                    fut.set_result(boxes)
        except Exception as e:  # one bad batch must not stop the server
            for _, fut in batch:
                if not fut.done():
                    fut.set_exception(e)


@app.on_event("startup")
async def startup():
    infer([Image.new("RGB", (IMGSZ, IMGSZ))])  # warm-up so the first request is not slow
    asyncio.create_task(batcher())


@app.get("/")
async def index():
    return {"service": "RoadCount model server (API only — the web UI is on port 3430)",
            "endpoints": ["GET /health", "POST /predict"], "model": MODEL_KIND}


@app.get("/health")
async def health():
    return {"status": "ok", "model": MODEL_KIND, "port": PORT, "max_batch": MAX_BATCH, "conf_threshold": CONF}


@app.post("/predict")
async def predict(req: Request):
    if API_KEY and req.headers.get("authorization") != f"Bearer {API_KEY}":
        return JSONResponse({"error": "unauthorized"}, status_code=401)
    try:
        body = await req.json()
        img = Image.open(io.BytesIO(base64.b64decode(body["image_b64"]))).convert("RGB")
    except Exception:
        return JSONResponse({"error": "bad_image"}, status_code=400)
    fut = asyncio.get_running_loop().create_future()
    await queue.put((img, fut))
    try:
        boxes = await fut
    except Exception as e:
        return JSONResponse({"error": f"inference: {e}"}, status_code=500)
    answer = {c: 0 for c in CLASSES}
    for b in boxes:
        if b["conf"] >= CONF:
            answer[b["cls"]] += 1
    return {"model": MODEL_KIND, "raw": {"boxes": boxes, "conf_threshold": CONF, "imgsz": IMGSZ},
            "answer": answer, "width": img.width, "height": img.height}
