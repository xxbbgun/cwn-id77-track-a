// Signed-cookie sessions and role checks (G12). Server-only.
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

const COOKIE = "rc_session";
const SECRET = process.env.SESSION_SECRET || "dev-only-session-secret";

function sign(payload) {
  return createHmac("sha256", SECRET).update(payload).digest("base64url");
}

export function makeSessionValue(user) {
  const payload = Buffer.from(JSON.stringify({ id: user.id, u: user.username, r: user.role, unit: user.unit })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function parseSessionValue(value) {
  if (!value || !value.includes(".")) return null;
  const [payload, sig] = value.split(".");
  const want = Buffer.from(sign(payload));
  const got = Buffer.from(sig || "");
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  try {
    const s = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return { id: s.id, username: s.u, role: s.r, unit: s.unit };
  } catch {
    return null;
  }
}

export const SESSION_COOKIE = COOKIE;

export async function currentUser() {
  const store = await cookies();
  return parseSessionValue(store.get(COOKIE)?.value);
}

/** For pages: redirect to /login unless the user has one of the roles. */
export async function requirePageRole(roles) {
  const user = await currentUser();
  if (!user || !roles.includes(user.role)) redirect("/login");
  return user;
}

/** For API routes: returns {user} or {response} (401/403 JSON). */
export async function requireApiRole(roles) {
  const user = await currentUser();
  if (!user) return { response: Response.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 }) };
  if (!roles.includes(user.role)) return { response: Response.json({ error: "ไม่มีสิทธิ์ใช้งานส่วนนี้ (G12)" }, { status: 403 }) };
  return { user };
}

export function homeFor(role) {
  return role === "staff" ? "/submit" : role === "reviewer" ? "/results" : "/telemetry";
}
