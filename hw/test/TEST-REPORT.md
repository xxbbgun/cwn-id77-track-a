# TEST-REPORT · RoadCount (Track A ข้อ 1)

> ไฟล์นี้สร้างจากผลรันจริงด้วย `cd hw/test/e2e && npx playwright test && npm run report` · อย่าแก้ตัวเลขด้วยมือ

## 1. สรุป

- รันเมื่อ **2026-12-18 19:56** (เวลาไทย) กับเว็บโหมดจำลอง `AI_MODE=mock` ที่ `http://127.0.0.1:3430` · ป้ายเครื่อง `hw-77a-x7du74`
- **ผ่าน 61/61 Test Case** · ไม่ผ่าน 0 · ใช้เวลารวม 5.3 นาที (worker 1 ตัว เพราะใช้ฐานข้อมูลร่วมกัน)
- Test Case ขั้นต่ำของไฟล์โจทย์ (★) ผ่าน 17/17
- GIF ครบ 61/61 ข้อใน [`hw/evidence/gif/`](../evidence/gif/) · ใหญ่สุด 1,619,770 ไบต์ · ยาวสุด 18.3 วินาที
- **ผลตาม Exit Criteria: ผ่านทุกข้อ** (ตารางในข้อ 2)

## 2. Exit Criteria

เกณฑ์ E1–E5 ตาม [TEST-PLAN.md](TEST-PLAN.md) ข้อ 5

| เกณฑ์ | ต้องได้ | ได้จริง | ผล |
|---|---|---|---|
| E1 · Test Case ที่ผ่าน / ทั้งหมด | = 100 % | 61/61 = 100.0 % | ✅ ผ่าน |
| E2 · Test Case ขั้นต่ำของไฟล์โจทย์ที่ผ่าน | = 17/17 | 17/17 | ✅ ผ่าน |
| E3 · Test Case ที่มี GIF | = 100 % | 61/61 | ✅ ผ่าน |
| E4 · GIF ที่อยู่ในเพดาน (≤ 3 MB และ ≤ 20 วินาที) | = 100 % | 61/61 | ✅ ผ่าน |
| E5 · ข้อที่ไม่ผ่านและยังไม่จัดสาเหตุ (เว็บผิด / แผนผิด / สคริปต์ผิด) | = 0 | 0 | ✅ ผ่าน |

## 3. สภาพแวดล้อมและข้อมูลทดสอบ

- เว็บ: `docker compose up -d` ใน `hw/app` (web · db · nginx · mock-ai-0 · mock-ai-1) ตาม `.env.example` · `ENABLE_TEST_API=1` · `BUG_MODE=0` · `MOCK_DELAY_MS=200`
- Playwright 1.66.1 · Chromium · 1280 × 720 · `th-TH` · `Asia/Bangkok` · ทุกข้อเริ่มจาก `POST /api/test/reset` แล้วเข้าระบบผ่านหน้า `/login`
- ภาพทดสอบสร้างใหม่ทุกรอบโดย `hw/test/fixtures/make_fixtures.py` ([TEST-DATA.md](../docs/TEST-DATA.md)): ชื่อไฟล์ที่ dataset มีจำนวนป้ายตรง ใช้ภาพถนนจริง (สุ่มด้วย seed ตายตัว) พร้อมกรอบจากป้าย · จำนวนที่ dataset ไม่มี ใช้ภาพถนนวาด
- GIF: `gif-reporter.mjs` แปลงวิดีโอของแต่ละข้อเป็น GIF 10 fps กว้าง 960 px เก็บ 20 วินาทีสุดท้าย · แถบเขียวด้านบนบอกรหัส Test Case สิ่งที่คาด และสิ่งที่หน้าเว็บแสดง

## 4. ผลรายข้อ

★ = Test Case ขั้นต่ำของไฟล์โจทย์

### เข้าระบบและป้ายเครื่อง (`00-auth.spec.mjs`)

