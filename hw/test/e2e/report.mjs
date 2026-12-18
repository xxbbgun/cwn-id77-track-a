// Build hw/test/TEST-REPORT.md from the Playwright run (.tmp/results.json, written by gif-reporter.mjs).
//   cd hw/test/e2e && npx playwright test && npm run report
// The incident list below (failures seen while the suite was written) is kept here so that a
// regenerated report still records them with their cause class (D4b).
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, "../../..");
const OUT = path.join(ROOT, "hw/test/TEST-REPORT.md");
const GIF_DIR = path.join(ROOT, "hw/evidence/gif");
const GIF_MAX_BYTES = 3 * 1024 * 1024;
const GIF_MAX_SECONDS = 20;

const run = JSON.parse(readFileSync(path.join(here, ".tmp/results.json"), "utf8"));
const realFile = path.join(here, ".tmp/results-real.json");
const real = existsSync(realFile) ? JSON.parse(readFileSync(realFile, "utf8")) : null;
const tag = JSON.parse(readFileSync(path.join(ROOT, "submission.json"), "utf8")).tag;

// Minimum Test Cases named in the problem file (problems/01_roadcount.md, "Test Case ขั้นต่ำ").
const MINIMUM = new Set([
  ...[1, 2, 3, 4, 5, 6].map((i) => `TC-R1-${i}`), ...[1, 2, 3].map((i) => `TC-R2-${i}`),
  ...[1, 2, 3].map((i) => `TC-R3-${i}`), ...[1, 2, 3].map((i) => `TC-R4-${i}`), "TC-PRI-1", "TC-MOCK-1",
]);

const GROUPS = {
  "00-auth.spec.mjs": "เข้าระบบและป้ายเครื่อง",
  "01-rules.spec.mjs": "กติกา R1–R4 · ลำดับความสำคัญ G7 · รูปแบบจำลอง",
  "02-batch.spec.mjs": "ชุดภาพ G1 · G2 · G3 · ความเร็ว",
  "03-dispatch.spec.mjs": "การจ่ายงาน G4 · ลองซ้ำ G5 · คิวเต็ม G6",
  "04-override.spec.mjs": "แก้สถานะ G8",
  "05-report.spec.mjs": "รายงานประจำวัน G9 · G10 · G11",
  "06-access.spec.mjs": "สิทธิ์การเห็นข้อมูล G12",
  "07-system.spec.mjs": "หน้าผล · telemetry · test API · Failover",
};

// Failures seen while writing and running the suite (all fixed; the final run above passes).
// Class: เว็บผิด = the system under test was wrong · แผนผิด = the Test Plan expected the wrong
// thing · สคริปต์ผิด = the Playwright script was wrong.
const INCIDENTS = [
  {
    date: "2026-12-18", tc: "TC-G4-1", cls: "สคริปต์ผิด",
    seen: "ลำดับหน่วยที่สคริปต์คาดไม่ตรงกับหน้าเว็บ (หน้าเว็บได้ `UUUUNUUUUNUUNN…`)",
    cause: "สคริปต์เลือกตำแหน่งงานปกติชิ้นที่ 2 แทนชิ้นที่ 3 ตอนคำนวณลำดับที่คาด · เว็บจ่ายงานถูกตาม G4",
    fix: "แก้ตัวคำนวณในสคริปต์ (หา index ของงานปกติชิ้นที่ 3) · รันซ้ำผ่าน",
  },
  {
    date: "2026-12-18", tc: "ทุกข้อที่ส่งภาพ (รอบเดียว)", cls: "เว็บผิด",
    seen: "ทุกรายการจบที่ `ERROR` · `nginx_access.log` เป็น 502 ทั้งหมด",
    cause: "หลัง rebuild container `mock-ai-0/1` ได้ IP ใหม่ แต่ NGINX ยังส่งไป IP เดิมที่ resolve ตอนเริ่ม",
    fix: "`nginx/templates/default.conf.template` ใช้ `resolver 127.0.0.11` + `zone` + `resolve` ให้ NGINX ตามชื่อ service ใหม่เอง · รันซ้ำผ่าน 61/61",
  },
  {
    date: "2026-12-18", tc: "TC-G2-1 และข้อที่กดดูผล", cls: "สคริปต์ผิด",
    seen: "ผ่าน แต่คำบรรยายใน GIF เขียน `กรอบ 0` ขณะที่ภาพมี 4 กรอบ",
    cause: "สคริปต์นับกรอบทันทีที่รูปโหลดเสร็จ ก่อนข้อมูลกรอบจาก `GET /api/items/:id` มาถึง",
    fix: "รอบรรทัด `กรอบ n` ก่อน แล้วตรวจว่าจำนวนกรอบ = n = จำนวนในชื่อไฟล์",
  },
  {
    date: "2026-12-18", tc: "TC-G5-2", cls: "สคริปต์ผิด",
    seen: "คาด 3 กรอบ ได้ 0 กรอบ",
    cause: "ตัวตรวจกรอบที่เพิ่มใหม่คาดจำนวนกรอบตามชื่อ `c3_b0_t0_poison` แต่รายการ `ERROR` ไม่มีผลนับจึงไม่มีกรอบ (เว็บถูก)",
    fix: "รายการที่ `data-status=ERROR` ต้องมี 0 กรอบ · รันซ้ำผ่าน",
  },
];

