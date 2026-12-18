แบบทดสอบจบการศึกษา Teaching CWN

ชื่อ-นามสกุล: กันติชา ศรีสุพรรณทอง
รหัสพนักงาน: 33841
เลขผู้สอบ: 77
repository นี้: แทร็ก A ข้อ 1 RoadCount

แทร็ก A: ข้อ 1 RoadCount
github.com/xxbbgun/cwn-id77-track-a

แทร็ก B: ข้อ <เลขข้อ> <ชื่อโจทย์>
github.com/xxbbgun/cwn-id77-track-b

---

## เปิดเว็บโหมดจำลอง (ไม่ต้องใช้ GPU)

```bash
cd hw/app
cp .env.example .env
docker compose up -d --build
```

ตรวจ `GET http://127.0.0.1:3430/api/health` → `{"status":"ok"}`

## เอกสาร

- ความต้องการและการออกแบบ: [hw/docs/](hw/docs/)
- แผนงาน: [hw/plan/](hw/plan/)
- ผลการเทรน คุณภาพ และ Serving: [hw/results/](hw/results/)
- การทดสอบ: [hw/test/](hw/test/)
- รายงานส่งมอบ: [hw/DELIVERY.md](hw/DELIVERY.md)
