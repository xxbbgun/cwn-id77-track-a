// R1–R4 boundaries, G7 priority, mock default name and T = 0 (TEST-PLAN section 3.1).
// One image per Test Case, submitted by staff1 through the /submit form.
import { test } from "@playwright/test";
import { expectStatus, fx, login, reset, submitUI } from "./helpers.mjs";

const CASES = [
  ["TC-R1-1", "R1 T = 15 (below the line 16)", "c15_b0_t0.jpg", "OK"],
  ["TC-R1-2", "R1 T = 16 (on the line)", "c16_b0_t0.jpg", "WARN"],
  ["TC-R1-3", "R1 T = 17 (above)", "c17_b0_t0.jpg", "WARN"],
  ["TC-R1-4", "R1 T = 30 (below the line 31)", "c30_b0_t0.jpg", "WARN"],
  ["TC-R1-5", "R1 T = 31 (on the line)", "c31_b0_t0.jpg", "ALERT"],
  ["TC-R1-6", "R1 T = 32 (above)", "c32_b0_t0.jpg", "ALERT"],
  ["TC-R2-1", "R2 H/T = 30 %", "c7_b3_t0.jpg", "OK"],
  ["TC-R2-2", "R2 H/T = 40 % exactly (no upgrade)", "c6_b4_t0.jpg", "OK"],
  ["TC-R2-3", "R2 H/T = 50 %", "c5_b5_t0.jpg", "WARN"],
  ["TC-R3-1", "R3 truck = 7", "c9_b0_t7.jpg", "WARN"],
  ["TC-R3-2", "R3 truck = 8", "c8_b0_t8.jpg", "ALERT"],
  ["TC-R3-3", "R3 truck = 9", "c7_b0_t9.jpg", "ALERT"],
  ["TC-R4-1", "R4 short side 319 px", "c5_b0_t0_h319.jpg", "INVALID"],
  ["TC-R4-2", "R4 short side 320 px", "c5_b0_t0_h320.jpg", "OK"],
  ["TC-R4-3", "R4 short side 321 px", "c5_b0_t0_h321.jpg", "OK"],
  ["TC-PRI-1", "G7 640x319 c2_b0_t8: INVALID beats ALERT", "c2_b0_t8_h319.jpg", "INVALID"],
  ["TC-MOCK-1", "name outside the pattern -> c5_b0_t0", "photo.jpg", "OK"],
  ["TC-ZERO-1", "T = 0: R2 needs T >= 1", "c0_b0_t0.jpg", "OK"],
];

for (const [id, what, file, want] of CASES) {
  test(`${id} ${what} -> ${want}`, async ({ page, request }) => {
    await reset(request);
    await login(page, "staff1");
    const r = await submitUI(page, [fx(file)]);
    test.expect(r.status).toBe(201);
    await expectStatus(page, file, want);
  });
}
