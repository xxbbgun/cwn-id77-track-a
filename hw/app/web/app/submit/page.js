import AppShell from "@/components/AppShell";
import SubmitForm from "@/components/SubmitForm";
import { requirePageRole } from "@/lib/auth.js";

export const dynamic = "force-dynamic";

export default async function SubmitPage() {
  const user = await requirePageRole(["staff"]);
  return (
    <AppShell user={user}>
      <h1>ส่งภาพจากกล้องจราจร</h1>
      <p className="sub">เขต {user.unit} · ชุดละ 1–30 ภาพ · JPG หรือ PNG ไม่เกิน 5 MB ต่อไฟล์ · ชุดด่วนไม่เกิน 5 ภาพ</p>
      <SubmitForm />
    </AppShell>
  );
}
