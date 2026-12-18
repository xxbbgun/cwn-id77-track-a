# DATA-CARD · RoadCount (ข้อ 1)

- Dataset: [`Francesco/vehicles-q0x2v`](https://huggingface.co/datasets/Francesco/vehicles-q0x2v) (Hugging Face)
- ใช้ split `train` ทั้งหมดเป็นชุดเทรน และ split `validation` ทั้งหมดเป็น validation
- **ไม่ได้ดาวน์โหลดหรือใช้ split `test`** ในการเทรน เลือก checkpoint หรือเลือก `conf_threshold`
- แปลงเฉลยดิบ 12 ชนิดเป็น 3 คลาสตาม [class-map.json](class-map.json): `car` ← 5 · `bus` ← 1, 3, 4, 7 · `truck` ← 2, 6, 8, 9, 10, 11, 12 · category 0 (`vehicles`) ไม่อยู่ในตาราง จึงตัดทิ้ง

## จำนวนภาพ

| split | จำนวนภาพ | ที่โจทย์กำหนด |
|---|---|---|
| train | 2,634 | 2,634 |
| val | 458 | 458 |

## จำนวนกรอบแยกตามคลาส

| split | คลาส | จำนวนกรอบ | จำนวนภาพที่มีคลาสนี้ |
|---|---|---|---|
| train | `car` | 19,083 | 2,536 |
| train | `bus` | 1,134 | 859 |
| train | `truck` | 11,688 | 2,416 |
| train | รวม | 31,905 | — |
| val | `car` | 4,021 | 445 |
| val | `bus` | 149 | 117 |
| val | `truck` | 2,052 | 411 |
| val | รวม | 6,222 | — |

## รถต่อภาพและสถานะจากเฉลย (R1–R3 + G7)

| split | เฉลี่ยคันต่อภาพ | มากสุด | `OK` | `WARN` | `ALERT` | กรอบ category 0 ที่ตัดทิ้ง |
|---|---|---|---|---|---|---|
| train | 12.1 | 41 | 890 | 1,416 | 328 | 0 |
| val | 13.6 | 34 | 188 | 214 | 56 | 0 |

ภาพทุกภาพเป็น 640 × 640 จึงไม่มีภาพที่เข้า R4
