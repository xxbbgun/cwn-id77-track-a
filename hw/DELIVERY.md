# DELIVERY · RoadCount (แทร็ก A ข้อ 1)

ผู้จัดทำ: กันติชา ศรีสุพรรณทอง · รหัสพนักงาน 33841 · เลขผู้สอบ 77 · ป้ายเครื่อง `hw-77a-x7du74`
อ้างอิง: [USER-STORIES](docs/USER-STORIES.md) · [REQUIREMENTS](docs/REQUIREMENTS.md) · [TEST-PLAN](test/TEST-PLAN.md) · [TEST-REPORT](test/TEST-REPORT.md) · [BUG-HUNT](test/BUG-HUNT.md) · [PLAN-REVIEW](test/PLAN-REVIEW.md)

## 1. สรุปสำหรับผู้บริหาร

- **เว็บ RoadCount (โหมดจำลอง) พร้อมใช้งาน**
  - ระบบรับภาพเป็นชุด จัดคิวงานด่วนและงานปกติ (Outbox + Dispatcher) ส่งต่อผ่าน NGINX ไปตัวประมวลผล 2 ตัว และตัดสินสถานะตามกติกา R1–R4 / G1–G12
  - มีระบบแก้ผล รายงานรายวัน CSV สิทธิ์ตามบทบาท และหน้าสถานะระบบ
  - **ผ่าน Test Case 61/61** ในโหมดจำลอง และมี GIF หลักฐานครบทุกข้อ
  - ชุดทดสอบจับบั๊กที่ฝังไว้ได้ **3/3** (BUG-HUNT)
  - Test Plan ผ่านการตรวจไขว้จาก CLI ค่ายอื่น (Codex · OpenAI)
- **เทรนและเปิดบริการบน GPU 2 ใบจริงแล้ว** บน Modal sandbox `sb-f57w21tLJ1DHP53TXc9uu3` (2 × NVIDIA L40S) พร้อม recorder ตลอดช่วง (ข้อ 4 และ 7)
  - เทรน YOLO11s 50.9 นาที (NFR-10 ผ่าน)
  - **Serving ผ่านทุกข้อ**: c3 ผ่าน SLO ถึง N=256 (p95 121 ms · error 0 %) · failover ไม่มี error ในช่วง [40, 90) · `check_logs.py` = ALL OK
  - เว็บโหมด GPU ส่งงานผ่าน NGINX ไปทั้ง 2 GPU ได้ครบ 10/10 ภาพ (GIF 3 ไฟล์)
- **คุณภาพโมเดลยังต่ำกว่าเกณฑ์**: `status_agreement` บน validation 458 ภาพ = **69.9** (เกณฑ์ NFR-03 ≥ 75.0)
  - ดีกว่า Baseline 52.2 อยู่ **+17.7 จุด** (NFR-04 ≥ 5.0 ผ่าน)
  - ค่าบนชุดวัดผลลับคำนวณโดยผู้ตรวจจาก `predictions.jsonl` (ส่งครบ 200 ภาพ error 0)
- **ข้อสรุป: ยังส่งมอบไม่ได้ทั้งระบบ** เพราะ NFR-03 (Must · US-23) ไม่ผ่านบน validation (รายละเอียดข้อ 6)
  - ส่งมอบได้: เว็บ (Exit Criteria E1–E5 ครบ) และระบบ Serving บน GPU 2 ใบ (NFR-01 · 02 · 05 ผ่าน)
  - ค่าเช่าทั้งหมดราว **$12.3** ([cost.md](results/cost.md))

## 2. ตาราง User Story → Requirement → Test Case → ผล

ที่มาของข้อมูลในตาราง:
- User Story → Requirement จาก REQUIREMENTS ข้อ 4
- Requirement → Test Case จาก TEST-PLAN ข้อ 4.1–4.3
- ผลจาก TEST-REPORT (รอบล่าสุด 2026-12-18 · 61/61 ผ่าน)
- ผลบน GPU จาก [SERVING.md](results/serving/SERVING.md) · [summary.json](results/serving/summary.json) · [val_summary.json](results/train/val_summary.json) (รัน 2026-12-18 บน 2 × L40S)

