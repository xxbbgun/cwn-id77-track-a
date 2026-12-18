# Design · RoadCount (แทร็ก A ข้อ 1)

ผู้จัดทำ: กันติชา ศรีสุพรรณทอง · รหัสพนักงาน 33841 · เลขผู้สอบ 77
อ้างอิง: [REQUIREMENTS.md](REQUIREMENTS.md) · ป้ายเครื่อง `STUDENT_TAG = hw-77a-x7du74` (6 ตัวแรกของ nonce แทร็ก A)

## 1. สถาปัตยกรรม

```mermaid
flowchart LR
    subgraph LOCAL["เครื่องเรา · docker compose"]
        B["เบราว์เซอร์<br/>staff / reviewer / admin"]
        W["web · Next.js :3430<br/>หน้าเว็บ + API + กติกา R1–R4 G1–G12"]
        D["Dispatcher<br/>(process ใน web)"]
        DB[("db · PostgreSQL<br/>Outbox: items")]
        NM["nginx :8080<br/>least_conn + failover<br/>(โหมดจำลอง)"]
        M0["mock-ai-0 :8101"]
        M1["mock-ai-1 :8201"]
    end
    subgraph VAST["เครื่องเช่า Vast.ai · 1 เครื่อง 2 GPU · ป้าย hw-77a-x7du74"]
        NG["NGINX 127.0.0.1:8080<br/>least_conn + failover"]
        subgraph G0["กลุ่ม GPU 0 · CUDA_VISIBLE_DEVICES=0"]
            P01[":8101"] --- P02[":8102"]
        end
        subgraph G1["กลุ่ม GPU 1 · CUDA_VISIBLE_DEVICES=1"]
            P11[":8201"] --- P12[":8202"]
        end
        R["recorder.py → branch evidence-live"]
    end
    B -->|HTTP| W
    W <-->|SQL| DB
    D <-->|"FOR UPDATE SKIP LOCKED"| DB
    D -->|"AI_MODE=mock"| NM
    NM --> M0 & M1
    D -->|"AI_MODE=gpu · SSH tunnel :18080 → 127.0.0.1:8080"| NG
    NG --> P01 & P02 & P11 & P12
```

- **web**: Next.js (App Router) · หน้าเว็บ API และกติกาอยู่ใน service เดียว · โค้ดกติกา (`lib/rules.mjs`) ใช้ชุดเดียวกันทั้ง 2 โหมด
- **Dispatcher**: loop เบื้องหลังใน process ของ web · ส่งงานพร้อมกันได้ `DISPATCH_CONCURRENCY` คำขอ (ค่าเริ่มต้น 4) · เป็นฝ่ายเรียก NGINX เสมอ เพราะเครื่องเช่าเรียกกลับมาหาเครื่องเราไม่ได้
- **โหมด GPU**: เปิด SSH tunnel `ssh -N -L 18080:127.0.0.1:8080 root@<vast>` แล้วตั้ง `AI_MODE=gpu` · `AI_BASE_URL=http://host.docker.internal:18080` · `AI_API_KEY=<key>` ใน `.env` (ไม่ commit) · NGINX บนเครื่องเช่าจึง bind แค่ 127.0.0.1 ไม่เปิดพอร์ตสู่ภายนอก
- **Serving บน GPU**: FastAPI + Ultralytics · Micro-batching (`MAX_BATCH`, รอ 5 ms) · 1–4 process ต่อ GPU จำนวนเท่ากันทั้ง 2 ใบ · พอร์ต GPU 0 `8101–8104` · GPU 1 `8201–8204`

## 2. ER Diagram

