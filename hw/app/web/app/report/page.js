import AppShell from "@/components/AppShell";
import ReportView from "@/components/ReportView";
import { requirePageRole } from "@/lib/auth.js";
import { bangkokDate } from "@/lib/rules.mjs";

export const dynamic = "force-dynamic";

export default async function ReportPage() {
  const user = await requirePageRole(["reviewer"]);
  return (
    <AppShell user={user}>
      <h1>รายงานรายวันแยกเขต</h1>
      <p className="sub">นับตามวันที่ส่งภาพ (เวลาไทย) · ใช้สถานะหลังแก้ · อัตราปกติ = OK ÷ (OK + WARN + ALERT) · ต่ำกว่า 70.0% ขึ้นสีแดง</p>
      <ReportView today={bangkokDate()} />
    </AppShell>
  );
}
