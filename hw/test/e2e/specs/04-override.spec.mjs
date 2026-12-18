// G8 override: reviewer only · reason >= 10 characters after trim · original status kept.
import { expect, test } from "@playwright/test";
import { caption, expectStatus, fx, items, login, mark, reset, row, submitUI, waitIdle } from "./helpers.mjs";

async function oneOkItem(page, request) {
  await reset(request);
  await login(page, "staff1");
  expect((await submitUI(page, [fx("c15_b0_t0.jpg")])).status).toBe(201);
  await waitIdle(page);
  await page.context().clearCookies();
  await login(page, "reviewer1");
  await expectStatus(page, "c15_b0_t0.jpg", "OK");
}

async function override(page, reason) {
  await row(page, "c15_b0_t0.jpg").getByTestId("override-open").click();
  await page.getByTestId("override-status").selectOption("WARN");
  await page.getByTestId("override-reason").fill(reason);
  const resp = page.waitForResponse((r) => r.url().includes("/override"));
  await page.getByTestId("override-submit").click();
  return (await resp).status();
}

test("TC-G8-1 reason of 9 characters (after trimming) is refused", async ({ page, request }) => {
  await oneOkItem(page, request);
  expect(await override(page, "  รถติดหนัก  ")).toBe(400);
  await expect(page.getByTestId("override-error")).not.toBeEmpty();
  await caption(page, `reason "รถติดหนัก" (9 chars) -> HTTP 400 · override-error shown`);
  await page.keyboard.press("Escape");
  await page.reload();
  await expect(row(page, "c15_b0_t0.jpg")).toHaveAttribute("data-status", "OK");
  await mark(row(page, "c15_b0_t0.jpg"));
  await caption(page, "status still OK ✓");
});

test("TC-G8-2 reason of 10 characters is accepted, original status kept", async ({ page, request }) => {
  await oneOkItem(page, request);
  expect(await override(page, "รถติดหนักม")).toBe(200);
  await page.reload();
  const r = row(page, "c15_b0_t0.jpg");
  await expect(r).toHaveAttribute("data-status", "WARN");
  await expect(r).toHaveAttribute("data-original-status", "OK");
  await mark(r);
  await caption(page, "10 chars -> HTTP 200 · data-status=WARN · data-original-status=OK ✓");
});

test("TC-G8-3 reason of 11 characters is accepted", async ({ page, request }) => {
  await oneOkItem(page, request);
  expect(await override(page, "รถติดหนักมา")).toBe(200);
  await page.reload();
  const r = row(page, "c15_b0_t0.jpg");
  await expect(r).toHaveAttribute("data-status", "WARN");
  await expect(r).toHaveAttribute("data-original-status", "OK");
  const id = (await items(page))[0].id;
  const detail = await (await page.request.get(`/api/items/${id}`)).json();
  expect(JSON.stringify(detail)).toContain("reviewer1");   // who changed it is stored
  await mark(r);
  await caption(page, "11 chars -> HTTP 200 · WARN · original OK · override by reviewer1 recorded ✓");
});

test("TC-G8-4 staff1 sees no override button and the API refuses with 403", async ({ page, request }) => {
  await reset(request);
  await login(page, "staff1");
  expect((await submitUI(page, [fx("c15_b0_t0.jpg")])).status).toBe(201);
  await expectStatus(page, "c15_b0_t0.jpg", "OK");
  await expect(page.getByTestId("override-open")).toHaveCount(0);
  const id = (await items(page))[0].id;
  const r = await page.request.post(`/api/results/${id}/override`, { data: { status: "WARN", reason: "รถติดหนักมาก" } });
  expect(r.status()).toBe(403);
  await caption(page, `staff1: 0 override-open buttons · POST override -> HTTP ${r.status()} ✓`);
});
