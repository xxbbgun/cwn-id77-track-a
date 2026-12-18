# TEST-PLAN · RoadCount (Track A ข้อ 1)

ผู้เขียน: ผู้สอบ 77 · ป้ายเครื่อง `hw-77a-x7du74` · อ้างอิง [REQUIREMENTS.md](../docs/REQUIREMENTS.md) · [DESIGN.md](../docs/DESIGN.md) · [TEST-DATA.md](../docs/TEST-DATA.md) · ผลรันอยู่ที่ [TEST-REPORT.md](TEST-REPORT.md)

## 1. ขอบเขตและแนวทาง

| หัวข้อ | รายละเอียด |
|---|---|
| สิ่งที่ทดสอบ | เว็บ RoadCount โหมดจำลอง (`AI_MODE=mock`) ครบทั้งสาย: หน้าเว็บ → Outbox (PostgreSQL) → Dispatcher → NGINX `least_conn` → `mock-ai-0` / `mock-ai-1` → กติกา R1–R4 · G1–G12 → หน้า `/results` `/report` `/telemetry` |
| สิ่งที่ไม่ทดสอบในแผนนี้ | ความแม่นของโมเดลและ Serving บน GPU (NFR-01–05, NFR-10) วัดในระยะ M3 / C ด้วย `run_eval.py` · `loadgen.py` · `summary.json` ไม่ใช่ Playwright |
| วิธี | Playwright (Chromium) 1 Test Case = 1 `test()` ที่ชื่อขึ้นต้นด้วยรหัส `TC-…` · ทุกข้อเริ่มจาก `POST /api/test/reset` และเข้าระบบผ่านหน้า `/login` · ตรวจผลจากหน้าเว็บ (`data-testid` และ `data-*`) ไม่อ่านฐานข้อมูลตรง |
| เทคนิคออกแบบ | ค่าขอบ 3 จุด (ต่ำกว่าเส้น · เท่ากับเส้น · สูงกว่าเส้น) สำหรับทุกกติกาที่มีตัวเลข · ตารางตัดสินใจสำหรับลำดับความสำคัญ G7 · กรณีสิทธิ์ตามบทบาทสำหรับ G12 |
| หลักฐาน | วิดีโอทุกข้อ → GIF ใน `hw/evidence/gif/TC-*.gif` (10 fps · กว้าง 960 px · ≤ 20 วินาที · ≤ 3 MB) · แถบเขียวบนจอบอกรหัส สิ่งที่คาด และสิ่งที่หน้าเว็บแสดง |

## 2. สภาพแวดล้อมและข้อมูลทดสอบ

- **ระบบ**: `cd hw/app && docker compose up -d --build` ด้วยค่าใน `.env.example` (`AI_MODE=mock` · `ENABLE_TEST_API=1` · `TEST_KEY=hw-test-key` · `BUG_MODE=0` · `MOCK_DELAY_MS=200`) · เว็บที่ `http://127.0.0.1:3430`
- **บัญชี**: `staff1` (U1) · `staff2` (U2) · `reviewer1` · `admin1` รหัสผ่าน `Hw-test-pass`
- **เครื่องมือ**: Playwright 1.66.1 · worker 1 ตัว (ใช้ฐานข้อมูลร่วมกัน) · 1280 × 720 · `th-TH` · `Asia/Bangkok` · ffmpeg สำหรับ GIF
- **ข้อมูลทดสอบ**: `hw/test/fixtures/make_fixtures.py` สร้างใหม่ทุกรอบใน `globalSetup` ([TEST-DATA.md](../docs/TEST-DATA.md)) · ชื่อไฟล์ `c<car>_b<bus>_t<truck>` กำหนดผลของ mock · ภาพถนนจริงจาก dataset เมื่อมีภาพที่จำนวนป้ายตรง · ภาพถนนวาดเมื่อไม่มี · ขนาดไบต์ของ G2 ตรงพอดี (5,242,879 / 5,242,880 / 5,242,881)
- **ตัวช่วย**: `POST /api/test/reset` (ล้างข้อมูล) · `POST /api/test/dispatcher {paused}` (หยุด Dispatcher เพื่อจัดคิวก่อนปล่อย ใช้ใน G4 · G6 · TEL-2) · ทั้งคู่ต้องมี `X-Test-Key`
- **คำสั่ง**: `cd hw/test/e2e && npm ci && npx playwright install chromium && npx playwright test && npm run report`

