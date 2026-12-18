// POST /api/test/reset — clear items, results and reports; keep users; dispatcher running; data-seq from 1.
import { tx } from "@/lib/db.js";
import { testApiDenied } from "@/lib/testapi.js";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const denied = testApiDenied(req);
  if (denied) return denied;
  await tx(async (c) => {
    await c.query("SELECT 1 FROM dispatcher_state WHERE id = 1 FOR UPDATE");
    // No RESTART IDENTITY: an item still in flight during reset must never match a new item's id.
    await c.query("TRUNCATE overrides, items, batches, upstream_stats");
    await c.query("UPDATE dispatcher_state SET paused = false, urgent_streak = 0, next_seq = 1 WHERE id = 1");
  });
  return Response.json({ ok: true });
}
