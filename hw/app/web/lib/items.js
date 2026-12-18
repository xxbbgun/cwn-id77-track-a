import { q } from "./db.js";
import { requireApiRole } from "./auth.js";

/** Load one item if the current user may see it (staff: own unit only). */
export async function loadVisibleItem(id, columns) {
  const { user, response } = await requireApiRole(["staff", "reviewer"]);
  if (response) return { response };
  if (!/^\d+$/.test(String(id))) return { response: Response.json({ error: "ไม่พบรายการ" }, { status: 404 }) };
  const row = (await q(`SELECT unit, ${columns} FROM items WHERE id = $1`, [id])).rows[0];
  if (!row || (user.role === "staff" && row.unit !== user.unit)) {
    return { response: Response.json({ error: "ไม่พบรายการ" }, { status: 404 }) };
  }
  return { row };
}