| Test Case | สิ่งที่ตรวจ | ผล | เวลา (วินาที) | GIF |
|---|---|---|---|---|
| TC-LOGIN-1 | all 4 test accounts log in and land on their home page | ✅ ผ่าน | 7.4 | [TC-LOGIN-1.gif](../evidence/gif/TC-LOGIN-1.gif) 0.75 MB · 8.8 s |
| TC-LOGIN-2 | wrong password is refused with login-error | ✅ ผ่าน | 2.0 | [TC-LOGIN-2.gif](../evidence/gif/TC-LOGIN-2.gif) 0.19 MB · 3.4 s |
| TC-STAMP-1 | build-stamp shows STUDENT_TAG, AI_MODE, commit and UTC time on every page | ✅ ผ่าน | 2.0 | [TC-STAMP-1.gif](../evidence/gif/TC-STAMP-1.gif) 0.20 MB · 3.6 s |

### กติกา R1–R4 · ลำดับความสำคัญ G7 · รูปแบบจำลอง (`01-rules.spec.mjs`)

| Test Case | สิ่งที่ตรวจ | ผล | เวลา (วินาที) | GIF |
|---|---|---|---|---|
| ★ TC-R1-1 | R1 T = 15 (below the line 16) -> OK | ✅ ผ่าน | 5.1 | [TC-R1-1.gif](../evidence/gif/TC-R1-1.gif) 0.69 MB · 6.7 s |
| ★ TC-R1-2 | R1 T = 16 (on the line) -> WARN | ✅ ผ่าน | 5.0 | [TC-R1-2.gif](../evidence/gif/TC-R1-2.gif) 0.72 MB · 6.1 s |
| ★ TC-R1-3 | R1 T = 17 (above) -> WARN | ✅ ผ่าน | 5.0 | [TC-R1-3.gif](../evidence/gif/TC-R1-3.gif) 0.78 MB · 6.7 s |
| ★ TC-R1-4 | R1 T = 30 (below the line 31) -> WARN | ✅ ผ่าน | 5.0 | [TC-R1-4.gif](../evidence/gif/TC-R1-4.gif) 0.74 MB · 6.6 s |
| ★ TC-R1-5 | R1 T = 31 (on the line) -> ALERT | ✅ ผ่าน | 5.0 | [TC-R1-5.gif](../evidence/gif/TC-R1-5.gif) 0.73 MB · 6.1 s |
| ★ TC-R1-6 | R1 T = 32 (above) -> ALERT | ✅ ผ่าน | 5.0 | [TC-R1-6.gif](../evidence/gif/TC-R1-6.gif) 0.73 MB · 6.1 s |
| ★ TC-R2-1 | R2 H/T = 30 % -> OK | ✅ ผ่าน | 5.0 | [TC-R2-1.gif](../evidence/gif/TC-R2-1.gif) 0.71 MB · 6.6 s |
| ★ TC-R2-2 | R2 H/T = 40 % exactly (no upgrade) -> OK | ✅ ผ่าน | 5.0 | [TC-R2-2.gif](../evidence/gif/TC-R2-2.gif) 0.67 MB · 6.2 s |
| ★ TC-R2-3 | R2 H/T = 50 % -> WARN | ✅ ผ่าน | 5.0 | [TC-R2-3.gif](../evidence/gif/TC-R2-3.gif) 0.69 MB · 6.2 s |
| ★ TC-R3-1 | R3 truck = 7 -> WARN | ✅ ผ่าน | 5.0 | [TC-R3-1.gif](../evidence/gif/TC-R3-1.gif) 0.79 MB · 6.6 s |
| ★ TC-R3-2 | R3 truck = 8 -> ALERT | ✅ ผ่าน | 5.0 | [TC-R3-2.gif](../evidence/gif/TC-R3-2.gif) 0.82 MB · 6.6 s |
| ★ TC-R3-3 | R3 truck = 9 -> ALERT | ✅ ผ่าน | 5.0 | [TC-R3-3.gif](../evidence/gif/TC-R3-3.gif) 0.79 MB · 6.6 s |
| ★ TC-R4-1 | R4 short side 319 px -> INVALID | ✅ ผ่าน | 5.1 | [TC-R4-1.gif](../evidence/gif/TC-R4-1.gif) 0.70 MB · 6.2 s |
| ★ TC-R4-2 | R4 short side 320 px -> OK | ✅ ผ่าน | 5.0 | [TC-R4-2.gif](../evidence/gif/TC-R4-2.gif) 0.66 MB · 6.1 s |
| ★ TC-R4-3 | R4 short side 321 px -> OK | ✅ ผ่าน | 5.0 | [TC-R4-3.gif](../evidence/gif/TC-R4-3.gif) 0.69 MB · 6.1 s |
| ★ TC-PRI-1 | G7 640x319 c2_b0_t8: INVALID beats ALERT -> INVALID | ✅ ผ่าน | 5.1 | [TC-PRI-1.gif](../evidence/gif/TC-PRI-1.gif) 0.83 MB · 6.7 s |
| ★ TC-MOCK-1 | name outside the pattern -> c5_b0_t0 -> OK | ✅ ผ่าน | 5.0 | [TC-MOCK-1.gif](../evidence/gif/TC-MOCK-1.gif) 0.83 MB · 6.6 s |
| TC-ZERO-1 | T = 0: R2 needs T >= 1 -> OK | ✅ ผ่าน | 5.0 | [TC-ZERO-1.gif](../evidence/gif/TC-ZERO-1.gif) 0.77 MB · 6.6 s |