const nf = new Intl.NumberFormat("en-US");
const fmtTime = (iso) => new Date(iso).toLocaleString("sv-SE", { timeZone: "Asia/Bangkok" }).slice(0, 16);
const gifInfo = (id) => {
  const p = path.join(GIF_DIR, `${id}.gif`);
  return existsSync(p) ? statSync(p).size : null;
};

const tests = run.tests;
const passed = tests.filter((t) => t.status === "passed");
const failed = tests.filter((t) => t.status !== "passed");
const withGif = tests.filter((t) => gifInfo(t.id) !== null);
const gifOk = tests.filter((t) => (gifInfo(t.id) ?? Infinity) <= GIF_MAX_BYTES && t.seconds <= GIF_MAX_SECONDS);
const minimum = tests.filter((t) => MINIMUM.has(t.id));
const minimumPassed = minimum.filter((t) => t.status === "passed");
const totalSec = tests.reduce((s, t) => s + t.durationMs, 0) / 1000;
const pct = (a, b) => (b ? ((100 * a) / b).toFixed(1) : "0.0");

const exit = [
  ["E1 · Test Case ที่ผ่าน / ทั้งหมด", "= 100 %", `${passed.length}/${tests.length} = ${pct(passed.length, tests.length)} %`, passed.length === tests.length],
  ["E2 · Test Case ขั้นต่ำของไฟล์โจทย์ที่ผ่าน", `= ${MINIMUM.size}/${MINIMUM.size}`, `${minimumPassed.length}/${MINIMUM.size}`, minimumPassed.length === MINIMUM.size],
  ["E3 · Test Case ที่มี GIF", "= 100 %", `${withGif.length}/${tests.length}`, withGif.length === tests.length],
  ["E4 · GIF ที่อยู่ในเพดาน (≤ 3 MB และ ≤ 20 วินาที)", "= 100 %", `${gifOk.length}/${tests.length}`, gifOk.length === tests.length],
  ["E5 · ข้อที่ไม่ผ่านและยังไม่จัดสาเหตุ (เว็บผิด / แผนผิด / สคริปต์ผิด)", "= 0", `${failed.length}`, failed.length === 0],
];
const allExit = exit.every((e) => e[3]);

