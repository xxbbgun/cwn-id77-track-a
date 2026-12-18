// GPU-mode demo (not part of the 61 mock-mode Test Cases): the web is started with
// docker-compose.gpu-demo.yml, so the dispatcher calls the real YOLO model server on this Mac
// (hw/app/ai/serve/run_local.sh, port 8199) instead of mock-ai. Run only with REAL=1:
//   set -a; . hw/app/.env; set +a; cd hw/test/e2e && REAL=1 npx playwright test
// For each real road photo, the web must show the same counts the model server returns when
// called directly, and draw one box per counted vehicle (conf >= conf_threshold).
import { expect, test } from "@playwright/test";
import { copyFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { ROOT, caption, items, login, mark, reset, row, submitUI, waitIdle } from "./helpers.mjs";

const MODEL_URL = process.env.MODEL_URL || "http://127.0.0.1:8199";
const KEY = process.env.AI_API_KEY || "mock-dev-key";       // from hw/app/.env, never printed
const VAL = path.join(ROOT, ".rehearsal/data");
const TMP = path.join(ROOT, "hw/test/e2e/.tmp/real");
const PHOTOS = ["val_00199.jpg", "val_00168.jpg", "val_00364.jpg"];

const truth = Object.fromEntries(
  JSON.parse(readFileSync(path.join(VAL, "truth_val.json"), "utf8")).map((t) => [t.file, t]),
);
const fmt = (a) => `car ${a.car} · bus ${a.bus} · truck ${a.truck}`;

async function direct(file) {
  const r = await fetch(`${MODEL_URL}/predict`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${KEY}` },
    body: JSON.stringify({
      filename: path.basename(file), attempt: 1, request_id: "0".repeat(32),
      image_b64: readFileSync(file).toString("base64"),
    }),
  });
  expect(r.status).toBe(200);
  return r.json();
}

test("TC-REAL-1 GPU mode: real photos get the model server's counts and boxes on the vehicles", async ({ page, request }) => {
  const h = await (await fetch(`${MODEL_URL}/health`)).json();
  expect(h.model).toBe("trained");
  mkdirSync(TMP, { recursive: true });
  const files = PHOTOS.map((f) => {
    const p = path.join(TMP, f);
    if (!existsSync(p)) copyFileSync(path.join(VAL, "images/val", f), p);
    return p;
  });

  await reset(request);
  await login(page, "staff1");
  expect((await submitUI(page, files)).status).toBe(201);
  await waitIdle(page, 120_000);
  // Match web results to photos by file name only when the list is exactly the photos sent:
  // same count, no duplicate names, none missing (review B12-r1 #1).
  const list = await items(page);
  const names = list.map((i) => i.filename);
  expect(new Set(names).size).toBe(names.length);
  expect([...names].sort()).toEqual([...PHOTOS].sort());
  const web = Object.fromEntries(list.map((i) => [i.filename, i]));
  await page.goto("/results");

  for (const f of files) {
    const name = path.basename(f);
    const want = await direct(f);                        // same image straight to the model server
    const got = web[name];
    expect(got, `web result for ${name}`).toBeDefined();
    expect(got.status).not.toBe("ERROR");
    expect(got.answer).toEqual(want.answer);             // web shows exactly what the model returned
    const nBoxes = want.raw.boxes.filter((b) => b.conf >= want.raw.conf_threshold).length;
    expect(nBoxes).toBe(want.answer.car + want.answer.bus + want.answer.truck);

    const r = row(page, name).first();
    await r.scrollIntoViewIfNeeded();
    await mark(r);
    await r.getByRole("button", { name: "ดู" }).click();
    const dlg = page.getByRole("dialog");
    await expect(dlg).toBeVisible();
    await page.waitForFunction(() => document.querySelector('[role="dialog"] img')?.complete);
    await expect(dlg.locator(".box")).toHaveCount(nBoxes);
    await expect(dlg.locator(".mock-warn")).toHaveCount(0);
    const t = truth[name];
    await caption(page, `${name} · เว็บ = model server (${fmt(got.answer)}) · กรอบ ${nBoxes} ✓ · ป้ายจริง ${fmt(t)}`);
    await dlg.getByRole("button", { name: "ปิด" }).click();
    await expect(dlg).toBeHidden();
  }
});
