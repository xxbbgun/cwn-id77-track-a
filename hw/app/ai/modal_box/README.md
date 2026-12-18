# รันงาน GPU บน Modal · RoadCount (แทร็ก A ข้อ 1)

ผู้สอนยืนยันแล้วว่าต้องใช้ multi-GPU และห้ามเทรนบนเครื่องตัวเอง ส่วนผู้ให้บริการไม่จำเป็นต้องเป็น Vast.ai งานนี้จึงใช้ **Modal Sandbox 1 ตัว ที่มี GPU 2 ใบ** (`L40S:2`) แทนเครื่องเช่า 1 เครื่อง
- สคริปต์ใน `hw/app/ai/` ใช้ได้ทั้งหมดโดยไม่ต้องแก้ เพราะทุกตัวทำงานใต้ `~/hw` และ 127.0.0.1 อยู่แล้ว
- ทุกคำสั่งสั่งจากเครื่องเราผ่าน [box.py](box.py)
- ถ้าต้องการหน้าจอ shell บนเครื่อง ใช้ `modal shell $(python box.py id)`

| ไฟล์ | ทำอะไร |
|---|---|
| [box.py](box.py) | `up` · `boot` · `sh` · `bg` · `tail` · `phase` · `put` · `get` · `url` · `info` · `probe` · `down` · `id` |
| [bootstrap.sh](bootstrap.sh) | รันในเครื่อง: ตรวจ `nvidia-smi` และ GPU 2 ใบ · clone repo และ `evidence-live` · ตรวจ sha256 ของ `recorder.py` · เปิด recorder เป็นงานแรก |
| [probe.py](probe.py) | สรุปสถานะเป็น JSON (GPU · phase · loss · ความคืบหน้าของ eval) ให้ dashboard อ่านทุก 5 วินาที ไม่เขียนไฟล์ใด |
| [../../dashboard/](../../dashboard/) | Live Training Dashboard 1280 × 720 (`server.py`) · จับภาพ timelapse ทุก 20 วินาทีแล้วส่งขึ้นเครื่อง (`capture.py`) |

## สิ่งที่ต่างจาก Vast.ai (ต้องเขียนบอกใน DELIVERY และ cost.md)

| Spec (Vast.ai) | บน Modal |
|---|---|
| instance id และ label | sandbox id (`sb-…`) ส่งให้ recorder ด้วย `--instance-id` (ฟิลด์ `instance_id_source` = `arg`) · label อยู่ใน tag `label=hw-77a-x7du74` และในชื่อ sandbox/app |
| `vast_instance_start.json` / `_end.json` | `modal_instance_start.json` / `_end.json` จาก `box.py info` (ไม่มีค่าลับ) |
| `vastai show instances` → `instances_empty.txt` | `box.py down instances_empty.txt` (ผลของ `Sandbox.list` และ `modal app list` พร้อมเวลา UTC บรรทัดแรก) |
| หน้า Instances และ Billing ของ Vast | หน้าของ sandbox และหน้า Usage/Billing ของ Modal (`modal_backcheck.mp4`) |
| SSH tunnel `-L 18080:127.0.0.1:8080` | tunnel แบบ https ของ Modal ไปที่ NGINX `:8080` (`box.py url`) · NGINX ยังตรวจ `Authorization: Bearer` ทุกคำขอ |
| `/proc/driver/nvidia/gpus/*/information` | Modal รันใน gVisor จึงอาจไม่มีไฟล์นี้ recorder บันทึกเท่าที่อ่านได้ (ไม่แก้ recorder) |

## 0 · ตั้งค่าครั้งเดียวบนเครื่องเรา

```bash
python3 -m venv ~/.hw77a/venv && source ~/.hw77a/venv/bin/activate
pip install -r hw/app/dashboard/requirements.txt && python -m playwright install chromium
modal setup                                   # ล็อกอิน Modal ผ่านเบราว์เซอร์
python hw/app/dashboard/login_modal.py        # เก็บ storage state ไว้ที่ ~/.hw77a/ (นอก repo)
```

