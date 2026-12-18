// GPU scenes for evidence/gif (central README ขั้นที่ 6) · web in AI_MODE=gpu against NGINX on the
// Modal GPU box (hw/app/ai/modal_box). Not part of the 61 mock-mode Test Cases. Run one scene:
//   GPU=1 GPU_SCENE=e2e      npx playwright test   # phase serve: 10 ORDER images -> gpu-e2e.gif
//   GPU=1 GPU_SCENE=load     npx playwright test   # phase load (c3): counters of both GPU groups grow
//   GPU=1 GPU_SCENE=failover FAILOVER_T0=<epoch s of loadgen start> npx playwright test
//                                                  # phase failover: video ends at t0+45 s, GIF = 25–45 s
// Images come from the hidden set outside the repo: HIDDEN_DIR (default ~/.hw77a/hidden/hidden_eval).
import { expect, test } from "@playwright/test";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { ROOT, caption, items, login, reset, submitAPI, submitUI, waitIdle } from "./helpers.mjs";

const SCENE = process.env.GPU_SCENE || "e2e";
const HIDDEN = process.env.HIDDEN_DIR || path.join(os.homedir(), ".hw77a/hidden/hidden_eval");
const TMP = path.join(ROOT, "hw/test/e2e/.tmp/gpu");
// First 10 items of ORDER (run_eval.py --print-order 10 on the box, phase serve).
const ORDER10 = (process.env.ORDER10 || "18c15efe,28bc620e,39a6d0fc,f46126c9,105f0d9c,3523d556,e3c9a977,38c0efae,8f2a393f,8efe06fc").split(",");

const group = (u) => (/:82\d\d$/.test(u) ? "GPU 1" : /:81\d\d$/.test(u) ? "GPU 0" : "?");

async function upstreams(page) {
  const r = await page.request.get("/api/telemetry");
  return (await r.json()).upstreams;
}

function summary(ups) {
  const g = { "GPU 0": { ok: 0, up: 0, down: 0 }, "GPU 1": { ok: 0, up: 0, down: 0 } };
  for (const u of ups) {
    const k = group(u.upstream);
    if (!g[k]) continue;
    g[k].ok += Number(u.ok_count); g[k][u.state] += 1;
  }
  return g;
}
const fmt = (g) => Object.entries(g).map(([k, v]) => `${k}: ok ${v.ok} · up ${v.up} · down ${v.down}`).join(" | ");

/** Keep the web busy as staff1 (only staff may submit) in a second, unrecorded context:
 *  one batch of hidden images every `everyMs` until `stop()`. */
async function feeder(browser, everyMs = 2000, n = 8) {
  const ctx = await browser.newContext({ baseURL: process.env.BASE_URL || "http://127.0.0.1:3430" });
  const page = await ctx.newPage();
  await login(page, "staff1");
  const all = readFileSync(path.join(HIDDEN, "manifest.csv"), "utf8").trim().split("\n").slice(1).map((l) => l.split(",")[0]);
  mkdirSync(TMP, { recursive: true });
  let i = 0, on = true;
  const loop = (async () => {
    while (on) {
      const files = [];
      for (let k = 0; k < n; k++, i++) {
        const id = all[i % all.length];
        const p = path.join(TMP, `f${String(i).padStart(5, "0")}_${id}.jpg`);
        if (!existsSync(p)) copyFileSync(path.join(HIDDEN, `${id}.jpg`), p);
        files.push(p);
      }
      await submitAPI(page, files).catch(() => {});
      await new Promise((r) => setTimeout(r, everyMs));
    }
  })();
  return async () => { on = false; await loop; await ctx.close(); };
}

test.describe.configure({ mode: "serial" });

