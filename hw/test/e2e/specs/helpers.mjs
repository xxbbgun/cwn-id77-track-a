// Shared steps for the RoadCount Test Cases. Every Test Case starts from POST /api/test/reset,
// logs in through the UI, and ends on a page that shows its result (that frame ends the GIF).
import { expect, test } from "@playwright/test";
import { copyFileSync, mkdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, "../../../..");
export const FIX = path.join(ROOT, "hw/test/fixtures/out");
export const TMP = path.join(ROOT, "hw/test/e2e/.tmp/files");
export const PASSWORD = "Hw-test-pass";
const TEST_KEY = { "X-Test-Key": "hw-test-key" };

export const fx = (name) => path.join(FIX, name);

/** n copies of a fixture with distinct names, e.g. copies("c5_b0_t0", 30) -> c5_b0_t0_n01.jpg ... */
export function copies(base, n, tag = "n") {
  mkdirSync(TMP, { recursive: true });
  const out = [];
  for (let i = 1; i <= n; i++) {
    const p = path.join(TMP, `${base}_${tag}${String(i).padStart(2, "0")}.jpg`);
    copyFileSync(fx(`${base}.jpg`), p);
    out.push(p);
  }
  return out;
}

export async function reset(request) {
  const r = await request.post("/api/test/reset", { headers: TEST_KEY });
  expect(r.status()).toBe(200);
}

export async function pause(request, paused) {
  const r = await request.post("/api/test/dispatcher", { headers: TEST_KEY, data: { paused } });
  expect(r.status()).toBe(200);
}

export async function login(page, user, password = PASSWORD) {
  await page.goto("/login");
  await page.getByTestId("login-username").fill(user);
  await page.getByTestId("login-password").fill(password);
  await page.getByTestId("login-submit").click();
  if (password === PASSWORD) await expect(page).not.toHaveURL(/\/login/);
}

/** Submit through the /submit form. Returns {ok, error}. */
export async function submitUI(page, files, urgent = false, { show = false } = {}) {
  await page.goto("/submit");
  await page.getByTestId("submit-files").setInputFiles(files);
  if (urgent) await page.getByTestId("submit-urgent").check();
  // show: caption what is being sent (name · exact bytes · type) before pressing send, so the
  // GIF of a G1/G2/G3 boundary case shows the input, then the HTTP answer.
  if (show) await caption(page, `ส่ง${urgent ? " (ด่วน)" : ""}: ${describeFiles(files)}`);
  const resp = page.waitForResponse((r) => r.url().endsWith("/api/batches") && r.request().method() === "POST");
  await page.getByTestId("submit-send").click();
  const r = await resp;
  if (show) await caption(page, `HTTP ${r.status()}${r.status() === 201 ? " รับทั้งชุด" : " ปฏิเสธทั้งชุด"}`);
  return { status: r.status(), retryAfter: r.headers()["retry-after"] ?? null };
}

const nf = new Intl.NumberFormat("en-US");
const TYPE = { ".jpg": "JPG", ".jpeg": "JPG", ".png": "PNG", ".gif": "GIF" };
/** "c4_b0_t0_size_max-1.jpg 5,242,879 ไบต์ JPG" for up to 3 files, a summary for more. */
export function describeFiles(files) {
  const one = (f) => `${path.basename(f)} ${nf.format(statSync(f).size)} ไบต์ ${TYPE[path.extname(f).toLowerCase()] || path.extname(f)}`;
  if (files.length <= 3) return files.map(one).join(" + ");
  const total = files.reduce((s, f) => s + statSync(f).size, 0);
  return `${files.length} ไฟล์ (${path.basename(files[0])} …) รวม ${nf.format(total)} ไบต์`;
}

/** Submit through the API with the page's session (bulk data for G6 / G9 / G10). */
export async function submitAPI(page, files, urgent = false) {
  const fd = new FormData();
  for (const f of files) fd.append("files", new Blob([readFileSync(f)], { type: f.endsWith(".png") ? "image/png" : "image/jpeg" }), path.basename(f));
  fd.append("urgent", urgent ? "true" : "false");
  const r = await page.request.post("/api/batches", { multipart: fd });
  return { status: r.status(), retryAfter: r.headers()["retry-after"] ?? null };
}

export async function items(page) {
  const r = await page.request.get("/api/results");
  return (await r.json()).items;
}

export async function waitIdle(page, timeoutMs = 60_000) {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const busy = (await items(page)).filter((i) => ["QUEUED", "PROCESSING"].includes(i.status)).length;
    if (busy === 0) return;
    await page.waitForTimeout(300);
  }
  throw new Error("items still QUEUED/PROCESSING");
}