### ชุดภาพ G1 · G2 · G3 · ความเร็ว (`02-batch.spec.mjs`)

| Test Case | สิ่งที่ตรวจ | ผล | เวลา (วินาที) | GIF |
|---|---|---|---|---|
| TC-G1-1 | batch of 0 images is refused | ✅ ผ่าน | 2.1 | [TC-G1-1.gif](../evidence/gif/TC-G1-1.gif) 0.31 MB · 3.6 s |
| TC-G1-2 | batch of 30 images is accepted (30 rows) | ✅ ผ่าน | 8.7 | [TC-G1-2.gif](../evidence/gif/TC-G1-2.gif) 1.29 MB · 10.2 s |
| TC-G1-3 | batch of 31 images is refused as a whole | ✅ ผ่าน | 6.6 | [TC-G1-3.gif](../evidence/gif/TC-G1-3.gif) 0.56 MB · 8.2 s |
| TC-G2-1 | image of 5,242,879 bytes is accepted | ✅ ผ่าน | 8.3 | [TC-G2-1.gif](../evidence/gif/TC-G2-1.gif) 0.87 MB · 9.8 s |
| TC-G2-2 | image of exactly 5,242,880 bytes is accepted | ✅ ผ่าน | 8.4 | [TC-G2-2.gif](../evidence/gif/TC-G2-2.gif) 0.85 MB · 9.8 s |
| TC-G2-3 | image of 5,242,881 bytes rejects the whole batch | ✅ ผ่าน | 6.8 | [TC-G2-3.gif](../evidence/gif/TC-G2-3.gif) 0.64 MB · 8.3 s |
| TC-G2-4 | a GIF in the batch rejects the whole batch (PNG alone is fine) | ✅ ผ่าน | 16.0 | [TC-G2-4.gif](../evidence/gif/TC-G2-4.gif) 1.50 MB · 17.7 s |
| TC-G3-1 | urgent batch of 4 is accepted | ✅ ผ่าน | 8.3 | [TC-G3-1.gif](../evidence/gif/TC-G3-1.gif) 1.15 MB · 9.8 s |
| TC-G3-2 | urgent batch of 5 is accepted with data-urgent=true | ✅ ผ่าน | 8.3 | [TC-G3-2.gif](../evidence/gif/TC-G3-2.gif) 1.09 MB · 9.8 s |
| TC-G3-3 | urgent batch of 6 is refused as a whole | ✅ ผ่าน | 6.7 | [TC-G3-3.gif](../evidence/gif/TC-G3-3.gif) 0.58 MB · 8.3 s |
| TC-PERF-1 | a batch of 30 reaches a final status within 60 s | ✅ ผ่าน | 8.7 | [TC-PERF-1.gif](../evidence/gif/TC-PERF-1.gif) 1.54 MB · 10.2 s |