## 3. Test Case

รวม **61 Test Case** · ★ = Test Case ขั้นต่ำของไฟล์โจทย์ (หัวข้อ 9) ครบ 17 ข้อ · ระดับ: **H** = กติกาหลักหรือความปลอดภัย · **M** = หน้าที่รอง

### 3.1 กติกา R1–R4 · G7 · รูปแบบจำลอง (`01-rules.spec.mjs`)

ขั้นตอนทุกข้อ: `staff1` ส่งภาพ 1 ไฟล์ทางหน้า `/submit` → รอจนเสร็จ → หน้า `/results` แถวของภาพนั้นต้องมี `data-status` ตามคาด → กด "ดู" แล้วกล่องรายละเอียดต้องแสดงจำนวน 3 ชนิดและกรอบเท่าจำนวนที่นับ

| รหัส | ระดับ | ครอบคลุม | ข้อมูลเข้า | ผลที่คาด |
|---|---|---|---|---|
| ★ TC-R1-1 | H | BR-R1a | `c15_b0_t0.jpg` 640 × 640 (T = 15) | `OK` |
| ★ TC-R1-2 | H | BR-R1a | `c16_b0_t0.jpg` (T = 16 เท่ากับเส้น) | `WARN` |
| ★ TC-R1-3 | H | BR-R1a | `c17_b0_t0.jpg` (T = 17) | `WARN` |
| ★ TC-R1-4 | H | BR-R1b | `c30_b0_t0.jpg` (T = 30) | `WARN` |
| ★ TC-R1-5 | H | BR-R1b | `c31_b0_t0.jpg` (T = 31 เท่ากับเส้น) | `ALERT` |
| ★ TC-R1-6 | H | BR-R1b | `c32_b0_t0.jpg` (T = 32) | `ALERT` |
| ★ TC-R2-1 | H | BR-R2 | `c7_b3_t0.jpg` (H/T = 30 %) | `OK` |
| ★ TC-R2-2 | H | BR-R2 | `c6_b4_t0.jpg` (H/T = 40 % พอดี ไม่เลื่อน) | `OK` |
| ★ TC-R2-3 | H | BR-R2 | `c5_b5_t0.jpg` (H/T = 50 %) | `WARN` |
| ★ TC-R3-1 | H | BR-R3 · BR-R1a · BR-R2 | `c9_b0_t7.jpg` (truck 7 · T 16 · 43.8 %) | `WARN` |
| ★ TC-R3-2 | H | BR-R3 | `c8_b0_t8.jpg` (truck 8 เท่ากับเส้น) | `ALERT` |
| ★ TC-R3-3 | H | BR-R3 | `c7_b0_t9.jpg` (truck 9) | `ALERT` |
| ★ TC-R4-1 | H | BR-R4 | `c5_b0_t0_h319.jpg` 640 × 319 | `INVALID` |
| ★ TC-R4-2 | H | BR-R4 | `c5_b0_t0_h320.jpg` 640 × 320 | `OK` |
| ★ TC-R4-3 | H | BR-R4 | `c5_b0_t0_h321.jpg` 640 × 321 | `OK` |
| ★ TC-PRI-1 | H | BR-G7 · BR-R4 · BR-R3 | `c2_b0_t8_h319.jpg` 640 × 319 (R3 ให้ ALERT แต่ R4 ให้ INVALID) | `INVALID` |
| ★ TC-MOCK-1 | H | FR-06 | `photo.jpg` 640 × 640 (ชื่อไม่ตรงรูปแบบ) | `OK` จากค่าตั้งต้น `c5_b0_t0` · กล่องรายละเอียดขึ้นคำเตือนและไม่วาดกรอบ |
| TC-ZERO-1 | M | BR-R2 | `c0_b0_t0.jpg` (T = 0: R2 ใช้เมื่อ T ≥ 1 เท่านั้น) | `OK` ไม่หารด้วย 0 |

### 3.2 การส่งชุด G1 · G2 · G3 และปริมาณงาน (`02-batch.spec.mjs`)

ชุดที่ถูกปฏิเสธต้องตอบ HTTP 400 · `submit-error` ไม่ว่าง · หน้า `/results` มี 0 แถว (ไม่บันทึกแม้แต่ไฟล์ที่ถูก) · ชุดที่รับต้องตอบ 201 และมีแถวครบ

