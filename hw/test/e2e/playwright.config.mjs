// Playwright config · RoadCount mock-mode web (hw/app, port 3430).
//   cd hw/test/e2e && npx playwright test            # all Test Cases, one GIF each
//   BUGHUNT=1 npx playwright test                    # web started with BUG_MODE=1 (phase D5)
import { defineConfig } from "@playwright/test";

const bughunt = process.env.BUGHUNT === "1";
// REAL=1: web started in GPU mode against the local model server (docker-compose.gpu-demo.yml).
// Runs only specs/90-real.spec.mjs; the 61 mock-mode Test Cases skip that file.
const real = process.env.REAL === "1";

export default defineConfig({
  testDir: "./specs",
  ...(real ? { testMatch: /90-real\.spec\.mjs$/ } : { testIgnore: /90-real\.spec\.mjs$/ }),
  workers: 1,                      // one shared database: Test Cases run one after another
  fullyParallel: false,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 30_000 },
  globalSetup: "./global-setup.mjs",
  reporter: [
    ["list"],
    ["./gif-reporter.mjs", {
      gifDir: real ? "../../evidence/gif-gpu-demo" : bughunt ? "../evidence/bughunt/gif" : "../../evidence/gif",
      resultsFile: real ? ".tmp/results-real.json" : bughunt ? "../evidence/bughunt/results.json" : ".tmp/results.json",
    }],
  ],
  use: {
    baseURL: process.env.BASE_URL || "http://127.0.0.1:3430",
    viewport: { width: 1280, height: 720 },
    video: { mode: "on", size: { width: 1280, height: 720 } },
    screenshot: "only-on-failure",
    locale: "th-TH",
    timezoneId: "Asia/Bangkok",
  },
});