ครบทุกเรื่อง: Must 21 เรื่อง · Should 2 · Could 1

| User Story | ลำดับ | เรื่อง | Requirement | Test Case | ผล |
|---|---|---|---|---|---|
| US-01 | Must | อัปโหลดภาพจากกล้องได้ทีละชุด ชุดละ 1–30 ภาพ | FR-02 · FR-03 · FR-04 · BR-G1 | TC-G1-2 · TC-G3-1 · TC-G3-2 · TC-G1-1 · TC-G1-3 · TC-G2-3 … (+7) | ✅ 13/13 ผ่าน |
| US-02 | Must | ให้ระบบปฏิเสธทั้งชุดถ้าส่งเกิน 30 ภาพหรือไม่มีภาพเลย | FR-03 · BR-G1 | TC-G1-1 · TC-G1-3 · TC-G2-3 · TC-G2-4 · TC-G3-3 · TC-G6-2 · TC-G1-2 | ✅ 7/7 ผ่าน |
| US-03 | Must | ให้ระบบรับเฉพาะ JPG/PNG ไม่เกิน 5 MB และปฏิเสธทั้งชุดถ้ามีไฟล์ผิดแม้ไฟล์เดียว | FR-03 · BR-G2 | TC-G1-1 · TC-G1-3 · TC-G2-3 · TC-G2-4 · TC-G3-3 · TC-G6-2 · TC-G2-1 · TC-G2-2 | ✅ 8/8 ผ่าน |
| US-04 | Must | ติ๊กทั้งชุดเป็นงานด่วนได้ เมื่อเป็นภาพจากแยกที่มีอุบัติเหตุ | FR-02 · FR-04 | TC-G1-2 · TC-G3-1 · TC-G3-2 · TC-R4-1 · TC-R4-2 · TC-R4-3 · TC-RES-1 | ✅ 7/7 ผ่าน |
| US-05 | Must | จำกัดชุดด่วนไม่เกิน 5 ภาพ ถ้าเกินให้ปฏิเสธทั้งชุด | FR-03 · BR-G3 | TC-G1-1 · TC-G1-3 · TC-G2-3 · TC-G2-4 · TC-G3-3 · TC-G6-2 · TC-G3-1 · TC-G3-2 | ✅ 8/8 ผ่าน |
| US-06 | Must | ให้ระบบหยิบงานด่วนก่อน แต่ครบ 4 ภาพด่วนติดกันแล้วต้องหยิบงานปกติ 1 ภาพเมื่อมีงานปกติรอ | FR-05 · BR-G4 | TC-G4-1 · TC-G5-1 · TC-RES-1 · TC-G4-2 | ✅ 4/4 ผ่าน |
| US-07 | Must | เห็นจำนวน `car` `bus` `truck` ของแต่ละภาพ | FR-06 · FR-08 | TC-MOCK-1 · TC-DET-1 · TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 … (+11) | ✅ 17/17 ผ่าน |
| US-08 | Must | เห็นระดับความหนาแน่นของแต่ละภาพ (`OK` / `WARN` / `ALERT`) ตามเกณฑ์จำนวนรถรวม 15 / 30 คัน | FR-07 · BR-R1a · BR-R1b | TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-R1-5 · TC-R1-6 … (+12) | ✅ 18/18 ผ่าน |
| US-09 | Must | ให้ภาพที่มีรถใหญ่เกิน 40% ขึ้นอย่างน้อย `WARN` และภาพที่มีรถบรรทุก ≥ 8 คันขึ้น `ALERT` | FR-07 · BR-R2 · BR-R3 | TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-R1-5 · TC-R1-6 … (+12) | ✅ 18/18 ผ่าน |
| US-10 | Must | ให้ภาพที่ด้านสั้นเล็กกว่า 320 พิกเซลได้ `INVALID` โดยวัดจากภาพจริง | FR-04 · FR-07 · BR-R4 | TC-G1-2 · TC-R4-1 · TC-R4-2 · TC-R4-3 · TC-RES-1 · TC-R1-1 … (+14) | ✅ 20/20 ผ่าน |
| US-11 | Must | ให้ภาพที่เข้าหลายเกณฑ์ได้สถานะที่สำคัญที่สุดตามลำดับ `INVALID` > `ALERT` > `WARN` > `OK` | FR-07 · BR-G7 | TC-R1-1 · TC-R1-2 · TC-R1-3 · TC-R1-4 · TC-R1-5 · TC-R1-6 … (+12) | ✅ 18/18 ผ่าน |
| US-12 | Must | แก้สถานะของภาพได้ โดยกรอกเหตุผล ≥ 10 ตัวอักษร และเก็บสถานะเดิม ผู้แก้ และเวลา | FR-09 · BR-G8 · NFR-09 | TC-G8-1 · TC-G8-2 · TC-G8-3 · TC-G8-4 · TC-G9-4 · TC-RES-1 | ✅ 6/6 ผ่าน |
| US-13 | Must | ดูรายงานรายวันแยกเขต ที่มีอัตราปกติ `OK ÷ (OK + WARN + ALERT)` ตามวันที่ส่งเวลาไทย ใช้สถานะหลังแก้ | FR-10 · BR-G9 | TC-G9-1 · TC-G9-2 · TC-G9-3 · TC-G9-4 · TC-G10-1 · TC-G10-2 · TC-G10-3 · TC-G12-4 | ✅ 8/8 ผ่าน |
| US-14 | Must | ให้รายงานขึ้นสีแดงเมื่ออัตราปกติ (ปัดทศนิยม 1 ตำแหน่ง) ต่ำกว่า 70.0% | FR-10 · BR-G10 | TC-G9-1 · TC-G9-2 · TC-G9-3 · TC-G9-4 · TC-G10-1 · TC-G10-2 · TC-G10-3 · TC-G12-4 | ✅ 8/8 ผ่าน |
| US-15 | Should | ดาวน์โหลดรายงานรายวันเป็นไฟล์ CSV | FR-11 · BR-G11 | TC-G11-1 | ✅ 1/1 ผ่าน |
| US-16 | Must | เห็นเฉพาะภาพและผลของเขตตัวเอง | FR-08 · BR-G12 | TC-RES-1 · TC-G12-1 · TC-G12-4 · TC-G12-2 · TC-G12-3 · TC-G8-4 | ✅ 6/6 ผ่าน |
| US-17 | Must | เข้าได้เฉพาะหน้าสถานะการทำงานของระบบ | FR-12 · BR-G12 | TC-TEL-1 · TC-TEL-2 · TC-G12-1 · TC-G12-2 · TC-G12-3 · TC-G12-4 · TC-G8-4 | ✅ 7/7 ผ่าน |
| US-18 | Must | ให้ระบบปฏิเสธชุดปกติด้วย HTTP 429 + `Retry-After` เมื่องานปกติที่ค้างรวมกับชุดใหม่เกิน 200 ภาพ โดยไม่นับและไม่ปฏิเสธชุดด่วน | FR-03 · BR-G6 | TC-G1-1 · TC-G1-3 · TC-G2-3 · TC-G2-4 · TC-G3-3 · TC-G6-2 … (+3) | ✅ 9/9 ผ่าน |
| US-19 | Should | ให้ภาพที่ประมวลผลล้มเหลวถูกลองใหม่อัตโนมัติ รวมไม่เกิน 3 ครั้ง แล้วขึ้น `ERROR` | FR-05 · BR-G5 | TC-G4-1 · TC-G5-1 · TC-RES-1 · TC-G5-2 | ✅ 4/4 ผ่าน |
| US-20 | Must | ให้ระบบใช้ GPU 2 ใบช่วยกันรับงาน และใบหนึ่งล่มแล้วอีกใบยังรับงานต่อ | FR-16 · NFR-05 | TC-TEL-1 · TC-FO-1 | ✅ 2/2 ผ่าน (โหมดจำลอง) · ✅ NFR-05 บน GPU 2 ใบ: error ช่วง [40, 90) = 0 ([failover_timeline.json](results/serving/failover_timeline.json) · `gpu-failover.gif`) |
| US-21 | Must | ให้การส่งภาพไปเครื่องประมวลผลต้องตรวจ API key | FR-05 · NFR-08 | TC-G4-1 · TC-G5-1 · TC-RES-1 · TC-API-1 | ✅ 4/4 ผ่าน |
| US-22 | Must | ได้ผลเร็ว: p95 ของเวลาตอบกลับ ≤ 500 ms และ error < 1% | NFR-01 · NFR-02 · NFR-07 | TC-PERF-1 | ✅ 1/1 ผ่าน · ✅ NFR-01, NFR-02 บน GPU: c3 ผ่านทุกขั้นถึง N=256 (p95 121 ms · error 0 %) |
| US-23 | Must | ให้โมเดลตัดสินสถานะตรงเฉลย ≥ 75.0% และดีกว่าโมเดลตั้งต้น ≥ 5.0 จุด | FR-16 · NFR-03 · NFR-04 · NFR-10 | TC-TEL-1 · TC-FO-1 | ✅ 2/2 ผ่าน · ❌ NFR-03 บน validation 69.9 < 75.0 · ✅ NFR-04 +17.7 จุด · ✅ NFR-10 เทรน 50.9 นาที |
| US-24 | Could | เห็นกรอบตรวจจับของรถแต่ละคันบนภาพในหน้าผล | FR-17 | TC-DET-1 · TC-MOCK-1 | ✅ 2/2 ผ่าน |