### การจ่ายงาน G4 · ลองซ้ำ G5 · คิวเต็ม G6 (`03-dispatch.spec.mjs`)

| Test Case | สิ่งที่ตรวจ | ผล | เวลา (วินาที) | GIF |
|---|---|---|---|---|
| TC-G4-1 | urgent first, at most 4 urgent in a row while normal items wait | ✅ ผ่าน | 3.5 | [TC-G4-1.gif](../evidence/gif/TC-G4-1.gif) 0.70 MB · 5.0 s |
| TC-G4-2 | with no normal item waiting, urgent items may run more than 4 in a row | ✅ ผ่าน | 3.2 | [TC-G4-2.gif](../evidence/gif/TC-G4-2.gif) 0.69 MB · 4.7 s |
| TC-G5-1 | fail2 fails twice then succeeds: normal result, data-attempts=3 | ✅ ผ่าน | 6.2 | [TC-G5-1.gif](../evidence/gif/TC-G5-1.gif) 0.80 MB · 7.6 s |
| TC-G5-2 | poison fails 3 times: ERROR, data-attempts=3, no 4th attempt | ✅ ผ่าน | 9.3 | [TC-G5-2.gif](../evidence/gif/TC-G5-2.gif) 0.98 MB · 10.8 s |
| TC-G6-1 | P + n = 199 and P + n = 200 are accepted | ✅ ผ่าน | 2.5 | [TC-G6-1.gif](../evidence/gif/TC-G6-1.gif) 0.54 MB · 3.9 s |
| TC-G6-2 | P + n = 201 is refused with HTTP 429 and Retry-After: 60 | ✅ ผ่าน | 2.3 | [TC-G6-2.gif](../evidence/gif/TC-G6-2.gif) 0.36 MB · 3.8 s |
| TC-G6-3 | urgent batch is still accepted when the normal queue is full | ✅ ผ่าน | 2.5 | [TC-G6-3.gif](../evidence/gif/TC-G6-3.gif) 0.52 MB · 4.0 s |

### แก้สถานะ G8 (`04-override.spec.mjs`)

| Test Case | สิ่งที่ตรวจ | ผล | เวลา (วินาที) | GIF |
|---|---|---|---|---|
| TC-G8-1 | reason of 9 characters (after trimming) is refused | ✅ ผ่าน | 7.4 | [TC-G8-1.gif](../evidence/gif/TC-G8-1.gif) 0.92 MB · 9.0 s |
| TC-G8-2 | reason of 10 characters is accepted, original status kept | ✅ ผ่าน | 5.8 | [TC-G8-2.gif](../evidence/gif/TC-G8-2.gif) 0.90 MB · 7.4 s |
| TC-G8-3 | reason of 11 characters is accepted | ✅ ผ่าน | 5.8 | [TC-G8-3.gif](../evidence/gif/TC-G8-3.gif) 0.84 MB · 7.3 s |
| TC-G8-4 | staff1 sees no override button and the API refuses with 403 | ✅ ผ่าน | 6.6 | [TC-G8-4.gif](../evidence/gif/TC-G8-4.gif) 0.83 MB · 8.1 s |

### รายงานประจำวัน G9 · G10 · G11 (`05-report.spec.mjs`)

