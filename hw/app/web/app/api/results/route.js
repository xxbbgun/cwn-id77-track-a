// GET /api/results — every item the user may see, newest first, no paging (G12).
import { q } from "@/lib/db.js";
import { requireApiRole } from "@/lib/auth.js";

export const dynamic = "force-dynamic";

export async function GET() {
  const { user, response } = await requireApiRole(["staff", "reviewer"]);
  if (response) return response;
  const where = user.role === "staff" ? "WHERE i.unit = $1" : "";
  const params = user.role === "staff" ? [user.unit] : [];
  const rows = (await q(
    `SELECT i.id, i.filename, i.unit, i.urgent, i.status, i.computed_status, i.seq, i.attempts, i.upstream,
            i.request_id, i.answer, i.width, i.height, i.error, i.received_at, i.finished_at,
            (SELECT json_build_object('old', o.old_status, 'new', o.new_status, 'reason', o.reason,
                                      'by', u.username, 'at', o.created_at)
               FROM overrides o JOIN users u ON u.id = o.reviewer_id
              WHERE o.item_id = i.id ORDER BY o.id DESC LIMIT 1) AS last_override
       FROM items i ${where}
      ORDER BY i.id DESC`,
    params,
  )).rows;
  return Response.json({
    role: user.role,
    items: rows.map((r) => ({ ...r, id: String(r.id) })),
  });
}
