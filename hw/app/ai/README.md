# สคริปต์ฝั่ง GPU · RoadCount (แทร็ก A ข้อ 1)

| ไฟล์ | ขั้น | ช่วง (`phase`) | ผลลัพธ์ |
|---|---|---|---|
| [common.py](common.py) | — | — | SEED / ORDER / tag จาก nonce · กติกา R1–R3 + G7 · `status_agreement` และ WAPE |
| [client.py](client.py) | — | — | POST `/predict` ผ่าน NGINX ด้วย `Authorization: Bearer` · อ่าน `X-Request-Id` และ `X-Upstream` จาก header |
| [train/prep_data.py](train/prep_data.py) | M1 | `setup` | YOLO dataset · `split.json` · `class-map.json` · `DATA-CARD.md` |
| [train/train.py](train/train.py) | M2 | `train` | `train-log.csv` · `val-log.csv` · `curves.png` · `train-config.json` · `model-card.json` · `weights/best.pt` |
| [eval/eval_val.py](eval/eval_val.py) | M3 (เลือก conf) | `eval` | `val_summary.json` · เติม `conf_threshold` ลงใน train-config และ model-card |
| [serve/server.py](serve/server.py) | C | — | FastAPI + micro-batching (`MAX_BATCH` · `BATCH_WAIT_MS`) |
| [serve/nginx_conf.py](serve/nginx_conf.py) | C | — | `serving/nginx_c1.conf` · `nginx_c2.conf` · `nginx.conf` (ไม่มี key จริง) · `~/hw/secrets/` |
| [serve/launch.sh](serve/launch.sh) | C | — | เปิด/ปิด upstream ตามแบบ c1/c2/c3 · `stop 1` สำหรับ failover · `nginx <cfg>` |
| [eval/run_eval.py](eval/run_eval.py) | M3 · C2 | `eval` | `train/val_predictions.jsonl` · `quality/predictions.jsonl` · `quality/baseline_predictions.jsonl` |
| [eval/score.py](eval/score.py) | M4 | — | คำนวณตัวชี้วัดซ้ำจาก `val_predictions.jsonl` (ตัวเลขที่ใส่ใน `COMPARE.md`) |
| [loadgen/loadgen.py](loadgen/loadgen.py) | C3 · C4 | `load` · `failover` | `serving/loadgen_raw.jsonl` · `serving/failover_timeline.json` |
| [loadgen/summarize.py](loadgen/summarize.py) | C3 · C4 | — | `serving/summary.json` (คำนวณจากข้อมูลดิบเท่านั้น) |
| [check_logs.py](check_logs.py) | ก่อน `teardown` | — | ตรวจตัวเองแบบเดียวกับ K7 · K8 · K9 · K10 · K11 |
| [test_common.py](test_common.py) · [loadgen/test_metrics.py](loadgen/test_metrics.py) | — | — | unit test เทียบตารางค่าขอบ ตัวอย่างคำนวณมือ และนิยาม p95 / ช่วงนับ / failover ในโจทย์ |

## ลำดับบนเครื่องที่เช่า

> **ใช้ Modal แทน Vast.ai** (ผู้สอนยืนยันว่าผู้ให้บริการใดก็ได้ ขอให้เป็น multi-GPU): ดูขั้นตอนและสิ่งที่ต่างจาก spec ใน [modal_box/README.md](modal_box/README.md) · คำสั่งด้านล่างใช้เหมือนเดิม แค่สั่งผ่าน `box.py`

- `~/hw/results` คือโฟลเดอร์ที่ recorder เฝ้าดู (`--watch`) ไฟล์ผลทุกไฟล์จึงต้องเขียนลงที่นี่**ขณะรัน**
- `best.pt` ต้องอยู่ที่ `~/hw/results/train/weights/` (K5)
- key อยู่ใน `~/hw/secrets/` ซึ่งอยู่นอก results จึงไม่ถูก hash และไม่ถูก commit

### setup

```bash
export NONCE=<nonce แทร็ก A 12 ตัว>
read -rs AI_API_KEY && export AI_API_KEY        # พิมพ์ key เอง ไม่ให้ค้างใน history และห้ามเขียนลงไฟล์ใน repo
echo setup > ~/hw/PHASE
apt-get update && apt-get install -y nginx libgl1 libglib2.0-0
pip install ultralytics pandas pyarrow huggingface_hub matplotlib fastapi uvicorn requests
git clone <repo> ~/repo && mkdir -p ~/hw/results/train ~/hw/run && cd ~/repo/hw/app/ai
python -c "from ultralytics import YOLO; YOLO('yolo11s.pt')" && mv yolo11s.pt ~/hw/run/   # Baseline ใช้ไฟล์นี้
python -c "import torch;print(torch.cuda.is_available(), torch.cuda.device_count())"        # ต้องได้ True 2
python train/prep_data.py --out ~/data/roadcount --results ~/hw/results/train
python serve/nginx_conf.py --write-key       # สร้าง conf 3 ไฟล์ และ ~/hw/secrets/hw_key.conf (chmod 600)
```

### train (ไม่เกิน 60 นาที)

```bash
echo train > ~/hw/PHASE
python train/train.py --data ~/data/roadcount/data.yaml --results ~/hw/results/train --minutes 50 --device 0
echo eval > ~/hw/PHASE                       # เปลี่ยนทันทีที่เทรนจบ ช่วง train จะได้ไม่เกิน 60 นาที
```

### eval (M3 + C2 ยิงผ่าน NGINX ทั้งหมด ใช้ GPU ทั้ง 2 ใบ)