export const row = (page, item) => page.locator(`[data-testid="result-row"][data-item="${item}"]`);

/** Click "ดู" on the row of `item`: the dialog shows the image, the 3 counts and why it got
 *  its status. Hold it for the GIF, then close it. */
export async function viewResult(page, item, note = "") {
  const r = row(page, item).first();
  await r.getByRole("button", { name: "ดู" }).click();
  const dlg = page.getByRole("dialog");
  await expect(dlg).toBeVisible();
  await expect(dlg.locator("img").first()).toBeVisible();
  await page.waitForFunction(() => document.querySelector('[role="dialog"] img')?.complete);
  // The boxes come from GET /api/items/:id, which can finish after the image: wait for the
  // "กรอบ n" line (rendered with the boxes) and count only when it agrees with the drawn boxes.
  const line = dlg.locator(".detail-img p.muted");
  await expect(line).toContainText(/กรอบ \d+/);
  const n = Number((await line.textContent()).match(/กรอบ (\d+)/)[1]);
  await expect(dlg.locator(".box")).toHaveCount(n);
  // Mock mode: a name outside c<car>_b<bus>_t<truck> gets c5_b0_t0 with a warning and no boxes.
  const fromName = /^c\d+_b\d+_t\d+(?=$|\D)/i.test(item);
  await expect(dlg.locator(".mock-warn")).toHaveCount(fromName ? 0 : 1);
  // ERROR items have no answer (poison / upstream failure): nothing to draw.
  const failed = (await r.getAttribute("data-status")) === "ERROR";
  if (!fromName || failed) expect(n).toBe(0);
  else expect(n).toBe(item.match(/^c(\d+)_b(\d+)_t(\d+)/i).slice(1).reduce((s, v) => s + Number(v), 0));
  const why = fromName ? "" : " · ชื่อไม่ตรงรูปแบบ: ค่าตั้งต้น c5_b0_t0 ไม่วาดกรอบ";
  await caption(page, `ดูผล ${item} · กรอบ ${n}${why}${note ? " · " + note : ""}`);
  await dlg.getByRole("button", { name: "ปิด" }).click();
  await expect(dlg).toBeHidden();
}

/** Open /results and wait until the row of `item` has `status`, then open its detail. */
export async function expectStatus(page, item, status, { view = true } = {}) {
  if (!page.url().endsWith("/results")) await page.goto("/results");
  const r = row(page, item).first();
  await expect(r).toHaveAttribute("data-status", status);
  await r.scrollIntoViewIfNeeded();
  await mark(r);
  await caption(page, `${item}: expected ${status} · data-status=${await r.getAttribute("data-status")} ✓`);
  if (view) await viewResult(page, item, `status ${status}`);
  return r;
}

export async function hold(page, ms = 1000) {
  await page.waitForTimeout(ms);
}

/** Banner on top of the page with the Test Case id, what was expected and what the page shows.
 *  Shown at the end of every Test Case so the last frames of the GIF explain the result. */
export async function caption(page, text) {
  const id = test.info().title.split(" ")[0];
  await page.evaluate(([id, text]) => {
    document.getElementById("tc-caption")?.remove();
    const d = document.createElement("div");
    d.id = "tc-caption";
    d.textContent = `${id} · ${text}`;
    Object.assign(d.style, { position: "fixed", top: "0", left: "0", right: "0", zIndex: "99999",
      background: "#14532d", color: "#fff", font: "600 18px/1.4 system-ui, sans-serif", padding: "10px 16px" });
    document.body.appendChild(d);
  }, [id, text]);
  await page.waitForTimeout(1500);
}

async function mark(locator) {
  await locator.evaluate((el) => { for (const td of el.querySelectorAll("td")) td.style.background = "#fde68a"; });
}

/** Bulk-create today's items for unit U1 so that the report shows the given counts. */
export async function seedCounts(page, { ok = 0, warn = 0, invalid = 0 }) {
  const files = [...copies("c5_b0_t0", ok, "ok"), ...copies("c16_b0_t0", warn, "wn"),
    ...copies("c5_b0_t0_h319", invalid, "iv")];
  for (let i = 0; i < files.length; i += 30) {
    const r = await submitAPI(page, files.slice(i, i + 30));
    expect(r.status).toBe(201);
  }
  await waitIdle(page);
}

export { mark };

export async function reportRow(page, unit) {
  await page.goto("/report");
  const r = page.locator(`[data-testid="report-row"][data-unit="${unit}"]`);
  await expect(r).toBeVisible();
  await mark(r);
  return r;
}
