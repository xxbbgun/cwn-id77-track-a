// G12 access rights. A user without the right is sent back to /login or gets 403.
import { expect, test } from "@playwright/test";
import { caption, fx, items, login, mark, reset, submitUI, waitIdle } from "./helpers.mjs";

async function twoUnits(page, request) {
  await reset(request);
  await login(page, "staff1");
  expect((await submitUI(page, [fx("c15_b0_t0.jpg")])).status).toBe(201);
  await page.context().clearCookies();
  await login(page, "staff2");
  expect((await submitUI(page, [fx("c16_b0_t0.jpg")])).status).toBe(201);
  await waitIdle(page);
}

const deniedTo = async (page, path) => {
  const resp = await page.goto(path);
  const url = page.url();
  expect(url.includes("/login") || resp.status() === 403).toBeTruthy();
  return url.includes("/login") ? "/login" : `HTTP ${resp.status()}`;
};

test("TC-G12-1 staff2 sees only U2 rows", async ({ page, request }) => {
  await twoUnits(page, request);
  await page.goto("/results");
  await expect(page.locator('[data-testid="result-row"][data-unit="U2"]')).toHaveCount(1);
  await expect(page.locator('[data-testid="result-row"][data-unit="U1"]')).toHaveCount(0);
  expect((await items(page)).every((i) => i.unit === "U2")).toBeTruthy();
  await caption(page, "staff2: 1 row of U2 · 0 rows of U1 (page and API) ✓");
});

test("TC-G12-2 admin1 cannot submit, see results or override", async ({ page }) => {
  await login(page, "admin1");
  const a = await deniedTo(page, "/submit");
  const b = await deniedTo(page, "/results");
  const api = await page.request.post("/api/batches", { multipart: { urgent: "false" } });
  expect(api.status()).toBe(403);
  const ov = await page.request.post("/api/results/1/override", { data: { status: "OK", reason: "ทดสอบสิทธิ์ผู้ดูแล" } });
  expect(ov.status()).toBe(403);
  await page.goto("/telemetry");
  await caption(page, `admin1: /submit -> ${a} · /results -> ${b} · POST batches 403 · override 403 · /telemetry allowed ✓`);
});

test("TC-G12-3 staff1 cannot open /telemetry or /report", async ({ page }) => {
  await login(page, "staff1");
  const a = await deniedTo(page, "/telemetry");
  const b = await deniedTo(page, "/report");
  await caption(page, `staff1: /telemetry -> ${a} · /report -> ${b} ✓`);
});

test("TC-G12-4 reviewer1 sees every unit and opens the report", async ({ page, request }) => {
  await twoUnits(page, request);
  await page.context().clearCookies();
  await login(page, "reviewer1");
  await page.goto("/results");
  for (const u of ["U1", "U2"]) {
    const r = page.locator(`[data-testid="result-row"][data-unit="${u}"]`);
    await expect(r).toHaveCount(1);
    await mark(r);
  }
  await caption(page, "reviewer1: rows of U1 and U2 visible ✓");
  await page.goto("/report");
  await expect(page.getByTestId("report-row")).toHaveCount(2);
  await caption(page, "reviewer1: /report with 2 report-row ✓");
});
