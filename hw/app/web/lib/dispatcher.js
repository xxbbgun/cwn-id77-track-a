// Outbox Dispatcher (docs/DESIGN.md section 6): G4 pick order, G5 retries, upstream stats.
// Runs inside the web process (started from instrumentation.js). Same code in mock and GPU mode.
import { q, tx } from "./db.js";
import { evaluateStatus } from "./rules.mjs";

const g = globalThis;
const MAX_ATTEMPTS = 3;
const URGENT_STREAK_MAX = 4;
const TIMEOUT_MS = 60_000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** G4: pick the next item in one transaction; the dispatcher_state row lock serialises picks and seq. */
export async function pickNext() {
  return tx(async (c) => {
    const st = (await c.query("SELECT paused, urgent_streak, next_seq FROM dispatcher_state WHERE id = 1 FOR UPDATE")).rows[0];
    if (!st || st.paused) return null;
    const pick = async (urgent) =>
      (await c.query(
        "SELECT id FROM items WHERE status = 'QUEUED' AND urgent = $1 ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED",
        [urgent],
      )).rows[0];
    const u = await pick(true);
    const n = await pick(false);
    let chosen, streak;
    if (u && (st.urgent_streak < URGENT_STREAK_MAX || !n)) {
      chosen = u;
      streak = st.urgent_streak + 1;
    } else if (n) {
      chosen = n;
      streak = 0;
    } else {
      return null;
    }
    const row = (await c.query(
      `UPDATE items SET status = 'PROCESSING', attempts = attempts + 1, picked_at = now(),
              seq = COALESCE(seq, $2)
        WHERE id = $1
        RETURNING id, filename, image, width, height, attempts, seq`,
      [chosen.id, st.next_seq],
    )).rows[0];
    const usedSeq = row.seq === st.next_seq;
    await c.query("UPDATE dispatcher_state SET urgent_streak = $1, next_seq = next_seq + $2 WHERE id = 1", [streak, usedSeq ? 1 : 0]);
    return row;
  });
}

function upstreamList(header) {
  // NGINX joins retried upstreams with ", " (and groups with " : "). With no live server left it
  // reports the upstream group name ("ai") instead of host:port: that is not a server, skip it
  // (EXPLORATION.md CH-5).
  return String(header || "").split(/\s*,\s*|\s+:\s+/).map((s) => s.trim()).filter((s) => /:\d+$/.test(s));
}

async function recordUpstreams(header, ok) {
  const list = upstreamList(header);
  if (!list.length) return;
  const answered = list[list.length - 1];
  for (const up of list) {
    const success = ok && up === answered;
    await q(
      `INSERT INTO upstream_stats (upstream, ok_count, last_result, last_ok_at, last_seen_at)
       VALUES ($1, $2, $3, CASE WHEN $2 = 1 THEN now() END, now())
       ON CONFLICT (upstream) DO UPDATE SET
         ok_count = upstream_stats.ok_count + EXCLUDED.ok_count,
         last_result = EXCLUDED.last_result,
         last_ok_at = COALESCE(EXCLUDED.last_ok_at, upstream_stats.last_ok_at),
         last_seen_at = now()`,
      [up, success ? 1 : 0, success ? "ok" : "fail"],
    );
  }
}

function validAnswer(a) {
  return a && ["car", "bus", "truck"].every((k) => Number.isInteger(a[k]) && a[k] >= 0 && a[k] <= 999);
}

export async function processItem(item) {
  const base = (process.env.AI_BASE_URL || "http://nginx:8080").replace(/\/$/, "");
  let status = 0, requestId = null, upstream = null, body = null, error = null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/predict`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.AI_API_KEY || "mock-dev-key"}` },
      body: JSON.stringify({
        item_id: String(item.id),
        attempt: item.attempts,
        filename: item.filename,
        image_b64: Buffer.from(item.image).toString("base64"),
      }),
      signal: ctrl.signal,
    });
    status = res.status;
    requestId = res.headers.get("x-request-id");
    upstream = res.headers.get("x-upstream");
    const text = await res.text();
    try { body = JSON.parse(text); } catch { body = null; }
    if (status !== 200) error = `HTTP ${status}`;
    else if (!body || !validAnswer(body.answer)) error = "bad answer";
  } catch (e) {
    error = e.name === "AbortError" ? "timeout 60s" : `connect: ${e.message}`;
  } finally {
    clearTimeout(timer);
  }

  await recordUpstreams(upstream, !error).catch(() => {});

  if (!error) {
    const result = evaluateStatus(body.answer, item.width, item.height);
    await q(
      `UPDATE items SET status = $2, computed_status = $2, answer = $3, raw = $4, upstream = $5,
              request_id = $6, model = $7, error = NULL, finished_at = now()
        WHERE id = $1 AND status = 'PROCESSING'`,
      [item.id, result, body.answer, body.raw ?? null, upstream, requestId, String(body.model || "")],
    );
  } else if (item.attempts < MAX_ATTEMPTS) {
    await q(
      "UPDATE items SET status = 'QUEUED', upstream = $2, request_id = $3, error = $4 WHERE id = $1 AND status = 'PROCESSING'",
      [item.id, upstream, requestId, error],
    );
  } else {
    await q(
      `UPDATE items SET status = 'ERROR', computed_status = 'ERROR', upstream = $2, request_id = $3, error = $4,
              finished_at = now()
        WHERE id = $1 AND status = 'PROCESSING'`,
      [item.id, upstream, requestId, error],
    );
  }
}

async function worker(n) {
  for (;;) {
    try {
      const item = await pickNext();
      if (!item) {
        await sleep(100);
        continue;
      }
      await processItem(item);
    } catch (e) {
      console.error(`[dispatcher ${n}]`, e.message);
      await sleep(500);
    }
  }
}

export function startDispatcher() {
  if (g.__rcDispatcher) return;
  g.__rcDispatcher = true;
  const n = Math.max(1, Number(process.env.DISPATCH_CONCURRENCY || 4));
  for (let i = 0; i < n; i++) worker(i);
  console.log(`[dispatcher] started with ${n} workers -> ${process.env.AI_BASE_URL}`);
}