**สรุป:**
- ทุกเรื่องที่เป็น Must (21 เรื่อง) มี Test Case และ**ทุก Test Case ผ่าน**
- ผลบน GPU 2 ใบ:
  - **US-20** failover บน GPU จริง ✅ ผ่าน
  - **US-22** p95 ≤ 500 ms และ error < 1% บน GPU ✅ ผ่าน (c1 · c2 · c3)
  - **US-23** ❌ ยังไม่ผ่านทั้งเรื่อง: ดีกว่า Baseline +17.7 จุดผ่าน แต่ `status_agreement` บน validation 69.9 ต่ำกว่าเกณฑ์ 75.0

## 3. ผลการทดสอบเว็บ (โหมดจำลอง)

| เรื่อง | ผล | หลักฐาน |
|---|---|---|
| Exit Criteria E1–E5 | **ผ่านทุกข้อ**: E1 61/61 = 100 % · E2 ขั้นต่ำ 17/17 · E3 GIF 61/61 · E4 GIF ในเพดาน 100 % · E5 ไม่มีข้อที่ไม่ได้จัดสาเหตุ | [TEST-REPORT.md](test/TEST-REPORT.md) ข้อ 2 |
| BUG_MODE=1 (TC-BUG-1) | จับได้ 3/3 (R2 · R4 · G3) · `BUG_MODE=0` ชุดเดิมผ่าน 36/36 | [BUG-HUNT.md](test/BUG-HUNT.md) |
| ตรวจไขว้ Test Plan | Codex CLI (OpenAI · `gpt-6-luna`) · ข้อรุนแรงสูง 2 ข้อมีผลการแก้ครบ · รอบ 2 APPROVED | [PLAN-REVIEW.md](test/PLAN-REVIEW.md) |
| สำรวจด้วย playwright-cli | Charter 5 ใบ · ข้อค้นพบ EX-1..EX-5 (แก้ 3 · บันทึกไว้ 2) | [EXPLORATION.md](test/EXPLORATION.md) |
| ตรวจโค้ดบล็อก review | B04 · B12 APPROVED · B06 ESCALATED (ข้อจำกัด telemetry เมื่อ NGINX ตอบชื่อกลุ่ม `ai`) | [plan/REPORT.md](plan/REPORT.md) |