| รหัส | ระดับ | ครอบคลุม | ข้อมูลเข้า | ผลที่คาด |
|---|---|---|---|---|
| TC-G1-1 | H | BR-G1 · FR-03 | กดส่งโดยไม่เลือกไฟล์ (0 ภาพ) | 400 · `submit-error` · 0 แถว |
| TC-G1-2 | H | BR-G1 · FR-02 · FR-04 | 30 ภาพ (เท่ากับเส้น) | 201 · 30 แถว |
| TC-G1-3 | H | BR-G1 · FR-03 | 31 ภาพ | 400 · 0 แถว |
| TC-G2-1 | H | BR-G2 | JPG 5,242,879 ไบต์ | 201 · `OK` |
| TC-G2-2 | H | BR-G2 | JPG 5,242,880 ไบต์ (เท่ากับเส้น) | 201 · `OK` |
| TC-G2-3 | H | BR-G2 · FR-03 | JPG ปกติ + JPG 5,242,881 ไบต์ ในชุดเดียว | 400 · 0 แถว (ทั้งชุด) |
| TC-G2-4 | H | BR-G2 · FR-03 | PNG + GIF ในชุดเดียว แล้วส่ง PNG อย่างเดียว | ชุดแรก 400 · 0 แถว · PNG อย่างเดียว 201 |
| TC-G3-1 | H | BR-G3 · FR-02 | ชุดด่วน 4 ภาพ | 201 · `data-urgent=true` |
| TC-G3-2 | H | BR-G3 | ชุดด่วน 5 ภาพ (เท่ากับเส้น) | 201 · `data-urgent=true` |
| TC-G3-3 | H | BR-G3 · FR-03 | ชุดด่วน 6 ภาพ | 400 · 0 แถว |
| TC-PERF-1 | M | NFR-07 | ชุด 30 ภาพ `c15_b0_t0` | ทุกแถวมีสถานะสุดท้ายภายใน 60 วินาที |

### 3.3 การจ่ายงาน G4 · ลองซ้ำ G5 · คิวเต็ม G6 (`03-dispatch.spec.mjs`)

| รหัส | ระดับ | ครอบคลุม | ขั้นตอน / ข้อมูลเข้า | ผลที่คาด |
|---|---|---|---|---|
| TC-G4-1 | H | BR-G4 · FR-05 | หยุด Dispatcher → ส่งปกติ 10 · ด่วน 5 + 5 → ปล่อย | ลำดับตาม `data-seq` = `UUUUNUUUUNUUNNNNNNNN` · ไม่มีด่วน 5 ติดกันขณะที่มีปกติรอ |
| TC-G4-2 | M | BR-G4 | หยุด → ส่งด่วน 5 + 5 ไม่มีปกติ → ปล่อย | `UUUUUUUUUU` (ด่วนติดกันเกิน 4 ได้เมื่อไม่มีปกติรอ) |
| TC-G5-1 | H | BR-G5 · FR-05 | `c3_b0_t0_fail2.jpg` (mock ตอบ 500 ใน 2 ครั้งแรก) + `c5_b0_t0.jpg` | `OK` · `data-attempts=3` · อีกภาพ `OK` |
| TC-G5-2 | H | BR-G5 | `c3_b0_t0_poison.jpg` (500 ทุกครั้ง) + `c5_b0_t0.jpg` | `ERROR` · `data-attempts=3` และยังเป็น 3 หลังรอ 3 วินาที (ไม่มีครั้งที่ 4) · อีกภาพ `OK` |
| TC-G6-1 | H | BR-G6 · FR-03 | หยุด → สร้างปกติค้าง P = 180 + 19 → ส่ง 1 ภาพ (199 + 1 = 200) | ชุด 199 และชุดที่ทำให้ P + n = 200 ได้ 201 |
| TC-G6-2 | H | BR-G6 | P = 200 → ส่งปกติ 1 ภาพ (P + n = 201) | 429 · `Retry-After: 60` · `submit-error` |
| TC-G6-3 | H | BR-G6 | P = 200 → ส่งชุดด่วน 1 ภาพ | 201 (ด่วนไม่นับและไม่ถูกปฏิเสธ) |

### 3.4 แก้สถานะ G8 (`04-override.spec.mjs`)