| Test Case | สิ่งที่ตรวจ | ผล | เวลา (วินาที) | GIF |
|---|---|---|---|---|
| TC-G9-1 | ok-rate excludes INVALID: OK 2 · WARN 1 · INVALID 1 -> 66.7 | ✅ ผ่าน | 2.6 | [TC-G9-1.gif](../evidence/gif/TC-G9-1.gif) 0.45 MB · 4.1 s |
| TC-G9-2 | OK 7 · WARN 3 -> 70.0 | ✅ ผ่าน | 3.2 | [TC-G9-2.gif](../evidence/gif/TC-G9-2.gif) 0.54 MB · 4.7 s |
| TC-G9-3 | no finished item -> NA | ✅ ผ่าน | 2.1 | [TC-G9-3.gif](../evidence/gif/TC-G9-3.gif) 0.38 MB · 3.6 s |
| TC-G9-4 | ok-rate uses the status after override: 7/10 -> 6/10 = 60.0 | ✅ ผ่าน | 3.2 | [TC-G9-4.gif](../evidence/gif/TC-G9-4.gif) 0.53 MB · 4.8 s |
| TC-G10-1 | OK 51 · WARN 22 = 69.9 -> red | ✅ ผ่าน | 6.7 | [TC-G10-1.gif](../evidence/gif/TC-G10-1.gif) 0.66 MB · 8.3 s |
| TC-G10-2 | OK 7 · WARN 3 = 70.0 -> not red | ✅ ผ่าน | 3.2 | [TC-G10-2.gif](../evidence/gif/TC-G10-2.gif) 0.52 MB · 4.8 s |
| TC-G10-3 | OK 54 · WARN 23 = 70.1 -> not red | ✅ ผ่าน | 6.8 | [TC-G10-3.gif](../evidence/gif/TC-G10-3.gif) 0.64 MB · 8.3 s |
| TC-G11-1 | CSV has the column order and the same numbers as report-row | ✅ ผ่าน | 2.6 | [TC-G11-1.gif](../evidence/gif/TC-G11-1.gif) 0.41 MB · 4.1 s |

### สิทธิ์การเห็นข้อมูล G12 (`06-access.spec.mjs`)

| Test Case | สิ่งที่ตรวจ | ผล | เวลา (วินาที) | GIF |
|---|---|---|---|---|
| TC-G12-1 | staff2 sees only U2 rows | ✅ ผ่าน | 2.6 | [TC-G12-1.gif](../evidence/gif/TC-G12-1.gif) 0.41 MB · 4.2 s |
| TC-G12-2 | admin1 cannot submit, see results or override | ✅ ผ่าน | 2.0 | [TC-G12-2.gif](../evidence/gif/TC-G12-2.gif) 0.40 MB · 3.2 s |
| TC-G12-3 | staff1 cannot open /telemetry or /report | ✅ ผ่าน | 2.0 | [TC-G12-3.gif](../evidence/gif/TC-G12-3.gif) 0.17 MB · 3.6 s |
| TC-G12-4 | reviewer1 sees every unit and opens the report | ✅ ผ่าน | 4.3 | [TC-G12-4.gif](../evidence/gif/TC-G12-4.gif) 0.63 MB · 6.0 s |

### หน้าผล · telemetry · test API · Failover (`07-system.spec.mjs`)

| Test Case | สิ่งที่ตรวจ | ผล | เวลา (วินาที) | GIF |
|---|---|---|---|---|
| TC-RES-1 | newest batch on top, row carries data-* attributes from the dispatcher | ✅ ผ่าน | 2.5 | [TC-RES-1.gif](../evidence/gif/TC-RES-1.gif) 0.41 MB · 4.1 s |
| TC-DET-1 | detail dialog shows the image, the 3 counts and the rule explanation | ✅ ผ่าน | 2.6 | [TC-DET-1.gif](../evidence/gif/TC-DET-1.gif) 0.84 MB · 4.0 s |
| TC-TEL-1 | 30 images spread over both upstreams (telemetry and NGINX log) | ✅ ผ่าน | 4.1 | [TC-TEL-1.gif](../evidence/gif/TC-TEL-1.gif) 0.54 MB · 5.2 s |
| TC-TEL-2 | telemetry-pending counts normal QUEUED + PROCESSING only | ✅ ผ่าน | 2.2 | [TC-TEL-2.gif](../evidence/gif/TC-TEL-2.gif) 0.36 MB · 3.8 s |
| TC-API-1 | test API needs X-Test-Key | ✅ ผ่าน | 1.9 | [TC-API-1.gif](../evidence/gif/TC-API-1.gif) 0.18 MB · 3.4 s |
| TC-FO-1 | mock-ai-1 stopped: 20 images still finish without ERROR (NGINX failover) | ✅ ผ่าน | 16.8 | [TC-FO-1.gif](../evidence/gif/TC-FO-1.gif) 0.57 MB · 18.3 s |