## 4. ผล Serving และโมเดล (GPU 2 ใบ)

รันจริงวันที่ 2026-12-18 เวลา 15:42–18:02 UTC บน Modal sandbox `sb-f57w21tLJ1DHP53TXc9uu3` (2 × NVIDIA L40S)
- recorder (sha256 `954d3c36…4f3a`) push heartbeat ขึ้น `evidence-live` ตลอดช่วง: 794 บรรทัด ช่วง `setup` → `teardown`
- `check_logs.py` บนเครื่อง = **ALL OK**:
  - access log 830,840 คำขอ ทุกคำขอมีป้าย `hw-77a-x7du74`
  - ไฟล์ผลทุกไฟล์กระจายไปทั้ง 2 กลุ่ม GPU
  - พบหลักฐาน failover ใน error log

| NFR | เกณฑ์ | ผล | หลักฐาน |
|---|---|---|---|
| NFR-01 · NFR-02 | p95 ≤ 500 ms · error < 1% ต่อขั้นโหลด | ✅ ความจุ c1 = **48** · c2 = **64** · c3 = **256** (ผ่านทุกขั้นของ protocol · p95 121 ms ที่ N=256) · error 0 % ทุกขั้น · c2 ÷ c1 = 1.33 · c3 ÷ c2 = 4.00 | [summary.json](results/serving/summary.json) · [SERVING.md](results/serving/SERVING.md) |
| NFR-03 | `status_agreement` ≥ 75.0 | ❌ validation 458 ภาพ = **69.9** (320/458)<br>ชุดวัดผลลับ 200 ภาพส่งครบ error 0 โดยผู้ตรวจเป็นผู้คำนวณค่า | [COMPARE.md](results/train/COMPARE.md) · [val_summary.json](results/train/val_summary.json) · [predictions.jsonl](results/quality/predictions.jsonl) |
| NFR-04 | ดีกว่า Baseline ≥ 5.0 จุด | ✅ validation 69.9 เทียบ Baseline (`yolo11s.pt` ไม่เทรน) 52.2 = **+17.7** | `val_predictions.jsonl` (คำนวณซ้ำด้วย `eval/score.py` ได้ตรง · `answer` ตรงกับ `raw` ทุกแถว) |
| NFR-05 | failover: error ช่วง [40, 90) = 0 | ✅ N_f = 128 · หยุดกลุ่ม GPU 1 ที่ t0 + 30 s · error ทุกช่วง = 0 | [failover_timeline.json](results/serving/failover_timeline.json) · `evidence/gif/gpu-failover.gif` |
| NFR-10 | เทรน ≤ 60 นาทีบน GPU | ✅ phase `train` 15:50:06–16:41:01 = **50.9 นาที** (เทรน 3,017 s · 389 epoch · GPU 0 ใบเดียวตามที่แทร็ก A กำหนด) | [train-config.json](results/train/train-config.json) · heartbeat |

