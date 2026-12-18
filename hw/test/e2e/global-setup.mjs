// Before the run: the web must answer /api/health, and the fixture images must exist.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, "../../..");
export const FIX = path.join(ROOT, "hw/test/fixtures/out");

export default async function globalSetup() {
  const base = process.env.BASE_URL || "http://127.0.0.1:3430";
  const res = await fetch(`${base}/api/health`).catch(() => null);
  if (!res || res.status !== 200) {
    throw new Error(`${base}/api/health is not 200: start the web first (cd hw/app && docker compose up -d --build)`);
  }
  const venv = path.join(ROOT, ".venv/bin/python");
  const py = process.env.PY || (existsSync(venv) ? venv : "python3");
  execFileSync(py, [path.join(ROOT, "hw/test/fixtures/make_fixtures.py"), FIX], { stdio: "ignore" });
}
