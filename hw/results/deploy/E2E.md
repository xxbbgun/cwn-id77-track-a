# E2E (C1) · เว็บโหมด GPU → NGINX → GPU 2 กลุ่ม

- บันทึกเมื่อ 2026-12-18T17:06:03Z ช่วง `serve` · ป้ายเครื่อง `hw-77a-x7du74` · Modal sandbox `sb-f57w21tLJ1DHP53TXc9uu3` (2× L40S)
- เว็บ (commit `d7a62e5`, `AI_MODE=gpu`) บนเครื่องเรา ส่งงานผ่าน tunnel แบบ https ของ Modal ไปที่ NGINX :8080 พร้อม `Authorization: Bearer`
- ภาพ: 10 รายการแรกของ ORDER (`run_eval.py --print-order 10`) จากชุดวัดผลลับ · ส่งเป็นชุดเดียวผ่านหน้า `/submit` ด้วยบัญชี `staff1`
- ทุก `request_id` ด้านล่างพบใน `serving/nginx_access.log` (ตรวจด้วย `grep` บนเครื่อง ก่อนเขียนไฟล์นี้)
- GIF: `evidence/gif/gpu-e2e.gif`

| # | ภาพ | สถานะ | car | bus | truck | request_id | x_upstream |
|---|---|---|---|---|---|---|---|
| 1 | 18c15efe.jpg | OK | 10 | 0 | 5 | `ed9a49d2b84d740423a87b3def49d0cc` | 127.0.0.1:8201 |
| 2 | 28bc620e.jpg | OK | 9 | 0 | 4 | `38787266609f8dd2d71f2e1bf144e483` | 127.0.0.1:8203 |
| 3 | 39a6d0fc.jpg | WARN | 11 | 0 | 5 | `ff938c5e6552076c83410ce02b320f03` | 127.0.0.1:8203 |
| 4 | f46126c9.jpg | WARN | 1 | 0 | 2 | `d2b874fe9dd6e9ef642b13470ce1ebd1` | 127.0.0.1:8203 |
| 5 | 105f0d9c.jpg | WARN | 10 | 1 | 5 | `cba456b08d7a05ed3e8bcc2ff9e7a3d7` | 127.0.0.1:8202 |
| 6 | 3523d556.jpg | OK | 9 | 0 | 6 | `f308cd0f7576bce7beade7c83ca89cff` | 127.0.0.1:8204 |
| 7 | e3c9a977.jpg | WARN | 0 | 0 | 6 | `97b23edebff58f8db6cdccf789f491ac` | 127.0.0.1:8204 |
| 8 | 38c0efae.jpg | WARN | 1 | 0 | 1 | `9cd6d1f5171c11bfc30842a9f75d9243` | 127.0.0.1:8204 |
| 9 | 8f2a393f.jpg | OK | 9 | 0 | 3 | `828e0ac1bfbb263f106d0f4d80ca4f0c` | 127.0.0.1:8101 |
| 10 | 8efe06fc.jpg | OK | 8 | 1 | 4 | `e55e55ab32ae6b148662570d899dfe22` | 127.0.0.1:8204 |

สรุป: 10/10 ได้สถานะ (ไม่มี ERROR) · กลุ่ม GPU 0 (81xx) 1 รายการ · กลุ่ม GPU 1 (82xx) 9 รายการ
