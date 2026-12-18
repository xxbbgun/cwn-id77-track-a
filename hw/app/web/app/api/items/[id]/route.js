// GET /api/items/:id — detail for the result dialog: raw boxes, rules that fired, override history.
import { q } from "@/lib/db.js";
import { loadVisibleItem } from "@/lib/items.js";
import { explainStatus } from "@/lib/rules.mjs";

export const dynamic = "force-dynamic";

export async function GET(_req, { params }) {
  const { id } = await params;
  const { row, response } = await loadVisibleItem(id, "id, filename, width, height, status, computed_status, answer, raw, model, error");
  if (response) return response;
  const history = (await q(
    `SELECT o.old_status, o.new_status, o.reason, u.username AS by, o.created_at AS at
       FROM overrides o JOIN users u ON u.id = o.reviewer_id WHERE o.item_id = $1 ORDER BY o.id`,
    [id],
  )).rows;
  return Response.json({
    ...row,
    id: String(row.id),
    rules: row.answer ? explainStatus(row.answer, row.width, row.height) : [],
    history,
  });
}
