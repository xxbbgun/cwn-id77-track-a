// GET /api/telemetry — admin only: pending normal items and upstream health.
import { q } from "@/lib/db.js";
import { requireApiRole } from "@/lib/auth.js";

export const dynamic = "force-dynamic";

export async function GET() {
  const { response } = await requireApiRole(["admin"]);
  if (response) return response;
  const pending = Number((await q(
    "SELECT count(*) FROM items WHERE urgent = false AND status IN ('QUEUED','PROCESSING')",
  )).rows[0].count);
  const urgentPending = Number((await q(
    "SELECT count(*) FROM items WHERE urgent = true AND status IN ('QUEUED','PROCESSING')",
  )).rows[0].count);
  const state = (await q("SELECT paused, urgent_streak, next_seq FROM dispatcher_state WHERE id = 1")).rows[0];
  // down = last request to it failed, or no success in 30 s while another upstream had one.
  const ups = (await q(
    `SELECT u.upstream, u.ok_count, u.last_result, u.last_ok_at, u.last_seen_at,
            CASE
              WHEN u.last_result = 'fail' THEN 'down'
              WHEN (u.last_ok_at IS NULL OR u.last_ok_at < now() - interval '30 seconds')
                   AND EXISTS (SELECT 1 FROM upstream_stats o WHERE o.upstream <> u.upstream
                                AND o.last_ok_at >= now() - interval '30 seconds') THEN 'down'
              ELSE 'up'
            END AS state
       FROM upstream_stats u
      -- A server whose address changed (container re-created with a new IP) shows up under a new
      -- host with the same port: hide the old address once the new one has been seen (CH-5).
      WHERE NOT EXISTS (SELECT 1 FROM upstream_stats n
                         WHERE n.upstream <> u.upstream
                           AND split_part(n.upstream, ':', 2) = split_part(u.upstream, ':', 2)
                           AND n.last_seen_at > u.last_seen_at)
      ORDER BY u.upstream`,
  )).rows;
  return Response.json({
    pending, urgent_pending: urgentPending,
    dispatcher: state,
    upstreams: ups,
    ai_base_url: process.env.AI_BASE_URL,
  });
}
