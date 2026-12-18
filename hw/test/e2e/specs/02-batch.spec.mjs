// Batch checks G1 (size) · G2 (file type and bytes) · G3 (urgent) and throughput NFR-07.
// A rejected batch must show submit-error and store no item.
import { expect, test } from "@playwright/test";
import { caption, copies, describeFiles, expectStatus, fx, items, login, reset, row, submitUI, viewResult, waitIdle } from "./helpers.mjs";

async function rejected(page, files, urgent = false) {
  const r = await submitUI(page, files, urgent, { show: true });
  expect(r.status).toBe(400);
  await expect(page.getByTestId("submit-error")).not.toBeEmpty();
  expect((await items(page)).length).toBe(0);
  await caption(page, `${files.length} file(s) -> HTTP 400, submit-error "${(await page.getByTestId("submit-error").textContent()).slice(0, 60)}"`);
  await page.goto("/results");
  await expect(page.getByTestId("result-row")).toHaveCount(0);
  await caption(page, "หน้าผล: 0 รายการ (ทั้งชุดไม่ถูกบันทึก) ✓");
}

async function accepted(page, files, urgent = false) {
  const r = await submitUI(page, files, urgent, { show: true });
  expect(r.status).toBe(201);
  await page.goto("/results");
  await expect(page.getByTestId("result-row")).toHaveCount(files.length);
  await waitIdle(page);
  await viewResult(page, (await items(page))[0].filename, `${files.length} รายการถูกบันทึก`);
  await caption(page, `${describeFiles(files)} → HTTP 201 · ${files.length} รายการบนหน้าผล ✓`);
}

test.beforeEach(async ({ page, request }) => {
  await reset(request);
  await login(page, "staff1");
});

test("TC-G1-1 batch of 0 images is refused", async ({ page }) => {
  await page.goto("/submit");
  const resp = page.waitForResponse((r) => r.url().endsWith("/api/batches"));
  await page.getByTestId("submit-send").click();
  expect((await resp).status()).toBe(400);
  await expect(page.getByTestId("submit-error")).not.toBeEmpty();
  expect((await items(page)).length).toBe(0);
  await caption(page, "0 files -> HTTP 400 and submit-error ✓");
});

test("TC-G1-2 batch of 30 images is accepted (30 rows)", async ({ page }) => {
  await accepted(page, copies("c5_b0_t0", 30));
  await caption(page, "30 files -> HTTP 201 · 30 result-row ✓");
});

test("TC-G1-3 batch of 31 images is refused as a whole", async ({ page }) => {
  await rejected(page, copies("c5_b0_t0", 31));
});

test("TC-G2-1 image of 5,242,879 bytes is accepted", async ({ page }) => {
  await accepted(page, [fx("c4_b0_t0_size_max-1.jpg")]);
  await expectStatus(page, "c4_b0_t0_size_max-1.jpg", "OK", { view: false });
});

test("TC-G2-2 image of exactly 5,242,880 bytes is accepted", async ({ page }) => {
  await accepted(page, [fx("c4_b0_t0_size_max.jpg")]);
  await expectStatus(page, "c4_b0_t0_size_max.jpg", "OK", { view: false });
});

test("TC-G2-3 image of 5,242,881 bytes rejects the whole batch", async ({ page }) => {
  await rejected(page, [fx("c5_b0_t0.jpg"), fx("c4_b0_t0_size_max+1.jpg")]);
});

test("TC-G2-4 a GIF in the batch rejects the whole batch (PNG alone is fine)", async ({ page }) => {
  await rejected(page, [fx("c4_b0_t0_png.png"), fx("c4_b0_t0_wrongtype.gif")]);
  await accepted(page, [fx("c4_b0_t0_png.png")]);
  await expectStatus(page, "c4_b0_t0_png.png", "OK");
});

test("TC-G3-1 urgent batch of 4 is accepted", async ({ page }) => {
  await accepted(page, copies("c5_b0_t0", 4), true);
  await expect(page.locator('[data-testid="result-row"][data-urgent="true"]')).toHaveCount(4);
  await caption(page, "urgent 4 -> accepted · 4 rows data-urgent=true ✓");
});

test("TC-G3-2 urgent batch of 5 is accepted with data-urgent=true", async ({ page }) => {
  await accepted(page, copies("c5_b0_t0", 5), true);
  await expect(page.locator('[data-testid="result-row"][data-urgent="true"]')).toHaveCount(5);
  await caption(page, "urgent 5 -> accepted · 5 rows data-urgent=true ✓");
});

test("TC-G3-3 urgent batch of 6 is refused as a whole", async ({ page }) => {
  await rejected(page, copies("c5_b0_t0", 6), true);
});

test("TC-PERF-1 a batch of 30 reaches a final status within 60 s", async ({ page }) => {
  const t0 = Date.now();
  await accepted(page, copies("c15_b0_t0", 30));
  await waitIdle(page, 60_000);
  const secs = (Date.now() - t0) / 1000;
  expect(secs).toBeLessThanOrEqual(60);
  await page.reload();
  await expect(page.locator('[data-testid="result-row"][data-status="OK"]')).toHaveCount(30);
  await row(page, "c15_b0_t0_n01.jpg").scrollIntoViewIfNeeded();
  await caption(page, `30 images final in ${secs.toFixed(1)} s (limit 60 s) ✓`);
});