const L = [];
L.push("# TEST-REPORT · RoadCount (Track A ข้อ 1)", "");
L.push("> ไฟล์นี้สร้างจากผลรันจริงด้วย `cd hw/test/e2e && npx playwright test && npm run report` · อย่าแก้ตัวเลขด้วยมือ", "");
L.push("## 1. สรุป", "");
L.push(`- รันเมื่อ **${fmtTime(run.finished)}** (เวลาไทย) กับเว็บโหมดจำลอง \`AI_MODE=mock\` ที่ \`http://127.0.0.1:3430\` · ป้ายเครื่อง \`${tag}\``);
L.push(`- **ผ่าน ${passed.length}/${tests.length} Test Case** · ไม่ผ่าน ${failed.length} · ใช้เวลารวม ${(totalSec / 60).toFixed(1)} นาที (worker 1 ตัว เพราะใช้ฐานข้อมูลร่วมกัน)`);
L.push(`- Test Case ขั้นต่ำของไฟล์โจทย์ (★) ผ่าน ${minimumPassed.length}/${MINIMUM.size}`);
L.push(`- GIF ครบ ${withGif.length}/${tests.length} ข้อใน [\`hw/evidence/gif/\`](../evidence/gif/) · ใหญ่สุด ${nf.format(Math.max(...tests.map((t) => gifInfo(t.id) ?? 0)))} ไบต์ · ยาวสุด ${Math.max(...tests.map((t) => t.seconds)).toFixed(1)} วินาที`);
L.push(`- **ผลตาม Exit Criteria: ${allExit ? "ผ่านทุกข้อ" : "ยังไม่ผ่าน"}** (ตารางในข้อ 2)`, "");

L.push("## 2. Exit Criteria", "", "เกณฑ์ E1–E5 ตาม [TEST-PLAN.md](TEST-PLAN.md) ข้อ 5", "");
L.push("| เกณฑ์ | ต้องได้ | ได้จริง | ผล |", "|---|---|---|---|");
for (const [k, want, got, ok] of exit) L.push(`| ${k} | ${want} | ${got} | ${ok ? "✅ ผ่าน" : "❌ ไม่ผ่าน"} |`);
L.push("");

L.push("## 3. สภาพแวดล้อมและข้อมูลทดสอบ", "");
L.push("- เว็บ: `docker compose up -d` ใน `hw/app` (web · db · nginx · mock-ai-0 · mock-ai-1) ตาม `.env.example` · `ENABLE_TEST_API=1` · `BUG_MODE=0` · `MOCK_DELAY_MS=200`");
L.push("- Playwright 1.66.1 · Chromium · 1280 × 720 · `th-TH` · `Asia/Bangkok` · ทุกข้อเริ่มจาก `POST /api/test/reset` แล้วเข้าระบบผ่านหน้า `/login`");
L.push("- ภาพทดสอบสร้างใหม่ทุกรอบโดย `hw/test/fixtures/make_fixtures.py` ([TEST-DATA.md](../docs/TEST-DATA.md)): ชื่อไฟล์ที่ dataset มีจำนวนป้ายตรง ใช้ภาพถนนจริง (สุ่มด้วย seed ตายตัว) พร้อมกรอบจากป้าย · จำนวนที่ dataset ไม่มี ใช้ภาพถนนวาด");
L.push("- GIF: `gif-reporter.mjs` แปลงวิดีโอของแต่ละข้อเป็น GIF 10 fps กว้าง 960 px เก็บ 20 วินาทีสุดท้าย · แถบเขียวด้านบนบอกรหัส Test Case สิ่งที่คาด และสิ่งที่หน้าเว็บแสดง", "");

