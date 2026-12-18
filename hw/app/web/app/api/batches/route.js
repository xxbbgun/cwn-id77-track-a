// POST /api/batches — receive one batch (G1 · G2 · G3 · G6) and write it to the Outbox.
import { tx } from "@/lib/db.js";
import { requireApiRole } from "@/lib/auth.js";
import { imageInfo } from "@/lib/image.mjs";
import { MAX_FILE_BYTES, retryAfterSeconds, validateBatch } from "@/lib/rules.mjs";

export const dynamic = "force-dynamic";

const bad = (msg, status = 400, headers = {}) => Response.json({ error: msg }, { status, headers });

export async function POST(req) {
  const { user, response } = await requireApiRole(["staff"]);
  if (response) return response;

  let form;
  try {
    form = await req.formData();
  } catch {
    return bad("อ่านข้อมูลที่ส่งมาไม่ได้");
  }
  const urgent = ["true", "on", "1"].includes(String(form.get("urgent") || "").toLowerCase());
  const files = form.getAll("files").filter((f) => typeof f === "object" && f && (f.name || f.size > 0));

  const batchErr = validateBatch(files.length, urgent); // G1 · G3
  if (batchErr) return bad(batchErr);

  const items = [];
  for (const f of files) { // G2: every file must be a JPG/PNG <= 5 MB, otherwise reject the whole batch
    if (f.size > MAX_FILE_BYTES) {
      return bad(`ไฟล์ ${f.name} ใหญ่ ${f.size.toLocaleString()} ไบต์ เกิน 5 MB (5,242,880 ไบต์) — ปฏิเสธทั้งชุด (G2)`);
    }
    const buf = Buffer.from(await f.arrayBuffer());
    const info = imageInfo(buf);
    if (!info) return bad(`ไฟล์ ${f.name} ไม่ใช่ภาพ JPG หรือ PNG — ปฏิเสธทั้งชุด (G2)`);
    items.push({ name: f.name, buf, width: info.width, height: info.height });
  }

  const result = await tx(async (c) => {
    // Lock the dispatcher row so counting P and inserting are atomic against other batches and picks.
    await c.query("SELECT 1 FROM dispatcher_state WHERE id = 1 FOR UPDATE");
    if (!urgent) { // G6: urgent batches are neither counted nor refused
      const P = Number((await c.query(
        "SELECT count(*) FROM items WHERE urgent = false AND status IN ('QUEUED','PROCESSING')",
      )).rows[0].count);
      const retry = retryAfterSeconds(P, items.length);
      if (retry !== null) return { retry, P };
    }
    const batchId = (await c.query(
      "INSERT INTO batches (user_id, unit, urgent, n_items) VALUES ($1,$2,$3,$4) RETURNING id",
      [user.id, user.unit, urgent, items.length],
    )).rows[0].id;
    for (const it of items) {
      await c.query(
        "INSERT INTO items (batch_id, unit, urgent, filename, image, width, height) VALUES ($1,$2,$3,$4,$5,$6,$7)",
        [batchId, user.unit, urgent, it.name, it.buf, it.width, it.height],
      );
    }
    return { batchId };
  });

  if (result.retry) {
    return bad(
      `คิวงานปกติเต็ม: ค้างอยู่ ${result.P} + ชุดนี้ ${items.length} เกิน 200 ภาพ กรุณาส่งใหม่ใน ${result.retry} วินาที (G6)`,
      429,
      { "Retry-After": String(result.retry) },
    );
  }
  return Response.json({ batch_id: String(result.batchId), n_items: items.length, urgent }, { status: 201 });
}