1. สร้าง fine-grained token ตามขั้นที่ 1 ข้อ 2 ของ spec: เลือก repo `cwn-id77-track-a` เท่านั้น ตั้ง Contents เป็น Read and write และอายุ 7 วัน
2. สร้าง secret โดย**พิมพ์เว้นวรรคนำหน้า**เพื่อไม่ให้คำสั่งค้างใน history: ` modal secret create hw77a GH_EVIDENCE_TOKEN=github_pat_… AI_API_KEY=…` (ใช้ key ค่าเดียวกับใน `hw/app/.env`)
3. สร้าง branch `evidence-live` แบบ orphan ให้มีไฟล์ `evidence/live/TAG` = `hw-77a-x7du74` แล้ว push 1 ครั้งตาม spec
4. ดาวน์โหลด `t0_kit/hidden_eval/hidden_eval_p01_roadcount.zip` มาไว้นอก repo ที่ `~/Documents/workspace/cwn77a-t0kit/`
5. commit และ push `hw/app/ai/modal_box/` ขึ้น `main` ก่อน เพราะเครื่องจะ clone โค้ดจาก GitHub

## 1 · setup

```bash
B="python hw/app/ai/modal_box/box.py"
$B up && $B boot                               # สร้างเครื่อง (L40S:2) → เปิด recorder → ต้องเห็น cuda True 2
$B info ~/.hw77a/modal_instance_start.json
$B put ~/.hw77a/modal_instance_start.json ~/evidence/evidence/live/modal_instance_start.json
$B put ~/Documents/workspace/cwn77a-t0kit/hidden_eval_p01_roadcount.zip ~/hidden_eval.zip
$B sh "cd ~ && unzip -q hidden_eval.zip && ls hidden_eval | wc -l"
$B sh "python -c \"from ultralytics import YOLO; YOLO('yolo11s.pt')\" && mv yolo11s.pt ~/hw/run/"
$B bg prep "python train/prep_data.py --out ~/data/roadcount --results ~/hw/results/train" && $B tail prep
$B sh "python serve/nginx_conf.py --write-key"   # AI_API_KEY มาจาก Modal secret
```

## 2 · เปิด dashboard ก่อนเริ่ม train (เปิด 2 terminal ค้างไว้)

```bash
python hw/app/dashboard/server.py              # http://127.0.0.1:8765
python hw/app/dashboard/capture.py             # จับภาพเฉพาะช่วง train/eval แล้วส่งขึ้นเครื่องทันที
```

## 3 · train (ช่วงนี้ต้องไม่เกิน 60 นาที)

```bash
$B phase train
$B bg train "python train/train.py --data ~/data/roadcount/data.yaml --results ~/hw/results/train --minutes 50 --device 0"
$B tail train                                  # รอจนขึ้น [finished]
$B phase eval                                  # เปลี่ยนทันทีที่เทรนจบ
```

## 4 · eval · serve · load · failover

ใช้คำสั่งเดิมจาก [../README.md](../README.md) ตามลำดับ เพียงครอบคำสั่งที่รันนานด้วย `$B bg <ชื่อ> "…"` และเปลี่ยนช่วงด้วย `$B phase …`
- **ช่วง serve (C1)**:
  1. `$B url` แล้วนำ URL ที่ได้ไปตั้งใน `hw/app/.env`: `AI_MODE=gpu` · `AI_BASE_URL=<url>` · `GPU_INSTANCE_ID=$($B id)`
  2. รัน `docker compose up -d --build web`
- **ช่วง failover**: อัด GIF หน้า `/telemetry` ช่วงวินาทีที่ 25–45
- **ก่อน teardown**: `$B sh "python check_logs.py"` ต้องได้ `ALL OK`

## 5 · teardown (ตามขั้นที่ 7 ของ spec)

```bash
python hw/app/dashboard/capture.py make-mp4    # สร้าง train.mp4 · eval.mp4 บนเครื่องก่อน teardown
$B phase teardown
$B info ~/.hw77a/modal_instance_end.json && $B put ~/.hw77a/modal_instance_end.json ~/evidence/evidence/live/modal_instance_end.json
$B get ~/hw/results ~/.hw77a/pulled              # คัดลอกกลับแบบไม่แก้ไฟล์ แล้วจึงคัดลอกเข้า hw/results/
$B down ~/.hw77a/instances_empty.txt           # SIGTERM ให้ recorder → รอ final_push=ok → ลบเครื่อง
```

- หลังลบเครื่อง ภายใน 60 นาที ให้อัด `modal_backcheck.mp4` (หน้า Usage/Billing ของ Modal → หน้าที่ไม่มี sandbox ทำงานอยู่)
- export ค่าใช้จ่ายภายหลัง แล้วเขียน `results/cost.md`
- ลบ token และลบ secret ด้วย `modal secret delete hw77a`
