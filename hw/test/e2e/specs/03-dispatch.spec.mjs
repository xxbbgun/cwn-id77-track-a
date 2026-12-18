// Dispatcher rules: G4 urgent 4 : 1 (data-seq) · G5 retry 3 times · G6 cap 200 -> 429 Retry-After.
import { expect, test } from "@playwright/test";
import { caption, copies, expectStatus, fx, items, login, mark, pause, reset, row, submitAPI, submitUI, waitIdle } from "./helpers.mjs";

test.beforeEach(async ({ page, request }) => {
  await reset(request);
  await login(page, "staff1");
});

/** urgent/normal letters in data-seq order, e.g. "UUUUNUUUUNUUNNNNNNNN" */
async function pickOrder(page) {
  const its = (await items(page)).filter((i) => i.seq != null).sort((a, b) => a.seq - b.seq);
  return its.map((i) => (i.urgent ? "U" : "N")).join("");
}

async function showSeq(page) {
  await page.goto("/results");
  await page.evaluate(() => {
    for (const tr of document.querySelectorAll('[data-testid="result-row"]')) {
      const td = tr.querySelector("td");
      if (td) td.insertAdjacentHTML("afterbegin", `<b style="color:#b91c1c">seq ${tr.dataset.seq} ${tr.dataset.urgent === "true" ? "URGENT" : "normal"} · </b>`);
    }
  });
}

test("TC-G4-1 urgent first, at most 4 urgent in a row while normal items wait", async ({ page, request }) => {
  await pause(request, true);
  expect((await submitAPI(page, copies("c5_b0_t0", 10, "nm"))).status).toBe(201);
  expect((await submitUI(page, copies("c15_b0_t0", 5, "ua"), true)).status).toBe(201);
  expect((await submitUI(page, copies("c15_b0_t0", 5, "ub"), true)).status).toBe(201);
  await pause(request, false);
  await waitIdle(page);
  const order = await pickOrder(page);
  expect(order).not.toMatch(/U{5}(?=.*N)/);            // never 5 urgent in a row while a normal one waits
  const thirdNormal = [...order].reduce((acc, c, i) => (c === "N" ? [...acc, i] : acc), [])[2];
  expect(thirdNormal).toBeGreaterThan(order.lastIndexOf("U"));   // every urgent item before the 3rd normal one
  expect(order).toBe("UUUUNUUUUNUUNNNNNNNN");
  await showSeq(page);
  await caption(page, `data-seq order ${order} (expected UUUUNUUUUNUUNNNNNNNN) ✓`);
});

test("TC-G4-2 with no normal item waiting, urgent items may run more than 4 in a row", async ({ page, request }) => {
  await pause(request, true);
  expect((await submitUI(page, copies("c15_b0_t0", 5, "ua"), true)).status).toBe(201);
  expect((await submitUI(page, copies("c15_b0_t0", 5, "ub"), true)).status).toBe(201);
  await pause(request, false);
  await waitIdle(page);
  const order = await pickOrder(page);
  expect(order).toBe("UUUUUUUUUU");
  await showSeq(page);
  await caption(page, `10 urgent picked in a row (${order}) ✓`);
});

test("TC-G5-1 fail2 fails twice then succeeds: normal result, data-attempts=3", async ({ page }) => {
  expect((await submitUI(page, [fx("c3_b0_t0_fail2.jpg"), fx("c5_b0_t0.jpg")])).status).toBe(201);
  await waitIdle(page);
  const r = await expectStatus(page, "c3_b0_t0_fail2.jpg", "OK");
  await expect(r).toHaveAttribute("data-attempts", "3");
  await expect(row(page, "c5_b0_t0.jpg")).toHaveAttribute("data-status", "OK");
  await caption(page, "fail2 -> OK with data-attempts=3 · other item OK ✓");
});

test("TC-G5-2 poison fails 3 times: ERROR, data-attempts=3, no 4th attempt", async ({ page }) => {
  expect((await submitUI(page, [fx("c3_b0_t0_poison.jpg"), fx("c5_b0_t0.jpg")])).status).toBe(201);
  await waitIdle(page);
  const r = await expectStatus(page, "c3_b0_t0_poison.jpg", "ERROR");
  await expect(r).toHaveAttribute("data-attempts", "3");
  await page.waitForTimeout(3000); // a 4th attempt would show up here
  await page.reload();
  await expect(row(page, "c3_b0_t0_poison.jpg")).toHaveAttribute("data-attempts", "3");
  await expect(row(page, "c5_b0_t0.jpg")).toHaveAttribute("data-status", "OK");
  await caption(page, "poison -> ERROR, data-attempts=3 after waiting 3 s · other item OK ✓");
});

async function fill180(page, request) {
  await pause(request, true);
  for (let b = 0; b < 6; b++) expect((await submitAPI(page, copies("c5_b0_t0", 30, `p${b}`))).status).toBe(201);
}

test("TC-G6-1 P + n = 199 and P + n = 200 are accepted", async ({ page, request }) => {
  await fill180(page, request);
  expect((await submitAPI(page, copies("c5_b0_t0", 19, "q"))).status).toBe(201);      // 180 + 19 = 199
  const r = await submitUI(page, [fx("c15_b0_t0.jpg")]);                               // 199 + 1 = 200
  expect(r.status).toBe(201);
  await page.goto("/telemetry").catch(() => {});
  await page.goto("/results");
  await expect(page.getByTestId("result-row")).toHaveCount(200);
  await caption(page, "P+n=199 -> 201 · P+n=200 -> 201 · 200 items waiting ✓");
});

test("TC-G6-2 P + n = 201 is refused with HTTP 429 and Retry-After: 60", async ({ page, request }) => {
  await fill180(page, request);
  expect((await submitAPI(page, copies("c5_b0_t0", 20, "q"))).status).toBe(201);      // P = 200
  const r = await submitUI(page, [fx("c15_b0_t0.jpg")]);                               // 200 + 1 = 201
  expect(r.status).toBe(429);
  expect(r.retryAfter).toBe("60");
  await expect(page.getByTestId("submit-error")).not.toBeEmpty();
  expect((await items(page)).length).toBe(200);
  await caption(page, `P+n=201 -> HTTP 429 · Retry-After: ${r.retryAfter} · submit-error shown · nothing stored ✓`);
});

test("TC-G6-3 urgent batch is still accepted when the normal queue is full", async ({ page, request }) => {
  await fill180(page, request);
  expect((await submitAPI(page, copies("c5_b0_t0", 20, "q"))).status).toBe(201);      // P = 200
  const r = await submitUI(page, [fx("c16_b0_t0.jpg")], true);
  expect(r.status).toBe(201);
  await page.goto("/results");
  const u = page.locator('[data-testid="result-row"][data-urgent="true"]');
  await expect(u).toHaveCount(1);
  await mark(u);
  await caption(page, "P=200 · urgent batch -> HTTP 201 (not counted in G6) ✓");
});
