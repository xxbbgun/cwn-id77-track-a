# PROMPTS · RoadCount (แทร็ก A ข้อ 1)

พรอมต์ที่ใช้จริงในแต่ละขั้น เรียงตามเวลา · เครื่องมือ: Claude Code (Opus 5.5) ใน VS Code · คำตอบของ AI แต่ละขั้นเก็บใน [results/answers/](results/answers/)

## วางแผน · 18 ธ.ค. 2569

```text
https://github.com/Tuchsanai/Teaching_CWN2026/tree/main/05_Final_Homework
อันนี้คือลิ้งการบ้านที่อาจารย์ให้ทำเราอยากให้ทำข้อ 1 · RoadCount ในrepoนี้ให้หน่อย planing ให้หน่อยว่าขาดข้อมูลอะไร
```

```text
ใช้ได้แค่เป็นแนวทาง เทรนมาให้ดูก่อน หรือให้เราโหลดมาเริ่มให้จากrepoนี้ planingให้หน่อย
```

## ระยะ M (เตรียมสคริปต์ + ซ้อมบนเครื่องเรา) · 18 ธ.ค. 2569

```text
เริ่มทำเลย
```

ผลลัพธ์: `hw/app/ai/common.py` · `train/prep_data.py` · `train/train.py` · `eval/eval_val.py` · `eval/score.py` · `test_common.py` · ซ้อมเทรนบนชุดย่อย 120 ภาพต่อ split บน MPS 5 นาที (ไม่ใช้ส่ง)

## ระยะ A · A1–A4 · 18 ธ.ค. 2569

```text
เริ่มเขียนเอกสาร A1–A4 ต่อเลย
```

บริบทที่ให้ AI อ่าน: `problems/01_roadcount.md` (บทสัมภาษณ์ 1.1 · R1–R4 · ค่าขอบ · Test Case ขั้นต่ำ) และหัวข้อ "กติกากลาง" "ข้อกำหนดของเว็บเพื่อการตรวจ" "รูปแบบล็อก NGINX" "การวัด Serving" ของ README การบ้าน

ผลลัพธ์: `docs/USER-STORIES.md` (A1) · `docs/REQUIREMENTS.md` (A2) · `docs/DESIGN.md` (A3) · `docs/TEST-DATA.md` + `test/fixtures/make_fixtures.py` + `docs/BUGS-SECRET.md` (A4)
