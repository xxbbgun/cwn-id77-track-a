// Login (FR-01) and build-stamp (FR-13).
import { expect, test } from "@playwright/test";
import { caption, login, reset } from "./helpers.mjs";

test("TC-LOGIN-1 all 4 test accounts log in and land on their home page", async ({ page, request }) => {
  await reset(request);
  const homes = { staff1: /\/submit|\/results/, staff2: /\/submit|\/results/, reviewer1: /\/results/, admin1: /\/telemetry/ };
  for (const [user, home] of Object.entries(homes)) {
    await page.context().clearCookies();
    await login(page, user);
    await expect(page).toHaveURL(home);
    await caption(page, `${user} logged in -> ${new URL(page.url()).pathname} ✓`);
  }
});

test("TC-LOGIN-2 wrong password is refused with login-error", async ({ page }) => {
  await page.goto("/login");
  await page.getByTestId("login-username").fill("staff1");
  await page.getByTestId("login-password").fill("wrong-pass");
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("login-error")).not.toBeEmpty();
  await expect(page).toHaveURL(/\/login/);
  await caption(page, `wrong password -> stays on /login, login-error "${await page.getByTestId("login-error").textContent()}" ✓`);
});

test("TC-STAMP-1 build-stamp shows STUDENT_TAG, AI_MODE, commit and UTC time on every page", async ({ page }) => {
  await login(page, "reviewer1");
  for (const p of ["/results", "/report"]) {
    await page.goto(p);
    const s = page.getByTestId("build-stamp");
    await expect(s).toContainText("hw-77a-x7du74");
    await expect(s).toContainText("AI_MODE=mock");
    await expect(s).toContainText(/commit=\w+/);
    await expect(s).toContainText(/\d{4}-\d\d-\d\d \d\d:\d\d:\d\d UTC/);
  }
  await page.goto("/login");
  await expect(page.getByTestId("build-stamp")).toContainText("hw-77a-x7du74");
  await caption(page, "build-stamp on /results, /report, /login: tag · AI_MODE · commit · UTC ✓");
});