```mermaid
erDiagram
    users ||--o{ batches : submits
    batches ||--|{ items : contains
    items ||--o{ overrides : "edited by reviewer"
    users ||--o{ overrides : makes

    users {
        int id PK
        text username UK
        text password_hash
        text role "staff | reviewer | admin"
        text unit "U1 | U2 | null"
    }
    batches {
        uuid id PK
        int user_id FK
        text unit
        bool urgent
        int n_items
        timestamptz created_at
    }
    items {
        bigint id PK "bigserial · ใช้เรียงลำดับรับ"
        uuid batch_id FK
        text unit
        bool urgent
        text filename "data-item"
        bytea image
        int width
        int height
        text status "QUEUED PROCESSING OK WARN ALERT INVALID ERROR"
        text computed_status "สถานะจากกติกา ก่อนแก้"
        int seq "data-seq · เลขหยิบครั้งแรก"
        int attempts "0-3"
        text upstream "X-Upstream"
        text request_id "X-Request-Id"
        jsonb answer "car bus truck"
        jsonb raw "boxes conf_threshold imgsz"
        text error
        timestamptz received_at
        timestamptz finished_at
    }
    overrides {
        bigint id PK
        bigint item_id FK
        int reviewer_id FK
        text old_status
        text new_status
        text reason
        timestamptz created_at
    }
    dispatcher_state {
        int id PK "แถวเดียว id=1"
        bool paused
        int urgent_streak "ด่วนที่หยิบติดกัน"
        int next_seq
    }
    upstream_stats {
        text upstream PK
        int ok_count "data-count"
        text last_result "ok | fail"
        timestamptz last_ok_at
    }
```

- `data-original-status` = `computed_status` (สถานะจากกติกาก่อนแก้ครั้งแรก) · `data-status` = `status` (สถานะหลังแก้)
- วันที่ของรายงาน = `received_at AT TIME ZONE 'Asia/Bangkok'`
- index: `items(status, urgent, received_at)` สำหรับการหยิบงาน · `items(unit, received_at)` สำหรับหน้าผลและรายงาน

## 3. Sequence Diagram (ส่ง 1 ชุดจนได้ผล)

```mermaid
sequenceDiagram
    actor U as staff1 (U1)
    participant W as web /api/batches
    participant DB as PostgreSQL
    participant D as Dispatcher
    participant N as NGINX least_conn
    participant G as upstream (mock-ai / GPU)
    U->>W: POST multipart: files[], urgent
    W->>W: G1 ขนาดชุด · G2 ชนิด/ขนาดไฟล์ · G3 ด่วน ≤ 5 · อ่านกว้าง×สูงจากภาพจริง
    W->>DB: BEGIN · lock dispatcher_state · นับ P (ปกติ QUEUED+PROCESSING)
    alt ชุดปกติ และ P + n > 200
        W-->>U: 429 + Retry-After (ไม่บันทึกรายการใด)
    else ผ่าน
        W->>DB: INSERT batch + n items (QUEUED) · COMMIT
        W-->>U: 201 {batch_id}
    end
    loop ทุกช่องว่างของ DISPATCH_CONCURRENCY
        D->>DB: pickNext(): เลือกตาม G4 · FOR UPDATE SKIP LOCKED · ตั้ง PROCESSING, seq, attempts+1
        D->>N: POST /predict + Authorization: Bearer (timeout 60 s)
        N->>G: least_conn (ล้มเหลว → ลองตัวถัดไป)
        G-->>N: 200 {raw, answer, width, height}
        N-->>D: + X-Request-Id + X-Upstream
        alt HTTP 200
            D->>D: status = rules(answer, ขนาดภาพจริง) R1–R4 + G7
            D->>DB: UPDATE status, computed_status, answer, raw, upstream, request_id
        else ไม่สำเร็จ และ attempts < 3
            D->>DB: กลับเป็น QUEUED (ลองใหม่)
        else ไม่สำเร็จครั้งที่ 3
            D->>DB: status = ERROR
        end
    end
    U->>W: GET /results → แถวที่ unit = U1
```

## 4. State Diagram ของ 1 รายการ

