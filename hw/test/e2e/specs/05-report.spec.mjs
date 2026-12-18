// Daily report: G9 ok-rate · G10 red below 70.0 · G11 CSV. Data is created for U1 today
// (c5_b0_t0 = OK, c16_b0_t0 = WARN, 640x319 = INVALID), then read by reviewer1.
import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { caption, fx, items, login, reportRow, reset, row, seedCounts, submitUI } from "./helpers.mjs";

async function asReviewer(page) {
  await page.context().clearCookies();
  await login(page, "reviewer1");
}

async function seeded(page, request, counts) {
  await reset(request);
  await login(page, "staff1");
  await seedCounts(page, counts);
  await asReviewer(page);
}

async function expectRow(page, unit, attrs) {
  const r = await reportRow(page, unit);
  for (const [k, v] of Object.entries(attrs)) await expect(r).toHaveAttribute(`data-${k}`, String(v));
  return r;
}

test("TC-G9-1 ok-rate excludes INVALID: OK 2 · WARN 1 · INVALID 1 -> 66.7", async ({ page, request }) => {
  await seeded(page, request, { ok: 2, warn: 1, invalid: 1 });
  await expectRow(page, "U1", { "ok-rate": "66.7", total: 4, "n-ok": 2, "n-warn": 1, "n-invalid": 1 });
  await caption(page, "U1 OK 2 · WARN 1 · INVALID 1 -> data-ok-rate=66.7 (INVALID not counted) ✓");
});

test("TC-G9-2 OK 7 · WARN 3 -> 70.0", async ({ page, request }) => {
  await seeded(page, request, { ok: 7, warn: 3 });
  await expectRow(page, "U1", { "ok-rate": "70.0", total: 10 });
  await caption(page, "U1 OK 7 · WARN 3 -> data-ok-rate=70.0 ✓");
});

test("TC-G9-3 no finished item -> NA", async ({ page, request }) => {
  await reset(request);
  await asReviewer(page);
  await expectRow(page, "U1", { "ok-rate": "NA", total: 0 });
  await expectRow(page, "U2", { "ok-rate": "NA", total: 0 });
  await caption(page, "empty day -> data-ok-rate=NA for U1 and U2 ✓");
});

test("TC-G9-4 ok-rate uses the status after override: 7/10 -> 6/10 = 60.0", async ({ page, request }) => {
  await seeded(page, request, { ok: 7, warn: 3 });
  await expectRow(page, "U1", { "ok-rate": "70.0" });
  const okItem = (await items(page)).find((i) => i.status === "OK");
  const r = await page.request.post(`/api/results/${okItem.id}/override`, { data: { status: "WARN", reason: "ตรวจซ้ำแล้วรถแน่นกว่าที่นับ" } });
  expect(r.status()).toBe(200);
  await expectRow(page, "U1", { "ok-rate": "60.0", "n-ok": 6, "n-warn": 4 });
  await caption(page, "after 1 override OK -> WARN: data-ok-rate 70.0 -> 60.0 ✓");
});

test("TC-G10-1 OK 51 · WARN 22 = 69.9 -> red", async ({ page, request }) => {
  await seeded(page, request, { ok: 51, warn: 22 });
  await expectRow(page, "U1", { "ok-rate": "69.9", alert: "red" });
  await caption(page, "51/73 = 69.86 -> 69.9 -> data-alert=red ✓");
});

test("TC-G10-2 OK 7 · WARN 3 = 70.0 -> not red", async ({ page, request }) => {
  await seeded(page, request, { ok: 7, warn: 3 });
  await expectRow(page, "U1", { "ok-rate": "70.0", alert: "none" });
  await caption(page, "7/10 = 70.0 -> data-alert=none ✓");
});

test("TC-G10-3 OK 54 · WARN 23 = 70.1 -> not red", async ({ page, request }) => {
  await seeded(page, request, { ok: 54, warn: 23 });
  await expectRow(page, "U1", { "ok-rate": "70.1", alert: "none" });
  await caption(page, "54/77 = 70.13 -> 70.1 -> data-alert=none ✓");
});

test("TC-G11-1 CSV has the column order and the same numbers as report-row", async ({ page, request }) => {
  await seeded(page, request, { ok: 2, warn: 1, invalid: 1 });
  const r = await reportRow(page, "U1");
  const dl = page.waitForEvent("download");
  await page.getByTestId("report-export-csv").click();
  const lines = readFileSync(await (await dl).path(), "utf8").trim().split(/\r?\n/);
  expect(lines[0]).toBe("date,unit,total,ok,warn,alert,invalid,error,ok_rate");
  const u1 = lines.slice(1).map((l) => l.split(",")).find((c) => c[1] === "U1");
  const a = (k) => r.getAttribute(`data-${k}`);
  expect(u1.slice(2)).toEqual([await a("total"), await a("n-ok"), await a("n-warn"), await a("n-alert"),
    await a("n-invalid"), await a("n-error"), await a("ok-rate")]);
  await caption(page, `CSV header ok · U1 line "${u1.join(",")}" equals report-row ✓`);
});