**โมเดล**
- `best.pt` sha256 `4ba78327…9355`
- val mAP50 0.782 (car 0.776 · bus 0.737 · truck 0.834)
- `conf_threshold` = 0.40 เลือกจากค่าที่ให้ `status_agreement` สูงสุดบน validation เท่านั้น
- WAPE บน validation: car 33.6 · bus 54.4 · truck 22.0 (Baseline: 51.7 · 205.4 · 72.7)

**เว็บโหมด GPU** ([E2E.md](results/deploy/E2E.md)):
- เว็บบนเครื่องเรา (`AI_MODE=gpu`) ส่ง 10 ภาพแรกของ ORDER ผ่าน tunnel ไป NGINX พร้อม API key
- ได้สถานะครบ 10/10 และทุก `request_id` พบใน `nginx_access.log`
- GIF:
  - `gpu-e2e.gif`
  - `gpu-load.gif`: ระหว่างโหลด c3 ทั้ง 2 กลุ่มรับงานเพิ่ม
  - `gpu-failover.gif`: 8201/8202 ขึ้น `down` ขณะกลุ่ม GPU 0 ยังรับงาน
  - ใน `gpu-failover.gif` แถว 8203/8204 ยังแสดง `up` เพราะหน้า telemetry นับเฉพาะคำขอที่เว็บส่งเอง และเว็บยังไม่ได้ส่งคำขอไปพอร์ตนั้นหลังหยุด (ข้อจำกัด B06)

