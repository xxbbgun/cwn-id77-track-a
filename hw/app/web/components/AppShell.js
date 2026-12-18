"use client";
import { usePathname, useRouter } from "next/navigation";
import BuildStamp from "./BuildStamp";

const NAV = {
  staff: [["/submit", "ส่งภาพ"], ["/results", "ผลการนับ"]],
  reviewer: [["/results", "ผลการนับ"], ["/report", "รายงานรายวัน"]],
  admin: [["/telemetry", "สถานะระบบ"]],
};
const ROLE_TH = { staff: "เจ้าหน้าที่เขต", reviewer: "หัวหน้าเวร", admin: "เจ้าหน้าที่ไอที" };

export default function AppShell({ user, children }) {
  const path = usePathname();
  const router = useRouter();
  const logout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  };
  return (
    <>
      <header className="topbar">
        <span className="brand">RoadCount</span>
        <nav>
          {(NAV[user.role] || []).map(([href, label]) => (
            <a key={href} href={href} className={path === href ? "active" : ""}>{label}</a>
          ))}
        </nav>
        <span className="who">
          {user.username} · {ROLE_TH[user.role]}{user.unit ? ` · เขต ${user.unit}` : ""}
        </span>
        <button onClick={logout}>ออกจากระบบ</button>
      </header>
      <main>{children}</main>
      <BuildStamp />
    </>
  );
}
