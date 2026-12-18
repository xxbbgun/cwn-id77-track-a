// Playwright config · RoadCount mock-mode web (hw/app, port 3430).
//   cd hw/test/e2e && npx playwright test            # all Test Cases, one GIF each
//   BUGHUNT=1 npx playwright test                    # web started with BUG_MODE=1 (phase D5 · TC-BUG-1)
//   BUGHUNT=verify npx playwright test ...           # same suites again after going back to BUG_MODE=0
import { defineConfig } from "@playwright/test";

const bughunt = process.env.BUGHUNT === "1";
const verify = process.env.BUGHUNT === "verify";   // results kept apart from the main 61-TC run
// REAL=1: web started in GPU mode against the local model server (docker-compose.gpu-demo.yml).
// Runs only specs/90-real.spec.mjs; the 61 mock-mode Test Cases skip that file.
const real = process.env.REAL === "1";
// GPU=1: web in GPU mode against NGINX on the Modal box; runs only specs/91-gpu.spec.mjs (GIFs of ขั้นที่ 6).
const gpu = process.env.GPU === "1";

export default defineConfig({
  testDir: "./specs",
  ...(gpu ? { testMatch: /91-gpu\.spec\.mjs$/ } : real ? { testMatch: /90-real\.spec\.mjs$/ }
    : { testIgnore: /9[01]-(real|gpu)\.spec\.mjs$/ }),
  workers: 1,                      // one shared database: Test Cases run one after another
  fullyParallel: false,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 30_000 },
  globalSetup: "./global-setup.mjs",
  reporter: [
    ["list"],
    ["./gif-reporter.mjs", {
      gifDir: gpu ? ".tmp/gpu-gif" : real ? "../../evidence/gif-gpu-demo" : bughunt ? "../evidence/bughunt/gif" : verify ? ".tmp/bughunt-verify-gif" : "../../evidence/gif",
      resultsFile: gpu ? ".tmp/results-gpu.json" : real ? ".tmp/results-real.json" : bughunt ? "../evidence/bughunt/results.json"
        : verify ? "../evidence/bughunt/results-verify.json" : ".tmp/results.json",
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