test("TC-GPU-1 gpu-e2e: 10 ORDER images through the web -> NGINX -> 2 GPU groups", async ({ page, request }) => {
  test.skip(SCENE !== "e2e");
  test.setTimeout(300_000);
  mkdirSync(TMP, { recursive: true });
  const files = ORDER10.map((id) => {
    const p = path.join(TMP, `${id}.jpg`);
    copyFileSync(path.join(HIDDEN, `${id}.jpg`), p);
    return p;
  });
  await reset(request);
  await login(page, "staff1");
  expect((await submitUI(page, files, false, { show: true })).status).toBe(201);
  await waitIdle(page, 180_000);
  const list = await items(page);
  expect(list).toHaveLength(10);
  for (const it of list) {
    expect(it.status).not.toBe("ERROR");
    expect(it.request_id).toMatch(/^[0-9a-f]{32}$/);
  }
  writeFileSync(path.join(TMP, "gpu-e2e.json"), JSON.stringify(list.map((i) => ({
    filename: i.filename, status: i.status, answer: i.answer, request_id: i.request_id, x_upstream: i.upstream,
  })), null, 2));
  await page.goto("/results");
  await expect(page.getByTestId("result-row")).toHaveCount(10);
  await caption(page, `10/10 ได้สถานะ · ${list.map((i) => i.status).join(" ")}`);

  // admin view: upstreams of both GPU groups are up
  await page.context().clearCookies();
  await login(page, "admin1");
  await page.goto("/telemetry");
  await expect(page.getByTestId("upstream-row").first()).toBeVisible();
  const g = summary(await upstreams(page));
  expect(g["GPU 0"].up).toBeGreaterThan(0);
  expect(g["GPU 1"].up).toBeGreaterThan(0);
  await caption(page, `telemetry · ${fmt(g)} ✓`);
  await page.waitForTimeout(4000);
});

test("TC-GPU-2 gpu-load: during c3 load both GPU groups keep taking work", async ({ page, browser }) => {
  test.skip(SCENE !== "load");
  const holdS = Number(process.env.HOLD_S || 30);
  test.setTimeout((holdS + 60) * 1000);
  await login(page, "admin1");
  await page.goto("/telemetry");
  const before = summary(await upstreams(page));
  const stop = await feeder(browser);
  await page.waitForTimeout(holdS * 1000);
  await stop();
  const after = summary(await upstreams(page));
  expect(after["GPU 0"].ok).toBeGreaterThan(before["GPU 0"].ok);
  expect(after["GPU 1"].ok).toBeGreaterThan(before["GPU 1"].ok);
  await caption(page, `c3 load · GPU 0 ok ${before["GPU 0"].ok} → ${after["GPU 0"].ok} · GPU 1 ok ${before["GPU 1"].ok} → ${after["GPU 1"].ok} ✓`);
  await page.waitForTimeout(3000);
});

test("TC-GPU-3 gpu-failover: GPU 1 goes down at 30 s, GPU 0 keeps taking work", async ({ page, browser }) => {
  test.skip(SCENE !== "failover");
  test.setTimeout(240_000);
  await login(page, "admin1");
  await page.goto("/telemetry");
  // t0 comes from FAILOVER_T0, or from FAILOVER_T0_FILE once a watcher writes it (level_start of the first failover row)
  let t0 = Number(process.env.FAILOVER_T0 || 0);
  const t0File = process.env.FAILOVER_T0_FILE;
  for (let i = 0; !t0 && t0File && i < 600; i++) {
    if (existsSync(t0File)) t0 = Number(readFileSync(t0File, "utf8").trim());
    if (!t0) await page.waitForTimeout(250);
  }
  expect(t0, "set FAILOVER_T0 or FAILOVER_T0_FILE = loadgen failover start (epoch seconds)").toBeGreaterThan(0);
  const stop = await feeder(browser, 1500, 6);
  const now = () => Date.now() / 1000 - t0;
  // the GIF keeps the last 20 s of video: end exactly at t0 + 45 s
  while (now() < 39) await page.waitForTimeout(250);
  const g0 = summary(await upstreams(page));
  while (now() < 43.5) await page.waitForTimeout(250);
  const g = summary(await upstreams(page));
  await caption(page, `t=${now().toFixed(0)} s · ${fmt(g)} · GPU 0 ok ${g0["GPU 0"].ok}→${g["GPU 0"].ok}`);
  while (now() < 45) await page.waitForTimeout(100);
  await stop();
  expect(g["GPU 1"].down).toBeGreaterThan(0);
  expect(g["GPU 0"].up).toBeGreaterThan(0);
});
