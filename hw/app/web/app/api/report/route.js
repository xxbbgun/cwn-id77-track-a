import { requireApiRole } from "@/lib/auth.js";
import { dailyReport } from "@/lib/report.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const { response } = await requireApiRole(["reviewer"]);
  if (response) return response;
  const date = new URL(req.url).searchParams.get("date");
  return Response.json(await dailyReport(date));
}
