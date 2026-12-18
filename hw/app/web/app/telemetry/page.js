import AppShell from "@/components/AppShell";
import TelemetryView from "@/components/TelemetryView";
import { requirePageRole } from "@/lib/auth.js";

export const dynamic = "force-dynamic";

export default async function TelemetryPage() {
  const user = await requirePageRole(["admin"]);
  return (
    <AppShell user={user}>
      <h1>สถานะการทำงานของระบบ</h1>
      <p className="sub">คิวงานปกติ · Dispatcher · upstream หลัง NGINX (อัปเดตทุก 1 วินาที)</p>
      <TelemetryView />
    </AppShell>
  );
}
