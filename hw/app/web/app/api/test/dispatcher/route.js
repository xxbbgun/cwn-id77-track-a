// POST /api/test/dispatcher {"paused": true|false}
import { q } from "@/lib/db.js";
import { testApiDenied } from "@/lib/testapi.js";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const denied = testApiDenied(req);
  if (denied) return denied;
  const body = await req.json().catch(() => ({}));
  if (typeof body.paused !== "boolean") return Response.json({ error: "paused must be true or false" }, { status: 400 });
  await q("UPDATE dispatcher_state SET paused = $1 WHERE id = 1", [body.paused]);
  return Response.json({ ok: true, paused: body.paused });
}
