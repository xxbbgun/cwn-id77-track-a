// Business rules of RoadCount: R1–R4 + G7 (status), G1–G3 (batch), G6 (429), G8 (reason), G9–G10 (report).
// Pure functions only, shared by mock and GPU mode. BUG_MODE=1 injects the 3 bugs of docs/BUGS-SECRET.md.

export const MAX_BATCH = 30; // G1
export const MAX_FILE_BYTES = 5 * 1024 * 1024; // G2: 5,242,880 bytes is still accepted
export const MAX_URGENT = 5; // G3
export const MAX_NORMAL_PENDING = 200; // G6
export const MIN_REASON_CHARS = 10; // G8
export const RED_BELOW_TENTHS = 700; // G10: ok_rate < 70.0 -> red (compare in tenths, integers)
export const STATUSES = ["OK", "WARN", "ALERT", "INVALID", "ERROR"];

export function isBugMode(env = process.env) {
  return env.BUG_MODE === "1";
}

const RANK = { OK: 0, WARN: 1, ALERT: 2, INVALID: 3 }; // G7: INVALID > ALERT > WARN > OK

function maxStatus(a, b) {
  return RANK[a] >= RANK[b] ? a : b;
}

/** R1–R4 + G7. answer = {car,bus,truck}; width/height = real pixel size read by the web. */
export function evaluateStatus(answer, width, height, bug = isBugMode()) {
  const shortSide = Math.min(width, height);
  // R4 (BUG-2: <= 320 instead of < 320)
  if (bug ? shortSide <= 320 : shortSide < 320) return "INVALID";

  const car = Number(answer.car), bus = Number(answer.bus), truck = Number(answer.truck);
  const T = car + bus + truck;
  const H = bus + truck;
  let status = "OK";
  // R1
  if (T >= 31) status = maxStatus(status, "ALERT");
  else if (T >= 16) status = maxStatus(status, "WARN");
  // R2 (BUG-1: >= instead of >), integer comparison of H/T against 40%
  if (T >= 1 && (bug ? H * 100 >= 40 * T : H * 100 > 40 * T)) status = maxStatus(status, "WARN");
  // R3
  if (truck >= 8) status = maxStatus(status, "ALERT");
  return status;
}

/** Which rules fired, for the result detail view. */
export function explainStatus(answer, width, height) {
  const shortSide = Math.min(width, height);
  const car = Number(answer.car), bus = Number(answer.bus), truck = Number(answer.truck);
  const T = car + bus + truck, H = bus + truck;
  const out = [];
  if (shortSide < 320) out.push(`R4 ด้านสั้น ${shortSide}px < 320 → INVALID`);
  if (T >= 31) out.push(`R1 รถรวม ${T} ≥ 31 → ALERT`);
  else if (T >= 16) out.push(`R1 รถรวม ${T} อยู่ช่วง 16–30 → WARN`);
  if (T >= 1 && H * 100 > 40 * T) out.push(`R2 รถใหญ่ ${H}/${T} เกิน 40% → WARN`);
  if (truck >= 8) out.push(`R3 รถบรรทุก ${truck} ≥ 8 → ALERT`);
  if (!out.length) out.push("ไม่เข้าเกณฑ์ใด → OK");
  return out;
}

/** G1 + G3. Returns an error message or null. */
export function validateBatch(count, urgent, bug = isBugMode()) {
  if (count < 1) return "ต้องเลือกภาพอย่างน้อย 1 ภาพ (G1)";
  if (count > MAX_BATCH) return `ชุดหนึ่งส่งได้ไม่เกิน ${MAX_BATCH} ภาพ (ส่งมา ${count} ภาพ) (G1)`;
  const urgentMax = bug ? MAX_URGENT + 1 : MAX_URGENT; // BUG-3: accepts 6
  if (urgent && count > urgentMax) return `ชุดด่วนส่งได้ไม่เกิน ${MAX_URGENT} ภาพ (ส่งมา ${count} ภาพ) (G3)`;
  return null;
}

/** G6: Retry-After seconds when a normal batch of n is refused with P already pending, else null. */
export function retryAfterSeconds(pending, n) {
  const over = pending + n - MAX_NORMAL_PENDING;
  if (over <= 0) return null;
  return Math.max(60, Math.ceil(over / 8) * 60);
}

/** G8: length in Unicode code points after trimming. */
export function reasonLength(reason) {
  return Array.from(String(reason ?? "").trim()).length;
}

/** G9: ok_rate in tenths of a percent (half-up), or null when the denominator is 0. */
export function okRateTenths(ok, warn, alert) {
  const den = ok + warn + alert;
  if (den === 0) return null;
  return Math.floor((2 * ok * 1000 + den) / (2 * den)); // half-up of ok*1000/den, integers only
}

export function formatOkRate(tenths) {
  return tenths === null ? "NA" : (tenths / 10).toFixed(1);
}

/** G10 */
export function isRed(tenths) {
  return tenths !== null && tenths < RED_BELOW_TENTHS;
}

export function bangkokDate(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(date);
}