## 5. สิ่งที่ยังไม่ผ่านหรือยังไม่ได้ทำ

| # | เรื่อง | ผลกระทบ | ทางแก้ |
|---|---|---|---|
| 1 | **NFR-03: `status_agreement` 69.9 < 75.0** บน validation | US-23 (Must) ไม่ผ่าน | ภาพที่ผิดส่วนใหญ่ (`status_transitions` เฉลย→ทาย): เฉลย `OK` แต่ทาย `WARN` 69 ภาพ · เฉลย `WARN` แต่ทาย `OK` 35 ภาพ · เฉลย `ALERT` แต่ทาย `WARN` 18 ภาพ · สาเหตุหลักจากการดูภาพชุดลับ 10 ภาพ: ตรวจไม่พบรถเก๋งในฉากฝนตกของกล้อง KM 39+400 ทำให้ R2 ยกเป็น `WARN` · พบ overfitting หลัง epoch ราว 60 ([COMPARE.md](results/train/COMPARE.md)) · ลองเทรนที่ `imgsz` 960 · early stopping · augmentation แนวฝน · ปรับ conf แยกตามคลาส · เพิ่มภาพที่มีรถใหญ่ |
| 2 | timelapse ขาดช่วงราว 6 นาที (15:58:40–16:04:31Z ราว 17 ภาพ) | K15 ช่วงนั้นไม่มีภาพทุก 20 วินาที | ดิสก์ของเครื่องเราเต็มทำให้ `capture.py` หยุด · เปิดใหม่ต่อเลขเดิม (เลขภาพต่อเนื่อง) · ช่วงนั้น heartbeat ยังครบ |
| 3 | ช่อง 1 ของ dashboard ไม่ใช่ภาพหน้าเว็บ Modal | หน้า sandbox ของ Modal ใน Chromium แบบ headless ค้างที่ spinner / HTTP 503 | แสดงการ์ดข้อมูลจาก Modal API แทน (sandbox id · GPU · `nvidia-smi -L` · uptime) |
| 4 | B06: telemetry บันทึก upstream ที่ล้มไม่ได้ เมื่อ NGINX ตอบชื่อกลุ่ม `ai` | ช่วงสั้นหลังล้างสถิติ แถว upstream อาจหายได้ไม่เกินประมาณ 10 วินาที (ยังอยู่ในเกณฑ์ 30 วินาที) | เพิ่ม health check ต่อ upstream |
| 5 | EX-3: แก้ผลรายการ `ERROR` เป็น `OK` ได้ · EX-5: ลองซ้ำทันทีไม่มี backoff | ไม่ขัดกติกาที่โจทย์กำหนด แต่ควรตกลงกับลูกค้า | ถามลูกค้า ([EXPLORATION.md](test/EXPLORATION.md)) |

## 6. ข้อสรุปการส่งมอบ

| ส่วน | เกณฑ์ | ผล | ส่งมอบ |
|---|---|---|---|
| เว็บโหมดจำลอง | Exit Criteria E1–E5 ใน [TEST-PLAN.md](test/TEST-PLAN.md) ข้อ 5 | ผ่านครบ ([TEST-REPORT.md](test/TEST-REPORT.md)) | ✅ **ได้** |
| Serving บน GPU 2 ใบ | NFR-01 · NFR-02 · NFR-05 (`summary.json` · `failover_timeline.json`) | ผ่านครบ · `check_logs.py` ALL OK | ✅ **ได้** |
| โมเดล | NFR-03 · NFR-04 · NFR-10 | NFR-04 และ NFR-10 ผ่าน · **NFR-03 ไม่ผ่าน** (69.9 < 75.0 บน validation) | ❌ **ยังไม่ได้** |
| **ทั้งระบบ** | ทุกส่วนต้องผ่าน | ความแม่นของโมเดลต่ำกว่าเกณฑ์ | ❌ **ยังส่งมอบไม่ได้** |

