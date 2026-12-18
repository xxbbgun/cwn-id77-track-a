// PostgreSQL pool, schema (Outbox) and seed users. Server-only.
import pg from "pg";
import { hashPassword } from "./password.js";

const g = globalThis;

export function pool() {
  if (!g.__rcPool) {
    g.__rcPool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 20 });
    g.__rcPool.on("error", (e) => console.error("[db] idle client error", e.message));
  }
  return g.__rcPool;
}

export async function q(text, params) {
  return pool().query(text, params);
}

export async function tx(fn) {
  const client = await pool().connect();
  try {
    await client.query("BEGIN");
    const out = await fn(client);
    await client.query("COMMIT");
    return out;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('staff','reviewer','admin')),
  unit TEXT
);
CREATE TABLE IF NOT EXISTS batches (
  id BIGSERIAL PRIMARY KEY,
  user_id INT NOT NULL REFERENCES users(id),
  unit TEXT NOT NULL,
  urgent BOOLEAN NOT NULL,
  n_items INT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS items (
  id BIGSERIAL PRIMARY KEY,
  batch_id BIGINT NOT NULL REFERENCES batches(id) ON DELETE CASCADE,
  unit TEXT NOT NULL,
  urgent BOOLEAN NOT NULL,
  filename TEXT NOT NULL,
  image BYTEA NOT NULL,
  width INT NOT NULL,
  height INT NOT NULL,
  status TEXT NOT NULL DEFAULT 'QUEUED',
  computed_status TEXT,
  seq INT,
  attempts INT NOT NULL DEFAULT 0,
  upstream TEXT,
  request_id TEXT,
  answer JSONB,
  raw JSONB,
  error TEXT,
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  picked_at TIMESTAMPTZ,
  finished_at TIMESTAMPTZ
);
ALTER TABLE items ADD COLUMN IF NOT EXISTS model TEXT;
CREATE INDEX IF NOT EXISTS items_queue ON items (status, urgent, id);
CREATE INDEX IF NOT EXISTS items_unit ON items (unit, id);
CREATE TABLE IF NOT EXISTS overrides (
  id BIGSERIAL PRIMARY KEY,
  item_id BIGINT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  reviewer_id INT NOT NULL REFERENCES users(id),
  old_status TEXT NOT NULL,
  new_status TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS dispatcher_state (
  id INT PRIMARY KEY CHECK (id = 1),
  paused BOOLEAN NOT NULL DEFAULT false,
  urgent_streak INT NOT NULL DEFAULT 0,
  next_seq INT NOT NULL DEFAULT 1
);
INSERT INTO dispatcher_state (id) VALUES (1) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS upstream_stats (
  upstream TEXT PRIMARY KEY,
  ok_count INT NOT NULL DEFAULT 0,
  last_result TEXT NOT NULL DEFAULT 'ok',
  last_ok_at TIMESTAMPTZ,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`;

const SEED_USERS = [
  ["staff1", "staff", "U1"],
  ["staff2", "staff", "U2"],
  ["reviewer1", "reviewer", null],
  ["admin1", "admin", null],
];

export async function initDb() {
  for (let i = 0; ; i++) {
    try {
      await q("SELECT 1");
      break;
    } catch (e) {
      if (i > 120) throw e;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  await q("SELECT pg_advisory_lock(7701)");
  try {
    await q(SCHEMA);
    for (const [username, role, unit] of SEED_USERS) {
      await q(
        "INSERT INTO users (username, password_hash, role, unit) VALUES ($1,$2,$3,$4) ON CONFLICT (username) DO NOTHING",
        [username, hashPassword("Hw-test-pass"), role, unit],
      );
    }
    // A restart leaves in-flight items PROCESSING; give them back to the queue (Outbox recovery).
    await q("UPDATE items SET status = 'QUEUED' WHERE status = 'PROCESSING'");
  } finally {
    await q("SELECT pg_advisory_unlock(7701)");
  }
}