## 5. ข้อที่ไม่ผ่านและการจัดสาเหตุ

**รอบสุดท้ายผ่านทุกข้อ (61/61)** · ไม่มีข้อที่ต้องจัดสาเหตุ

### ความผิดพลาดที่พบระหว่างเขียนชุดทดสอบ (แก้แล้วทั้งหมด)

| วันที่ | Test Case | สาเหตุ | สิ่งที่เห็น | ต้นเหตุ | การแก้ |
|---|---|---|---|---|---|
| 2026-12-18 | TC-G4-1 | **สคริปต์ผิด** | ลำดับหน่วยที่สคริปต์คาดไม่ตรงกับหน้าเว็บ (หน้าเว็บได้ `UUUUNUUUUNUUNN…`) | สคริปต์เลือกตำแหน่งงานปกติชิ้นที่ 2 แทนชิ้นที่ 3 ตอนคำนวณลำดับที่คาด · เว็บจ่ายงานถูกตาม G4 | แก้ตัวคำนวณในสคริปต์ (หา index ของงานปกติชิ้นที่ 3) · รันซ้ำผ่าน |
| 2026-12-18 | ทุกข้อที่ส่งภาพ (รอบเดียว) | **เว็บผิด** | ทุกรายการจบที่ `ERROR` · `nginx_access.log` เป็น 502 ทั้งหมด | หลัง rebuild container `mock-ai-0/1` ได้ IP ใหม่ แต่ NGINX ยังส่งไป IP เดิมที่ resolve ตอนเริ่ม | `nginx/templates/default.conf.template` ใช้ `resolver 127.0.0.11` + `zone` + `resolve` ให้ NGINX ตามชื่อ service ใหม่เอง · รันซ้ำผ่าน 61/61 |
| 2026-12-18 | TC-G2-1 และข้อที่กดดูผล | **สคริปต์ผิด** | ผ่าน แต่คำบรรยายใน GIF เขียน `กรอบ 0` ขณะที่ภาพมี 4 กรอบ | สคริปต์นับกรอบทันทีที่รูปโหลดเสร็จ ก่อนข้อมูลกรอบจาก `GET /api/items/:id` มาถึง | รอบรรทัด `กรอบ n` ก่อน แล้วตรวจว่าจำนวนกรอบ = n = จำนวนในชื่อไฟล์ |
| 2026-12-18 | TC-G5-2 | **สคริปต์ผิด** | คาด 3 กรอบ ได้ 0 กรอบ | ตัวตรวจกรอบที่เพิ่มใหม่คาดจำนวนกรอบตามชื่อ `c3_b0_t0_poison` แต่รายการ `ERROR` ไม่มีผลนับจึงไม่มีกรอบ (เว็บถูก) | รายการที่ `data-status=ERROR` ต้องมี 0 กรอบ · รันซ้ำผ่าน |

รวม: เว็บผิด 1 · แผนผิด 0 · สคริปต์ผิด 3

## 6. เดโม่โหมด GPU บนเครื่อง (ไม่นับในชุดทดสอบ)

เว็บเปิดด้วย `docker-compose.gpu-demo.yml` ให้ dispatcher เรียกโมเดลจริง (`hw/app/ai/serve/run_local.sh` · โมเดลซ้อมจาก rehearsal) แทน mock-ai · รันด้วย `REAL=1 npx playwright test` · ตรวจว่าเว็บแสดงจำนวนเท่ากับที่ model server ตอบเมื่อเรียกตรง และวาดกรอบเท่าจำนวนที่นับ

| Test Case | ผล | GIF |
|---|---|---|
| TC-REAL-1 | ✅ ผ่าน | [TC-REAL-1.gif](../evidence/gif-gpu-demo/TC-REAL-1.gif) |

ผลนี้ยืนยันเส้นทางเว็บ → โมเดลจริง → กรอบบนหน้าเว็บ · ความแม่นของการนับวัดในระยะ M3/C2 ด้วยโมเดลที่เทรนบน GPU
