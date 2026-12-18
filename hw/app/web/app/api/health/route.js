import { q } from "@/lib/db.js";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!globalThis.__rcReady) return Response.json({ status: "starting" }, { status: 503 });
  try {
    await q("SELECT 1");
    return Response.json({ status: "ok" });
  } catch {
    return Response.json({ status: "db_down" }, { status: 503 });
  }
}