L.push("## 4. ผลรายข้อ", "");
L.push("★ = Test Case ขั้นต่ำของไฟล์โจทย์", "");
for (const [file, title] of Object.entries(GROUPS)) {
  const rows = tests.filter((t) => t.file === file);
  if (!rows.length) continue;
  L.push(`### ${title} (\`${file}\`)`, "");
  L.push("| Test Case | สิ่งที่ตรวจ | ผล | เวลา (วินาที) | GIF |", "|---|---|---|---|---|");
  for (const t of rows) {
    const what = t.title.slice(t.id.length + 1).replace(/\|/g, "\\|");
    const size = gifInfo(t.id);
    const gif = size === null ? "ไม่มี" : `[${t.id}.gif](../evidence/gif/${t.id}.gif) ${(size / 1048576).toFixed(2)} MB · ${t.seconds.toFixed(1)} s`;
    L.push(`| ${MINIMUM.has(t.id) ? "★ " : ""}${t.id} | ${what} | ${t.status === "passed" ? "✅ ผ่าน" : "❌ " + t.status} | ${(t.durationMs / 1000).toFixed(1)} | ${gif} |`);
  }
  L.push("");
}
const other = tests.filter((t) => !GROUPS[t.file]);
if (other.length) L.push(`มีผลจากไฟล์อื่น ${other.length} ข้อ: ${other.map((t) => t.id).join(", ")}`, "");

L.push("## 5. ข้อที่ไม่ผ่านและการจัดสาเหตุ", "");
if (failed.length === 0) {
  L.push(`**รอบสุดท้ายผ่านทุกข้อ (${passed.length}/${tests.length})** · ไม่มีข้อที่ต้องจัดสาเหตุ`, "");
} else {
  L.push("| Test Case | ข้อผิดพลาด | สาเหตุ (เว็บผิด / แผนผิด / สคริปต์ผิด) |", "|---|---|---|");
  for (const t of failed) L.push(`| ${t.id} | ${String(t.error || "").split("\n")[0].replace(/\|/g, "\\|").slice(0, 160)} | ยังไม่จัด |`);
  L.push("");
}
L.push("### ความผิดพลาดที่พบระหว่างเขียนชุดทดสอบ (แก้แล้วทั้งหมด)", "");
L.push("| วันที่ | Test Case | สาเหตุ | สิ่งที่เห็น | ต้นเหตุ | การแก้ |", "|---|---|---|---|---|---|");
for (const i of INCIDENTS) L.push(`| ${i.date} | ${i.tc} | **${i.cls}** | ${i.seen} | ${i.cause} | ${i.fix} |`);
const byClass = INCIDENTS.reduce((m, i) => ({ ...m, [i.cls]: (m[i.cls] || 0) + 1 }), {});
L.push("", `รวม: ${["เว็บผิด", "แผนผิด", "สคริปต์ผิด"].map((c) => `${c} ${byClass[c] || 0}`).join(" · ")}`, "");

if (real) {
  const rt = real.tests;
  L.push("## 6. เดโม่โหมด GPU บนเครื่อง (ไม่นับในชุดทดสอบ)", "");
  L.push("เว็บเปิดด้วย `docker-compose.gpu-demo.yml` ให้ dispatcher เรียกโมเดลจริง (`hw/app/ai/serve/run_local.sh` · โมเดลซ้อมจาก rehearsal) แทน mock-ai · รันด้วย `REAL=1 npx playwright test` · ตรวจว่าเว็บแสดงจำนวนเท่ากับที่ model server ตอบเมื่อเรียกตรง และวาดกรอบเท่าจำนวนที่นับ");
  L.push("", "| Test Case | ผล | GIF |", "|---|---|---|");
  for (const t of rt) L.push(`| ${t.id} | ${t.status === "passed" ? "✅ ผ่าน" : "❌ " + t.status} | [${t.id}.gif](../evidence/gif-gpu-demo/${t.id}.gif) |`);
  L.push("", "ผลนี้ยืนยันเส้นทางเว็บ → โมเดลจริง → กรอบบนหน้าเว็บ · ความแม่นของการนับวัดในระยะ M3/C2 ด้วยโมเดลที่เทรนบน GPU", "");
}

writeFileSync(OUT, L.join("\n"));
console.log(`wrote ${path.relative(ROOT, OUT)} · ${passed.length}/${tests.length} passed · exit criteria ${allExit ? "met" : "NOT met"}`);