```mermaid
stateDiagram-v2
    [*] --> QUEUED: ชุดผ่าน G1 G2 G3 G6
    QUEUED --> PROCESSING: Dispatcher หยิบ (G4) · attempts + 1
    PROCESSING --> QUEUED: ล้มเหลว และ attempts < 3 (G5)
    PROCESSING --> ERROR: ล้มเหลวครั้งที่ 3 (G5)
    PROCESSING --> INVALID: HTTP 200 · ด้านสั้น < 320 (R4)
    PROCESSING --> ALERT: HTTP 200 · T ≥ 31 หรือ truck ≥ 8
    PROCESSING --> WARN: HTTP 200 · 16 ≤ T ≤ 30 หรือ H > 40%
    PROCESSING --> OK: HTTP 200 · ไม่เข้าเกณฑ์ใด
    OK --> Overridden: reviewer แก้ (G8)
    WARN --> Overridden: reviewer แก้ (G8)
    ALERT --> Overridden: reviewer แก้ (G8)
    INVALID --> Overridden: reviewer แก้ (G8)
    ERROR --> Overridden: reviewer แก้ (G8)
    Overridden --> Overridden: แก้ซ้ำได้ ทุกครั้งเก็บใน overrides
    note right of Overridden
        status = ค่าที่แก้ (OK/WARN/ALERT/INVALID/ERROR)
        computed_status = สถานะเดิมจากกติกา
    end note
```

## 5. API contract · Dispatcher ↔ NGINX ↔ upstream

ใช้ contract เดียวกันทั้ง `mock-ai-0/1` และ process บน GPU

**`POST /predict`**

| ส่วน | ค่า |
|---|---|
| Header | `Content-Type: application/json` · `Authorization: Bearer <AI_API_KEY>` (NGINX returns 401 when it does not match) |
| Body | `{"item_id": "123", "attempt": 1, "filename": "c12_b1_t3.jpg", "image_b64": "<base64 ของไฟล์ภาพ>"}` (`attempt` = ครั้งที่ส่ง 1–3) |
| 200 | `{"model": "trained", "raw": {"boxes": [{"cls": "car", "conf": 0.9134, "xyxy": [12, 40, 118, 96]}, …], "conf_threshold": 0.35, "imgsz": 640}, "answer": {"car": 12, "bus": 1, "truck": 3}, "width": 640, "height": 640}` |
| 400 | ภาพเปิดไม่ได้ `{"error": "bad_image"}` |
| 401 | ไม่มีหรือ key ผิด `{"error": "unauthorized"}` |
| 500 | ประมวลผลไม่สำเร็จ (mock: ชื่อไฟล์มี `poison` ทุกครั้ง · มี `fail2` เมื่อ `attempt` ≤ 2 · ใช้ `attempt` จาก Dispatcher แทนตัวนับใน mock เพราะครั้งที่ลองซ้ำอาจไปตก mock อีกตัว) |
| Header ที่ NGINX เติม | `X-Request-Id: $request_id` (32 hex) · `X-Upstream: $upstream_addr` |

- `raw.boxes` มีทุกกรอบที่ `conf` ≥ 0.10 · `answer` = จำนวนกรอบที่ `conf` ≥ `conf_threshold` (ค่าเดียวที่เลือกจาก validation) · โหมดจำลองสร้าง `answer` จากชื่อไฟล์ `c<car>_b<bus>_t<truck>` (ชื่ออื่น = `c5_b0_t0`) และสร้าง `raw.boxes` ให้นับได้ตรงกับ `answer` · `raw.from_name=false` เมื่อชื่อไม่ตรงรูปแบบ: หน้าดูผลไม่วาดกรอบสมมติทับภาพ และแสดงคำเตือนว่าไม่ได้ตรวจจากภาพ
- `width` `height` จาก upstream ใช้แค่แสดงผล · R4 ใช้ขนาดที่ web อ่านเองจากไฟล์ภาพตอนรับชุด
- **`GET /health`** → `{"status": "ok", "gpu": 0, "port": 8101}` (ใช้ตอนเปิดระบบ ไม่ใช่ข้อมูลของผล)
- Dispatcher บันทึก `X-Request-Id` และ `X-Upstream` ตามที่ได้รับ ไม่สร้างเอง · timeout ต่อคำขอ 60 วินาที

**NGINX** (ทั้ง 2 โหมด)