```bash
python eval/eval_val.py --data ~/data/roadcount --results ~/hw/results/train --device 0   # เลือก conf จาก validation
bash serve/launch.sh nginx c3                # NGINX :8080 → 8101–8104 + 8201–8204
bash serve/launch.sh c3 trained
python eval/run_eval.py --split val    --data ~/data/roadcount --model trained --out ~/hw/results/train/val_predictions.jsonl
python eval/run_eval.py --split hidden --hidden ~/hidden_eval   --model trained --out ~/hw/results/quality/predictions.jsonl
bash serve/launch.sh c3 baseline             # conf_threshold และ imgsz ชุดเดียวกัน (อ่านจาก train-config.json)
python eval/run_eval.py --split val    --data ~/data/roadcount --model baseline --out ~/hw/results/train/val_predictions.jsonl
python eval/run_eval.py --split hidden --hidden ~/hidden_eval   --model baseline --out ~/hw/results/quality/baseline_predictions.jsonl
python eval/score.py ~/hw/results/train/val_predictions.jsonl     # ตัวเลขสำหรับ COMPARE.md
cp ~/hidden_eval/manifest.csv ~/hw/results/quality/               # commit เฉพาะ manifest ไม่ commit ภาพ
```

ถ้า `run_eval.py` หยุดกลางทาง ให้รันคำสั่งเดิมซ้ำได้เลย สคริปต์จะข้ามรายการที่มีอยู่แล้วในไฟล์ จึงไม่ส่งรายการเดิมซ้ำ

### serve (C1)

```bash
echo serve > ~/hw/PHASE
bash serve/launch.sh c3 trained
python eval/run_eval.py --split hidden --hidden ~/hidden_eval --print-order 10   # 10 ภาพแรกของ ORDER
```

บนเครื่องเรา:
1. `ssh -N -L 18080:127.0.0.1:8080 root@<host> -p <port>`
2. แก้ `hw/app/.env` เป็น `AI_MODE=gpu`, `AI_BASE_URL=http://host.docker.internal:18080`, `AI_API_KEY=<key>`, `VAST_INSTANCE_ID=<id>`
3. รัน `docker compose up -d --build web`
4. ส่ง 10 ภาพผ่านเว็บพร้อมอัด `gpu-e2e.gif` แล้วจด `request_id`, `x_upstream` และสถานะลงใน `results/deploy/E2E.md`

### load (C3) และ failover (C4)

```bash
echo load > ~/hw/PHASE
bash serve/launch.sh c1 trained && bash serve/launch.sh nginx c1 && python loadgen/loadgen.py --config c1 --hidden ~/hidden_eval
bash serve/launch.sh c2 trained && bash serve/launch.sh nginx c2 && python loadgen/loadgen.py --config c2 --hidden ~/hidden_eval
bash serve/launch.sh c3 trained && bash serve/launch.sh nginx c3 && python loadgen/loadgen.py --config c3 --hidden ~/hidden_eval
echo failover > ~/hw/PHASE                   # อัด gpu-failover.gif หน้า /telemetry ช่วงวินาทีที่ 25–45
python loadgen/loadgen.py --config failover --hidden ~/hidden_eval   # N_f จากความจุ c3 · หยุดกลุ่ม GPU 1 ที่วินาทีที่ 30
python loadgen/summarize.py                  # → summary.json + อัตราส่วน c2/c1 c3/c2 สำหรับ SERVING.md
python check_logs.py                         # ต้องได้ ALL OK ก่อน teardown
```

- แต่ละแบบเดินขั้น N = 1, 2, 4, …, 256 แต่ละขั้น warm-up 10 วินาที + วัด 60 วินาที และหยุดเมื่อไม่ผ่าน SLO 2 ขั้นติดกัน แบบหนึ่งจึงใช้เวลาไม่เกินราว 15 นาที
- ห้ามลบหรือตัดไฟล์ `nginx_access.log` · `nginx_error.log` · `loadgen_raw.jsonl` (ถ้ารันซ้ำ สคริปต์จะต่อท้ายเป็น `run` 2 และ hw_checker ใช้ run 1)
- ค่าที่ตั้งจริงสำหรับ `SERVING.md`: `PROCS_PER_GPU=4` · `MAX_BATCH=32` (c1 = 1) · `BATCH_WAIT_MS=5` · `max_fails=1 fail_timeout=10s`

### ก่อน commit

`git grep -n "$AI_API_KEY"` ต้องไม่เจออะไรเลย ไฟล์ conf ใน `results/serving/` อ้าง key ผ่าน `include` เท่านั้น

## ซ้อมบนเครื่องเรา (18 ธ.ค. 2569)

ผลซ้อมไม่ได้ใช้ส่งและไม่ commit

- **เทรน**: ใช้ภาพ 120 ภาพต่อ split · MPS · 5 นาที · nonce สมมติ ทุกสคริปต์รันจบ ไฟล์ผลครบตาม schema และ seed เดียวกันได้ loss ของ epoch 1 เท่ากันทุกหลัก
- **eval / load / failover**: ใช้ upstream จริง 2 ตัว (8101, 8201 · baseline บน MPS) หลังตัวแทน NGINX แบบ least_conn · ตรวจ key · failover และย่อเวลาแต่ละขั้น ผลคือ `check_logs.py` ได้ ALL OK, failover ช่วง [40,90) ไม่มี error และ `summary.json` ตรงกับที่คำนวณซ้ำ
