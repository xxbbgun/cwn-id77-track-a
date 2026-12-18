// POST /api/results/:id/override — reviewer changes a final status (G8).
import { tx } from "@/lib/db.js";
import { requireApiRole } from "@/lib/auth.js";
import { MIN_REASON_CHARS, STATUSES, reasonLength } from "@/lib/rules.mjs";

export const dynamic = "force-dynamic";

const bad = (msg, status = 400) => Response.json({ error: msg }, { status });

export async function POST(req, { params }) {
  const { user, response } = await requireApiRole(["reviewer"]);
  if (response) return response;
  const { id } = await params;
  const { status, reason } = await req.json().catch(() => ({}));

  if (!STATUSES.includes(status)) return bad("สถานะไม่ถูกต้อง");
  const len = reasonLength(reason);
  if (len < MIN_REASON_CHARS) return bad(`เหตุผลต้องยาวอย่างน้อย ${MIN_REASON_CHARS} ตัวอักษร (ตอนนี้ ${len}) (G8)`);
  if (!/^\d+$/.test(String(id))) return bad("ไม่พบรายการ", 404);

  return tx(async (c) => {
    const item = (await c.query("SELECT id, status FROM items WHERE id = $1 FOR UPDATE", [id])).rows[0];
    if (!item) return bad("ไม่พบรายการ", 404);
    if (["QUEUED", "PROCESSING"].includes(item.status)) return bad("รายการยังประมวลผลไม่เสร็จ แก้ผลไม่ได้");
    await c.query(
      "INSERT INTO overrides (item_id, reviewer_id, old_status, new_status, reason) VALUES ($1,$2,$3,$4,$5)",
      [id, user.id, item.status, status, String(reason).trim()],
    );
    await c.query("UPDATE items SET status = $2 WHERE id = $1", [id, status]);
    return Response.json({ ok: true, old_status: item.status, status });
  });
}