```nginx
upstream ai {
    least_conn;
    server 127.0.0.1:8101 max_fails=1 fail_timeout=10s;   # กลุ่ม GPU 0 (mock: mock-ai-0:8101)
    server 127.0.0.1:8201 max_fails=1 fail_timeout=10s;   # กลุ่ม GPU 1 (mock: mock-ai-1:8201)
}
log_format hw '$request_id|$msec|$upstream_addr|$upstream_response_time|$request_time|$status|$request_method|$uri|hw-77a-x7du74';
server {
    listen 8080;
    client_max_body_size 32m;
    add_header X-Request-Id $request_id always;
    add_header X-Upstream   $upstream_addr always;
    location / {
        proxy_pass http://ai;
        proxy_next_upstream error timeout non_idempotent;
        proxy_connect_timeout 2s;
        proxy_read_timeout 60s;
    }
}
```

## 6. Outbox และ Dispatcher (G3 · G4 · G5 · G6)

ตาราง `items` เป็น Outbox: เว็บเขียนรายการพร้อมสถานะ `QUEUED` ใน transaction เดียวกับการรับชุด · Dispatcher อ่านแล้วส่งออก · ถ้า web ล่มระหว่างทาง รายการยังอยู่ในฐานข้อมูลและถูกส่งต่อเมื่อเปิดใหม่ (รายการ `PROCESSING` ที่ค้างเกิน 70 วินาทีถูกคืนเป็น `QUEUED`)

**G3 · งานด่วน** — ตอน `POST /api/batches` ถ้า `urgent = true` และ n > 5 → 400 ปฏิเสธทั้งชุดก่อนเปิด transaction · `urgent` ถูกเก็บในทุก `item` ของชุด และแสดงเป็น `data-urgent`

**G4 · ลำดับ 4 : 1** — `pickNext()` ทำใน transaction เดียว:
1. `SELECT … FROM dispatcher_state WHERE id = 1 FOR UPDATE` (ทำให้การหยิบเป็นลำดับเดียวทั้งระบบ และ `seq` ไม่ซ้ำ) · ถ้า `paused` → ไม่หยิบ
2. หา `QUEUED` ปกติที่เก่าที่สุด (`n`) และด่วนที่เก่าที่สุด (`u`) เรียงตาม `id` (bigserial = ลำดับที่รับ แม้รับในชุดเดียวกันพร้อมกัน) ด้วย `FOR UPDATE SKIP LOCKED`
3. ถ้ามี `u` และ (`urgent_streak` < 4 หรือไม่มี `n`) → หยิบ `u` และ `urgent_streak += 1` · ไม่อย่างนั้นหยิบ `n` และ `urgent_streak = 0`
4. ตั้ง `status = PROCESSING` · `attempts += 1` · ถ้า `seq` ว่าง ตั้ง `seq = next_seq` แล้ว `next_seq += 1` (`data-seq` คือเลขหยิบครั้งแรก เริ่มที่ 1)

**G5 · ลองซ้ำ 3 ครั้ง** — ไม่สำเร็จ = HTTP ไม่ใช่ 200 · timeout 60 วินาที · เชื่อมต่อไม่ได้ · คำตอบแปลงไม่ได้ · ถ้า `attempts < 3` คืนเป็น `QUEUED` (คงที่ในคิวตาม `received_at` จึงถูกหยิบซ้ำเร็ว) · ถ้า `attempts = 3` → `ERROR` และบันทึก `error` · ไม่มีครั้งที่ 4 · `data-attempts` = `attempts`

**G6 · เพดาน 429** — ใน transaction ของการรับชุดปกติ: lock `dispatcher_state` (ให้การนับกับการ insert ไม่ชนกัน) → `P = count(*) WHERE urgent = false AND status IN ('QUEUED','PROCESSING')` → ถ้า `P + n > 200` ROLLBACK และตอบ `429` พร้อม `Retry-After = max(60, ceil((P + n − 200) / 8) × 60)` · ชุดด่วนข้ามขั้นนี้ทั้งหมด

