import { requireApiRole } from "@/lib/auth.js";
import { dailyReport, reportCsv } from "@/lib/report.js";

export const dynamic = "force-dynamic";

export async function GET(req) {
  const { response } = await requireApiRole(["reviewer"]);
  if (response) return response;
  const report = await dailyReport(new URL(req.url).searchParams.get("date"));
  return new Response(reportCsv(report), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="roadcount-report-${report.date}.csv"`,
    },
  });
}
