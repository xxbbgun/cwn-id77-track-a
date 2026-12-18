import AppShell from "@/components/AppShell";
import ResultsTable from "@/components/ResultsTable";
import { requirePageRole } from "@/lib/auth.js";

export const dynamic = "force-dynamic";

export default async function ResultsPage() {
  const user = await requirePageRole(["staff", "reviewer"]);
  return (
    <AppShell user={user}>
      <h1>ผลการนับรถ</h1>
      <p className="sub">
        {user.role === "staff" ? `เฉพาะเขต ${user.unit}` : "ทุกเขต"} · รายการใหม่อยู่บน · อัปเดตอัตโนมัติ · กดที่ภาพเพื่อดูรายละเอียด
      </p>
      <ResultsTable canOverride={user.role === "reviewer"} />
    </AppShell>
  );
}