**สถานะ upstream (หน้า `/telemetry`)** — ทุกคำตอบอัปเดต `upstream_stats` ของค่า `X-Upstream` · `data-state = down` เมื่อผลล่าสุดของ upstream นั้นล้มเหลว หรือไม่มีคำตอบสำเร็จใน 30 วินาทีล่าสุดขณะที่ upstream อื่นมี · `data-count` = จำนวนคำตอบสำเร็จตั้งแต่ reset · ใน 2 โหมดจะแสดง upstream ทั้ง 2 กลุ่มเสมอ (กลุ่มที่ยังไม่เคยตอบแสดง `data-count=0`)

## 7. ข้อกำหนดของเว็บเพื่อการตรวจ

### 7.1 การเปิดระบบ

```bash
cd hw/app
cp .env.example .env
docker compose up -d --build
```

- หลังคำสั่งที่ 3 `GET http://127.0.0.1:3430/api/health` ตอบ 200 `{"status":"ok"}` ภายใน 600 วินาที โดยไม่ต้องแก้ไฟล์
- `.env.example`: `AI_MODE=mock` · `ENABLE_TEST_API=1` · `TEST_KEY=hw-test-key` · `BUG_MODE=0` · `MOCK_DELAY_MS=200` · `STUDENT_TAG=hw-77a-x7du74`
- service ใน `docker-compose.yml`: `web` · `db` · `nginx` · `mock-ai-0` · `mock-ai-1`
- NGINX โหมดจำลองใช้ `least_conn` + Failover และ `log_format hw` เดียวกับโหมด GPU · เขียนล็อกที่ `hw/app/logs/nginx_access.log` (mount ออกนอก container)
- ชุด 30 ภาพได้สถานะสุดท้ายครบภายใน 60 วินาที (Dispatcher ส่งพร้อมกัน 4 คำขอ × 200 ms ≈ 1.5 วินาที)

### 7.2 บัญชีทดสอบ

รหัสผ่านทุกบัญชี `Hw-test-pass` (เฉพาะโหมดจำลอง · seed ตอนสร้างฐานข้อมูล)

| ชื่อผู้ใช้ | บทบาท | หน่วยงาน |
|---|---|---|
| `staff1` | ผู้ส่งงาน (`staff`) | `U1` |
| `staff2` | ผู้ส่งงาน (`staff`) | `U2` |
| `reviewer1` | ผู้ตรวจทาน (`reviewer`) | ทุกหน่วยงาน |
| `admin1` | ผู้ดูแลระบบ (`admin`) | — |

### 7.3 ตัวประมวลผลจำลองและ API สำหรับทดสอบ

- `mock-ai-0` (`:8101`) และ `mock-ai-1` (`:8201`) ใช้ contract ในหัวข้อ 5 · ผลมาจากชื่อไฟล์ `c<car>_b<bus>_t<truck>` (มีข้อความต่อท้ายได้ เช่น `c12_b1_t3_a.jpg` · ชื่ออื่น = `c5_b0_t0`) · หน่วงเวลา `MOCK_DELAY_MS` ต่อรายการ
- เดโม่โหมด GPU บน Mac (ไม่ใช้ตรวจ): `ai/serve/run_local.sh` เปิดโมเดลจริงที่พอร์ต 8199 แล้ว `docker compose -f docker-compose.yml -f docker-compose.gpu-demo.yml up -d web` · กลับโหมดจำลองด้วย `docker compose up -d web` · `.env` ไม่ต้องแก้
- ชื่อไฟล์มี `poison` → 500 ทุกครั้ง · มี `fail2` → 500 ใน 2 ครั้งแรกของรายการนั้น แล้วตอบปกติครั้งที่ 3
- API ทดสอบ (ต้องมี `ENABLE_TEST_API=1` และ header `X-Test-Key: hw-test-key` · ไม่ครบตอบ 404)

| API | ผล |
|---|---|
| `POST /api/test/reset` | ลบ items · batches · overrides · upstream_stats · คงบัญชีผู้ใช้ · `paused=false` · `urgent_streak=0` · `next_seq=1` |
| `POST /api/test/dispatcher` `{"paused": true\|false}` | หยุดหรือเปิด Dispatcher |

### 7.4 หน้าเว็บและ data-testid