| รหัส | ระดับ | ครอบคลุม | ขั้นตอน / ข้อมูลเข้า | ผลที่คาด |
|---|---|---|---|---|
| TC-G8-1 | H | BR-G8 · FR-09 | `reviewer1` แก้ `OK` → `WARN` เหตุผล 9 ตัวอักษร (หลังตัดช่องว่างหัวท้าย) | ปฏิเสธ · `override-error` · สถานะยัง `OK` |
| TC-G8-2 | H | BR-G8 · FR-09 · NFR-09 | เหตุผล 10 ตัวอักษร (เท่ากับเส้น) | รับ · `data-status=WARN` · `data-original-status=OK` · มีผู้แก้และเวลา |
| TC-G8-3 | M | BR-G8 | เหตุผล 11 ตัวอักษร | รับ |
| TC-G8-4 | H | BR-G8 · BR-G12 | `staff1` เปิด `/results` และเรียก API แก้ผลตรง | ไม่มีปุ่ม `override-open` · API ตอบ 403 |

### 3.5 รายงานประจำวัน G9 · G10 · G11 (`05-report.spec.mjs`)

ขั้นตอน: `staff1` ส่งภาพให้ได้สถานะตามที่ต้องการวันนี้ (`c5_b0_t0` = OK · `c16_b0_t0` = WARN · 640 × 319 = INVALID) → `reviewer1` เปิด `/report` ดูแถว `report-row` ของ U1

| รหัส | ระดับ | ครอบคลุม | ข้อมูลเข้า | ผลที่คาด |
|---|---|---|---|---|
| TC-G9-1 | H | BR-G9 · FR-10 | OK 2 · WARN 1 · INVALID 1 | `data-ok-rate=66.7` (ไม่นับ INVALID) · total 4 |
| TC-G9-2 | H | BR-G9 | OK 7 · WARN 3 | `70.0` |
| TC-G9-3 | H | BR-G9 | ไม่มีรายการ | `NA` ทั้ง U1 และ U2 |
| TC-G9-4 | H | BR-G9 · BR-G8 | OK 7 · WARN 3 แล้วแก้ OK 1 รายการเป็น WARN | `70.0` → `60.0` (ใช้สถานะหลังแก้) |
| TC-G10-1 | H | BR-G10 | OK 51 · WARN 22 (69.86) | `69.9` · `data-alert=red` |
| TC-G10-2 | H | BR-G10 | OK 7 · WARN 3 | `70.0` · ไม่แดง (เท่ากับเส้น) |
| TC-G10-3 | H | BR-G10 | OK 54 · WARN 23 (70.13) | `70.1` · ไม่แดง |
| TC-G11-1 | M | BR-G11 · FR-11 | กด `report-export-csv` | หัวคอลัมน์ `date,unit,total,ok,warn,alert,invalid,error,ok_rate` · ตัวเลขตรงกับ `report-row` |

### 3.6 สิทธิ์ G12 (`06-access.spec.mjs`)

| รหัส | ระดับ | ครอบคลุม | ขั้นตอน | ผลที่คาด |
|---|---|---|---|---|
| TC-G12-1 | H | BR-G12 · FR-08 | `staff1` ส่ง 1 ภาพ · `staff2` ส่ง 1 ภาพ · `staff2` เปิด `/results` | เห็นเฉพาะแถว U2 |
| TC-G12-2 | H | BR-G12 | `admin1` เปิด `/submit` `/results` และเรียก API แก้ผล | ถูกพากลับหรือได้ 403 ทุกทาง |
| TC-G12-3 | H | BR-G12 | `staff1` เปิด `/telemetry` `/report` | ถูกพากลับหรือได้ 403 |
| TC-G12-4 | H | BR-G12 · FR-10 | `reviewer1` เปิด `/results` และ `/report` | เห็นทั้ง U1 และ U2 · เปิดรายงานได้ |

### 3.7 เข้าระบบ หน้าผล telemetry API ทดสอบ Failover (`00-auth.spec.mjs` · `07-system.spec.mjs`)

