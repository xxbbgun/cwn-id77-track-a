# SERVING (C5) · RoadCount `hw-77a-x7du74`

เครื่อง: Modal sandbox `sb-f57w21tLJ1DHP53TXc9uu3` · 2 × NVIDIA L40S · 16 CPU · 64 GiB RAM (1 โหนด × 2 GPU)
- loadgen, NGINX และโมเดลทุก process รันบนเครื่องเดียวกัน (loadgen ยิงที่ `127.0.0.1:8080`)
- ใช้ภาพจากชุดวัดผลลับ 200 ภาพ วนตาม ORDER ของ nonce
- SLO ที่ใช้: p95 ≤ **500 ms** และ error < **1 %** (ค่า `slo` ใน `summary.json`)
- ทุกตัวเลขในไฟล์นี้มาจาก [summary.json](summary.json) ซึ่งคำนวณจาก [loadgen_raw.jsonl](loadgen_raw.jsonl.gz) ด้วย `loadgen/summarize.py` ส่วนค่า GPU util มาจาก heartbeat ใน branch `evidence-live`

## ค่าที่ตั้งจริง

| แบบ | process | พอร์ต | `MAX_BATCH` · รอรวม batch | NGINX |
|---|---|---|---|---|
| `c1` | 1 process บน GPU 0 | 8101 | 1 (ไม่รวม batch) | [nginx_c1.conf](nginx_c1.conf) · upstream 1 ตัว |
| `c2` | 1 process บน GPU 0 | 8101 | **32** · รอ 5 ms (micro-batching) | [nginx_c2.conf](nginx_c2.conf) · upstream 1 ตัว |
| `c3` | **4 process ต่อ GPU × 2 GPU = 8** (`CUDA_VISIBLE_DEVICES=0` / `1`) | 8101–8104 · 8201–8204 | 32 · รอ 5 ms | [nginx.conf](nginx.conf) · `least_conn` 8 upstream |

ค่าที่ใช้ทุกแบบ:
- `max_fails=1 fail_timeout=10s` · `proxy_next_upstream error timeout non_idempotent`
- ตรวจ `Authorization: Bearer` ที่ NGINX
- โมเดล `best.pt` ที่เทรนเอง · `conf_threshold=0.4`
- ไม่มีค่า `max-num-seqs` เพราะเป็นของแทร็ก B (vLLM)

## ความจุ

| แบบ | ความจุ (ผู้ใช้พร้อมกันสูงสุดที่ผ่าน SLO) | ขั้นที่ผ่านสูงสุด | ขั้นแรกที่ไม่ผ่าน | throughput สูงสุด |
|---|---:|---|---|---:|
| `c1` | **48** | N=48 · p95 383 ms · error 0 % · 131.2 rps | N=64 · p95 534 ms | 132.8 rps (N=16) |
| `c2` | **64** | N=64 · p95 404 ms · error 0 % · 206.9 rps | N=96 · p95 570 ms | 218.3 rps (N=16) |
| `c3` | **256** (ขั้นสูงสุดของ protocol) | N=256 · p95 121 ms · error 0 % · 1,035.9 rps | — ผ่านทุกขั้น | 1,050.9 rps (N=192) |

- **อัตราส่วน:** `c2 ÷ c1` = 64 ÷ 48 = **1.33** · `c3 ÷ c2` = 256 ÷ 64 = **4.00**
- **c3 ผ่านทุกขั้นจนถึง N=256 ซึ่งเป็นขั้นสุดท้ายของ protocol** (`LEVELS` สิ้นสุดที่ 256) ความจุจริงของ c3 จึง **≥ 256** และอัตราส่วน `c3 ÷ c2` = 4.00 เป็นค่าต่ำสุด

## Failover (NFR-05)

[failover_timeline.json](failover_timeline.json):

| รายการ | ค่า |
|---|---|
| จำนวนผู้ใช้ | N_f = floor(256 × 0.5) = **128** |
| เริ่มยิง | `t0` = `17:45:33.822Z` |
| หยุดกลุ่ม GPU 1 | `17:46:03.822Z` (t0 + 30 s) หยุด 8201–8204 ด้วย SIGKILL |
| เปิดกลับ | `17:47:04.142Z` |
| error ช่วง 0–30 s / 30–40 s / **40–90 s** | 0 / 0 / **0** → **ผ่าน** |

- หลังหยุดกลุ่ม GPU 1 คำขอทั้งหมดไปที่กลุ่ม GPU 0 (`proxy_next_upstream` ส่งคำขอที่ค้างต่อให้ upstream ที่ยังทำงาน)
- `check_logs.py` พบหลักฐานการหยุดใน `nginx_error.log`
- GIF: `evidence/gif/gpu-failover.gif`

## คอขวด

| แบบ | ตัวเลข | คอขวด |
|---|---|---|
| `c1` | throughput อยู่ที่ 127–133 rps ตั้งแต่ N=2 ขึ้นไป ([summary.json](summary.json) `c1.levels`) · มัธยฐาน util ของ GPU 0 = **24 %** (สูงสุด 27 %) ช่วง c1 ใน heartbeat | process เดียวทำงานทีละภาพ: ถอดรหัส JPEG · ย่อภาพ · NMS ฝั่ง Python ใช้เวลามากกว่าการคำนวณบน GPU เมื่อ N เพิ่ม คำขอจึงต่อคิวจน p95 เกิน 500 ms ที่ N=64 |
| `c2` | throughput เพิ่มเป็น 201–218 rps (×1.6 ของ c1) แต่ไม่เพิ่มต่อหลัง N=8 · มัธยฐาน util ของ GPU 0 = **24 %** (สูงสุด 52 %) | micro-batching ช่วยให้ GPU ทำงานต่อครั้งมากขึ้น แต่ยังเป็น **1 process Python** ที่ถอดรหัสภาพตามลำดับ CPU ของ process นั้นจึงยังเป็นคอขวด |
| `c3` | throughput 1,041–1,051 rps ตั้งแต่ N=96 ถึง 256 (เพิ่มไม่ถึง 1 %) ขณะที่ p95 ยังเพียง 112–171 ms · มัธยฐาน util **GPU 0 = 68 % · GPU 1 = 69 %** (ช่วง N สูงสุด 79 % / 76 %) | ไม่ใช่ GPU (ยังว่างราว 25–30 %) · เครื่องมี **16 CPU** ที่ต้องรองรับ 8 process (ถอดรหัสภาพ) + NGINX + loadgen ในเครื่องเดียวกัน throughput จึงหยุดที่ราว 1,050 rps |

**ข้อเสนอเพื่อเพิ่มความจุ:**
- ถอดรหัสและย่อภาพด้วย GPU (เช่น `torchvision.io.decode_jpeg` บน CUDA)
- แยก loadgen ออกจากเครื่องที่ให้บริการ
- เช่าเครื่องที่มี CPU ต่อ GPU มากกว่านี้
