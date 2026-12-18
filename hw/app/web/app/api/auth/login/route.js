import { q } from "@/lib/db.js";
import { verifyPassword } from "@/lib/password.js";
import { SESSION_COOKIE, homeFor, makeSessionValue } from "@/lib/auth.js";

export const dynamic = "force-dynamic";

export async function POST(req) {
  const { username, password } = await req.json().catch(() => ({}));
  const row = (await q("SELECT id, username, password_hash, role, unit FROM users WHERE username = $1", [String(username || "")])).rows[0];
  if (!row || !verifyPassword(password, row.password_hash)) {
    return Response.json({ error: "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง" }, { status: 401 });
  }
  const res = Response.json({ ok: true, role: row.role, home: homeFor(row.role) });
  res.headers.append("Set-Cookie", `${SESSION_COOKIE}=${makeSessionValue(row)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400`);
  return res;
}