| หน้า | เส้นทาง | `data-testid` | สิทธิ์ |
|---|---|---|---|
| เข้าสู่ระบบ | `/login` | `login-username` · `login-password` · `login-submit` · `login-error` | ทุกคน |
| ส่งงาน | `/submit` | `submit-files` (input file หลายไฟล์) · `submit-urgent` · `submit-send` · `submit-error` | `staff` |
| ผล | `/results` | `result-row` · ปุ่ม `override-open` (เฉพาะ `reviewer`) | `staff` (หน่วยงานตัวเอง) · `reviewer` (ทุกหน่วย) |
| แก้ผล | กล่องโต้ตอบ | `override-status` (select) · `override-reason` · `override-submit` · `override-error` | `reviewer` |
| รายงานรายวัน | `/report` | `report-date` · `report-row` · `report-export-csv` | `reviewer` |
| สถานะระบบ | `/telemetry` | `telemetry-pending` · `upstream-row` | `admin` |
| ทุกหน้า | — | `build-stamp`: `STUDENT_TAG` · `AI_MODE` · commit สั้น · เวลา UTC (โหมด GPU + instance id) | — |

| องค์ประกอบ | แอตทริบิวต์ |
|---|---|
| `result-row` | `data-item` (ชื่อไฟล์) · `data-unit` · `data-urgent` · `data-status` · `data-original-status` · `data-seq` · `data-attempts` · `data-upstream` · `data-request-id` |
| `report-row` | `data-unit` · `data-ok-rate` · `data-alert` (`red`/`none`) · `data-total` · `data-n-ok` · `data-n-warn` · `data-n-alert` · `data-n-invalid` · `data-n-error` |
| `upstream-row` | `data-upstream` · `data-state` (`up`/`down`) · `data-count` |

- `/results` แสดงทุกรายการที่มีสิทธิ์ในหน้าเดียว ไม่แบ่งหน้า รายการใหม่อยู่บน
- `/report` เปิดมาเป็นวันนี้ตามเวลา Asia/Bangkok · `total` = OK + WARN + ALERT + INVALID + ERROR
- คำขอที่ถูกปฏิเสธแสดงข้อความใน `submit-error` / `override-error` และไม่บันทึกรายการใดของชุดนั้น · G6 ตอบ 429 + `Retry-After` ที่ `POST /api/batches`
- ผู้ไม่มีสิทธิ์เข้าหน้าใด → redirect `/login` · API ตอบ 403

### 7.5 สิ่งที่ชุดทดสอบของผู้สอนตรวจ (V1–V17)

| รหัส | ตรวจ | ออกแบบรองรับที่ |
|---|---|---|
| V1 | เปิดระบบ · health · ล็อกอิน 4 บัญชี · รหัสผิด · รายการปกติได้ `OK` | 7.1 · 7.2 |
| V2–V5 | ค่าขอบ R1–R4 | `lib/rules.mjs` · ขนาดภาพอ่านจากไฟล์จริง |
| V6 | G7 | `lib/rules.mjs` |
| V7 | G1 · G2 | `POST /api/batches` |
| V8 | G3 · `data-urgent` | `POST /api/batches` |
| V9 | G4 ผ่าน `data-seq` | `pickNext()` หัวข้อ 6 |
| V10 | G5 `fail2` / `poison` | Dispatcher หัวข้อ 6 · mock หัวข้อ 7.3 |
| V11 | G6 429 + `Retry-After: 60` | หัวข้อ 6 |
| V12 | G8 | `POST /api/results/:id/override` |
| V13 | G9 · G10 · G11 | `/api/report` · `/api/report/csv` |
| V14 | G12 | middleware ตรวจบทบาททุกหน้าและ API |
| V15 | upstream 2 ตัวได้งาน + ล็อก NGINX | `least_conn` · `upstream_stats` |
| V16 | หยุด `mock-ai-1` แล้วงานยังเสร็จ | `proxy_next_upstream` + G5 |
| V17 | `BUG_MODE=1` ผิด 3 กติกา | [BUGS-SECRET.md](BUGS-SECRET.md) |