| รหัส | ระดับ | ครอบคลุม | ขั้นตอน | ผลที่คาด |
|---|---|---|---|---|
| TC-LOGIN-1 | H | FR-01 | เข้าระบบทั้ง 4 บัญชี | เข้าได้และไปหน้าแรกตามบทบาท |
| TC-LOGIN-2 | H | FR-01 | รหัสผ่านผิด | `login-error` · ยังอยู่หน้า `/login` |
| TC-STAMP-1 | M | FR-13 | เปิดทุกหน้า | `build-stamp` มี `hw-77a-x7du74` · `AI_MODE=mock` · commit · เวลา UTC |
| TC-RES-1 | H | FR-08 · FR-05 · NFR-09 | ส่ง 2 ชุดตามลำดับ | ชุดใหม่อยู่บน · แถวมี `data-unit` `data-urgent` `data-seq` `data-attempts` `data-request-id` (32 hex) `data-upstream` · `request_id` เดียวกันพบใน `nginx_access.log` |
| TC-DET-1 | M | FR-17 · FR-06 · FR-07 | กด "ดู" ที่ `c9_b0_t7.jpg` | ภาพ · จำนวน 9 / 0 / 7 · กรอบ car 9 truck 7 · เหตุผล R1 และ R2 → `WARN` |
| TC-TEL-1 | M | FR-12 · FR-16 | ส่ง 30 ภาพ · `admin1` เปิด `/telemetry` | `upstream-row` มีงานทั้ง 2 upstream · log มีทั้งพอร์ต 8101 และ 8201 |
| TC-TEL-2 | M | FR-12 · BR-G6 | หยุด Dispatcher · ส่งปกติ 10 + ด่วน 2 | `telemetry-pending` = 10 (นับเฉพาะปกติ) |
| TC-API-1 | H | FR-14 · NFR-08 | เรียก API ทดสอบไม่มี key และ key ผิด แล้ว key ถูก | ไม่มี/ผิด ≠ 200 · ถูก = 200 |
| TC-FO-1 | H | FR-16 · NFR-05 (โหมดจำลอง) | `docker compose stop mock-ai-1` → รอ 10 วินาที → ส่ง 20 ภาพ → start กลับ | 20 แถวไม่มี `ERROR` (NGINX ส่งต่อไป `mock-ai-0`) |

### 3.8 นอกชุดหลัก: เดโม่โหมด GPU บนเครื่อง

| รหัส | ครอบคลุม | ขั้นตอน | ผลที่คาด |
|---|---|---|---|
| TC-REAL-1 | FR-16 · FR-17 | เปิดเว็บด้วย `docker-compose.gpu-demo.yml` + `run_local.sh` แล้ว `REAL=1 npx playwright test` · ส่งภาพถนนจริง 3 ภาพ | จำนวนบนเว็บเท่ากับที่ model server ตอบเมื่อเรียกตรง · กรอบเท่าจำนวนที่นับ |

ไม่นับใน 61 ข้อและไม่อยู่ใน Exit Criteria เพราะต้องมีโมเดลจริง

### 3.9 นอกชุดหลัก: โหมดบั๊ก `BUG_MODE=1` (ระยะ D5)

| รหัส | ครอบคลุม | ขั้นตอน | ผลที่คาด |
|---|---|---|---|
| TC-BUG-1 | FR-15 · V17 | เปิดเว็บด้วย `BUG_MODE=1` (ไฟล์อื่นเหมือนเดิม) → `GET /api/health` = 200 → รันชุด 3.1 · 3.2 · 3.3 ทั้งชุด (กติกา R1–R4 · G3–G6) โดยผู้ทดสอบยังไม่เปิดดู `BUGS-SECRET.md` → จัดกลุ่ม TC ที่ไม่ผ่านตามกติกา → เปิดเว็บกลับเป็น `BUG_MODE=0` แล้วรันชุดเดิม | **กติกาที่มี TC ไม่ผ่าน ≥ 3 กติกา** (นับต่อกติกา ไม่นับต่อ TC) ในกลุ่ม R1–R4 · G3–G6 · และเมื่อกลับเป็น `BUG_MODE=0` ชุดเดิม**ผ่านครบ** (บั๊กมาจาก `BUG_MODE` เท่านั้น) · บันทึกผลและ GIF ใน [BUG-HUNT.md](BUG-HUNT.md) · `test/evidence/bughunt/` |

ไม่นับใน 61 ข้อ เพราะต้องเปิดเว็บด้วย env อีกชุด · ผลตัดสินด้วยเกณฑ์ตัวเลขในช่อง "ผลที่คาด" ของแถวนี้ (≥ 3 กติกา และ `BUG_MODE=0` ผ่าน 100 %)

## 4. Traceability

### 4.1 FR → Test Case

