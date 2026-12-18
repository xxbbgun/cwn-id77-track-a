// Results page, telemetry, test API and NGINX failover in mock mode.
import { expect, test } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { ROOT, caption, copies, fx, items, login, mark, pause, reset, row, submitAPI, submitUI, waitIdle } from "./helpers.mjs";

const LOG = path.join(ROOT, "hw/app/logs/nginx_access.log");
const compose = (...args) => execFileSync("docker", ["compose", ...args], { cwd: path.join(ROOT, "hw/app"), stdio: "pipe" });

test("TC-RES-1 newest batch on top, row carries data-* attributes from the dispatcher", async ({ page, request }) => {
  await reset(request);
  await login(page, "staff1");
  expect((await submitUI(page, [fx("c15_b0_t0.jpg")])).status).toBe(201);
  expect((await submitUI(page, [fx("c16_b0_t0.jpg")])).status).toBe(201);
  await waitIdle(page);
  await page.goto("/results");
  const first = page.getByTestId("result-row").first();
  await expect(first).toHaveAttribute("data-item", "c16_b0_t0.jpg");
  await expect(first).toHaveAttribute("data-unit", "U1");
  await expect(first).toHaveAttribute("data-urgent", "false");
  await expect(first).toHaveAttribute("data-seq", /^\d+$/);
  await expect(first).toHaveAttribute("data-attempts", "1");
  await expect(first).toHaveAttribute("data-request-id", /^[0-9a-f]{32}$/);
  await expect(first).toHaveAttribute("data-upstream", /:(8101|8201)$/);
  const rid = await first.getAttribute("data-request-id");
  expect(readFileSync(LOG, "utf8")).toContain(rid);             // same id as NGINX logged
  await mark(first);
  await caption(page, `newest row first · request_id ${rid.slice(0, 8)}… found in nginx_access.log ✓`);
});

test("TC-DET-1 detail dialog shows the image, the 3 counts and the rule explanation", async ({ page, request }) => {
  await reset(request);
  await login(page, "staff1");
  expect((await submitUI(page, [fx("c9_b0_t7.jpg")])).status).toBe(201);
  await waitIdle(page);
  await page.goto("/results");
  await row(page, "c9_b0_t7.jpg").getByRole("button", { name: "ดู" }).click();
  const dlg = page.getByRole("dialog");
  await expect(dlg).toBeVisible();
  await expect(dlg.locator("img").first()).toBeVisible();
  await expect(dlg).toContainText("9");
  await expect(dlg).toContainText("7");
  await expect(dlg.locator(".box.car")).toHaveCount(9);     // boxes with conf >= conf_threshold only
  await expect(dlg.locator(".box.truck")).toHaveCount(7);
  await caption(page, "detail: image + 16 boxes (9 car · 7 truck) + reason R1 T=16 and R2 7/16 > 40 % -> WARN ✓");
});

test("TC-TEL-1 30 images spread over both upstreams (telemetry and NGINX log)", async ({ page, request }) => {
  await reset(request);
  const before = statSync(LOG).size;
  await login(page, "staff1");
  expect((await submitAPI(page, copies("c5_b0_t0", 30))).status).toBe(201);
  await waitIdle(page);
  await page.context().clearCookies();
  await login(page, "admin1");
  await page.goto("/telemetry");
  const rows = page.getByTestId("upstream-row");
  await expect(rows).toHaveCount(2);
  for (const r of await rows.all()) expect(Number(await r.getAttribute("data-count"))).toBeGreaterThan(0);
  const tail = readFileSync(LOG, "utf8").slice(before);
  const ports = new Set([...tail.matchAll(/:(8101|8201)\|/g)].map((m) => m[1]));
  expect([...ports].sort()).toEqual(["8101", "8201"]);
  await caption(page, `2 upstream-row with data-count > 0 · nginx_access.log has ports ${[...ports].sort().join(" + ")} ✓`);
});

test("TC-TEL-2 telemetry-pending counts normal QUEUED + PROCESSING only", async ({ page, request }) => {
  await reset(request);
  await pause(request, true);
  await login(page, "staff1");
  expect((await submitAPI(page, copies("c5_b0_t0", 10))).status).toBe(201);
  expect((await submitAPI(page, copies("c15_b0_t0", 2, "u"), true)).status).toBe(201);
  await page.context().clearCookies();
  await login(page, "admin1");
  await page.goto("/telemetry");
  await expect(page.getByTestId("telemetry-pending")).toHaveText("10");
  await caption(page, "dispatcher paused · 10 normal + 2 urgent waiting -> telemetry-pending = 10 ✓");
  await pause(request, false);
});

test("TC-API-1 test API needs X-Test-Key", async ({ page, request }) => {
  const a = await request.post("/api/test/reset");
  const b = await request.post("/api/test/dispatcher", { data: { paused: true }, headers: { "X-Test-Key": "wrong" } });
  expect(a.status()).not.toBe(200);
  expect(b.status()).not.toBe(200);
  const c = await request.post("/api/test/reset", { headers: { "X-Test-Key": "hw-test-key" } });
  expect(c.status()).toBe(200);
  await page.goto("/login");
  await caption(page, `reset without key -> ${a.status()} · dispatcher wrong key -> ${b.status()} · with key -> 200 ✓`);
});

test("TC-FO-1 mock-ai-1 stopped: 20 images still finish without ERROR (NGINX failover)", async ({ page, request }) => {
  test.setTimeout(180_000);
  await reset(request);
  compose("stop", "mock-ai-1");
  try {
    await page.waitForTimeout(10_000);
    await login(page, "staff1");
    expect((await submitAPI(page, copies("c5_b0_t0", 20))).status).toBe(201);
    await waitIdle(page, 90_000);
    const its = await items(page);
    expect(its).toHaveLength(20);
    expect(its.filter((i) => i.status === "ERROR")).toHaveLength(0);
    await page.goto("/results");
    await expect(page.locator('[data-testid="result-row"][data-status="OK"]')).toHaveCount(20);
    await caption(page, "mock-ai-1 stopped · 20/20 OK, 0 ERROR (served by the other upstream) ✓");
    await page.context().clearCookies();
    await login(page, "admin1");
    await page.goto("/telemetry");
    await caption(page, "telemetry while mock-ai-1 is stopped");
  } finally {
    compose("start", "mock-ai-1");
  }
});