ระบบทำงานครบตั้งแต่เว็บ → NGINX → GPU 2 ใบ และรับโหลดได้เกินกว่าที่ protocol วัด แต่ลูกค้าต้องการให้สถานะตรงเฉลย ≥ 75 % (US-23 เป็น Must) โมเดลตอนนี้ตรง 69.9 % บน validation จึงยังส่งมอบทั้งระบบไม่ได้

ทางแก้: เทรนรอบใหม่ตามข้อ 5 รายการที่ 1 แล้ววัดซ้ำ
- ใช้เครื่องมือชุดเดิมได้ทันที (`hw/app/ai/modal_box/`)
- ค่าเช่าราว $5.25 ต่อชั่วโมง

## 7. สิ่งที่ใช้แทนหลักฐานของ Vast.ai (ใช้ Modal)

ผู้สอนยืนยันว่าเงื่อนไขคือ **multi-GPU และห้ามเทรนบนเครื่องตัวเอง** ส่วนผู้ให้บริการไม่จำเป็นต้องเป็น Vast.ai งานนี้จึงใช้ Modal Sandbox 1 ตัว (`L40S:2` · 16 CPU · 64 GiB) แทนเครื่องเช่า 1 เครื่อง ส่วนสคริปต์ใน `hw/app/ai/` ไม่ได้แก้เลย ([modal_box/README.md](app/ai/modal_box/README.md))

| Spec (Vast.ai) | ที่ใช้แทน |
|---|---|
| instance id · label | sandbox id `sb-f57w21tLJ1DHP53TXc9uu3` ส่งให้ recorder ด้วย `--instance-id` (`instance_id_source` = `arg`) · label `hw-77a-x7du74` เป็น tag ของ sandbox และชื่อ app |
| `vast_instance_start.json` / `_end.json` | `modal_instance_start.json` / `_end.json` (`box.py info` · ไม่มีค่าลับ) |
| `vastai show instances` → `instances_empty.txt` | `Sandbox.list` · `modal app list` · `modal container list` หลังลบ (18:02:26Z หลัง heartbeat สุดท้าย 18:02:17Z) |
| `vast_billing.csv` | `modal_billing.csv` จาก `modal billing report -r h --show-resources --csv` (รายชั่วโมงแยก resource) |
| `vast_backcheck.mp4` | `modal_backcheck.mp4` (หน้า Usage/Billing และหน้า Apps ของ Modal ที่ไม่มีเครื่องทำงาน) |
| SSH tunnel ไป `:8080` | tunnel แบบ https ของ Modal ไปที่ NGINX `:8080` · NGINX ยังตรวจ `Authorization: Bearer` ทุกคำขอ |
| `/proc/driver/nvidia/gpus/*/information` | ไม่มีใน Modal (gVisor) · recorder บันทึกเป็นค่าว่าง (`proc_gpu_information_sha256` = `{}`) โดยไม่แก้ recorder · GPU uuid 2 ค่ามาจาก `nvidia-smi` คงที่ตลอดทุกบรรทัด |
| ค่า disk ใน cost | Modal ไม่คิดค่า disk แยก แต่คิด CPU และหน่วยความจำแทน ([cost.md](results/cost.md)) |

ไฟล์ปิดงาน 3 ไฟล์ (`instances_empty.txt` · `modal_billing.csv` · `modal_backcheck.mp4`) อยู่ทั้งบน `main` ([`hw/evidence/live/`](evidence/live/)) และใน commit ปิดงาน `33b4482` บน `evidence-live` (`evidence/live/`) ซึ่ง push จากเครื่องเราหลัง heartbeat สุดท้ายตามขั้นที่ 7 ข้อ 6 (เพิ่มแค่ 3 ไฟล์นี้ ไม่แก้ไฟล์อื่น) · นอกจาก commit นี้ ทุกอย่างบน `evidence-live` เป็นสิ่งที่ recorder push ระหว่างรัน (heartbeat · timelapse · `modal_instance_*.json`)