| FR | Test Case |
|---|---|
| FR-01 | TC-LOGIN-1 · TC-LOGIN-2 |
| FR-02 | TC-G1-2 · TC-G3-1 · TC-G3-2 |
| FR-03 | TC-G1-1 · TC-G1-3 · TC-G2-3 · TC-G2-4 · TC-G3-3 · TC-G6-2 |
| FR-04 | TC-G1-2 · TC-R4-1 · TC-R4-2 · TC-R4-3 · TC-RES-1 |
| FR-05 | TC-G4-1 · TC-G5-1 · TC-RES-1 |
| FR-06 | TC-MOCK-1 · TC-DET-1 · TC-R1-1 … TC-R3-3 |
| FR-07 | TC-R1-1 … TC-R4-3 · TC-PRI-1 · TC-ZERO-1 · TC-DET-1 |
| FR-08 | TC-RES-1 · TC-G12-1 · TC-G12-4 |
| FR-09 | TC-G8-1 · TC-G8-2 · TC-G8-3 |
| FR-10 | TC-G9-1 … TC-G9-4 · TC-G10-1 … TC-G10-3 · TC-G12-4 |
| FR-11 | TC-G11-1 |
| FR-12 | TC-TEL-1 · TC-TEL-2 |
| FR-13 | TC-STAMP-1 |
| FR-14 | TC-API-1 |
| FR-15 | **TC-BUG-1** (`BUG_MODE=1` → กติกาไม่ผ่าน ≥ 3 · ข้อ 3.9) · `BUG_MODE=0`: ทุก TC ในข้อ 3.1 · 3.2 · 3.3 · 3.5 ต้องผ่าน |
| FR-16 | TC-TEL-1 · TC-FO-1 · TC-REAL-1 (โหมด GPU จริงวัดในระยะ C) |
| FR-17 | TC-DET-1 · TC-MOCK-1 · TC-REAL-1 |

### 4.2 BR → Test Case

| BR | ค่าขอบ | Test Case |
|---|---|---|
| BR-G1 | 0 · 30 · 31 | TC-G1-1 · TC-G1-2 · TC-G1-3 (และ 30 ภาพใน TC-PERF-1 · TC-TEL-1) |
| BR-G2 | 5,242,879 · 5,242,880 · 5,242,881 · GIF | TC-G2-1 · TC-G2-2 · TC-G2-3 · TC-G2-4 |
| BR-G3 | 4 · 5 · 6 | TC-G3-1 · TC-G3-2 · TC-G3-3 |
| BR-G4 | ด่วน 4 ติดกัน → ปกติ · ไม่มีปกติรอ | TC-G4-1 · TC-G4-2 |
| BR-G5 | ล้ม 2 สำเร็จครั้งที่ 3 · ล้ม 3 | TC-G5-1 · TC-G5-2 |
| BR-G6 | 199 · 200 · 201 · ด่วนไม่นับ | TC-G6-1 · TC-G6-2 · TC-G6-3 · TC-TEL-2 |
| BR-G7 | INVALID > ALERT | TC-PRI-1 · TC-R3-1 |
| BR-G8 | 9 · 10 · 11 ตัวอักษร · เฉพาะผู้ตรวจทาน | TC-G8-1 · TC-G8-2 · TC-G8-3 · TC-G8-4 · TC-G9-4 |
| BR-G9 | 66.7 · 70.0 · NA · หลังแก้ | TC-G9-1 · TC-G9-2 · TC-G9-3 · TC-G9-4 |
| BR-G10 | 69.9 · 70.0 · 70.1 | TC-G10-1 · TC-G10-2 · TC-G10-3 |
| BR-G11 | ลำดับคอลัมน์ | TC-G11-1 |
| BR-G12 | staff · reviewer · admin | TC-G12-1 · TC-G12-2 · TC-G12-3 · TC-G12-4 · TC-G8-4 |
| BR-R1a | 15 · 16 · 17 | TC-R1-1 · TC-R1-2 · TC-R1-3 |
| BR-R1b | 30 · 31 · 32 | TC-R1-4 · TC-R1-5 · TC-R1-6 |
| BR-R2 | 30 % · 40 % · 50 % · T = 0 | TC-R2-1 · TC-R2-2 · TC-R2-3 · TC-ZERO-1 |
| BR-R3 | 7 · 8 · 9 | TC-R3-1 · TC-R3-2 · TC-R3-3 |
| BR-R4 | 319 · 320 · 321 | TC-R4-1 · TC-R4-2 · TC-R4-3 · TC-PRI-1 |

ทุก FR (17 ข้อ) และทุก BR (17 ข้อ) มี Test Case อย่างน้อย 1 ข้อ

### 4.3 NFR

| NFR | วัดที่ |
|---|---|
| NFR-05 Failover | TC-FO-1 (โหมดจำลอง) · `failover_timeline.json` (โหมด GPU ระยะ C) |
| NFR-06 เปิดระบบได้ | `globalSetup` ต้องได้ `/api/health` = 200 ก่อนเริ่ม · smoke.sh |
| NFR-07 ปริมาณงาน | TC-PERF-1 |
| NFR-08 ความปลอดภัย | TC-API-1 · NGINX ตอบ 401 เมื่อไม่มี Bearer key (smoke.sh) · `git grep` ไม่พบ key ก่อน commit |
| NFR-09 ตรวจสอบย้อนหลัง | TC-RES-1 · TC-G8-2 |
| NFR-01–04 · NFR-10 | ระยะ M3 / C (`summary.json` · `predictions.jsonl` · `train-log.csv`) ไม่อยู่ในแผนนี้ |

## 5. เกณฑ์เริ่มและเกณฑ์จบ

### Entry Criteria

1. `docker compose up -d --build` แล้ว `GET /api/health` ตอบ 200 ภายใน 600 วินาที
2. `hw/app/smoke.sh` ผ่านทุกข้อ (FAIL = 0)
3. `make_fixtures.py` สร้างไฟล์ครบ และไฟล์ G2 มีขนาด 5,242,879 / 5,242,880 / 5,242,881 ไบต์พอดี

### Exit Criteria (ใช้ตัดสินใน [TEST-REPORT.md](TEST-REPORT.md) ข้อ 2)

| # | เกณฑ์ | ต้องได้ |
|---|---|---|
| E1 | Test Case ที่ผ่าน ÷ ทั้งหมด (61 ข้อ) | **= 100 %** |
| E2 | Test Case ขั้นต่ำของไฟล์โจทย์ที่ผ่าน | **= 17 / 17** |
| E3 | Test Case ที่มี GIF ใน `hw/evidence/gif/` | **= 61 / 61** |
| E4 | GIF ที่ ≤ 3 MB และ ≤ 20 วินาที | **= 100 %** |
| E5 | ข้อที่ไม่ผ่านและยังไม่จัดสาเหตุ (เว็บผิด / แผนผิด / สคริปต์ผิด) | **= 0** |

ไม่ผ่านข้อใดข้อหนึ่ง = ยังส่งมอบไม่ได้ · ข้อที่ไม่ผ่านต้องจัดสาเหตุ แก้ แล้วรันทั้งชุดใหม่ (ไม่รันเฉพาะข้อ)

## 6. ความเสี่ยงและการรับมือ

| ความเสี่ยง | ผลกระทบ | การรับมือ |
|---|---|---|
| Test Case ใช้ฐานข้อมูลร่วมกัน | ผลข้อหนึ่งรั่วไปอีกข้อ | worker 1 ตัว · `reset` ต้นทุกข้อ · ห้ามใช้เว็บด้วยมือระหว่างรัน |
| คิวหยิบงานเร็วกว่าที่สคริปต์จัดลำดับทัน (G4 · G6 · TEL-2) | ลำดับไม่ตรงแบบสุ่ม | หยุด Dispatcher ด้วย `/api/test/dispatcher` ก่อนส่ง แล้วค่อยปล่อย |
| container `mock-ai` ถูกสร้างใหม่แล้ว IP เปลี่ยน | NGINX 502 ทุกคำขอ | template ใช้ `resolver 127.0.0.11` + `resolve` (บันทึกใน TEST-REPORT) |
| TC-FO-1 หยุด `mock-ai-1` | ถ้าสคริปต์ค้าง upstream จะหายไปทั้งชุด | สั่ง `start` ใน `finally` ทุกครั้ง |
| ข้อมูลกรอบมาช้ากว่ารูป | คำบรรยาย GIF ผิด | รอบรรทัด `กรอบ n` ก่อนนับ (บันทึกใน TEST-REPORT) |
| ไม่มี dataset ในเครื่อง | ภาพจริงหายไป | `make_fixtures.py` กลับไปใช้ภาพวาด ผลของ mock ไม่เปลี่ยนเพราะมาจากชื่อไฟล์ |
