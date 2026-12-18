// Mock upstream with the same API contract as the GPU server (hw/docs/DESIGN.md section 5).
// Counts come from the file name c<car>_b<bus>_t<truck> (anything else = c5_b0_t0).
// `poison` in the name -> HTTP 500 always · `fail2` -> HTTP 500 while attempt <= 2.
const http = require("node:http");

const PORT = Number(process.env.PORT || 8101);
const API_KEY = process.env.AI_API_KEY || "mock-dev-key";
const DELAY = Number(process.env.MOCK_DELAY_MS || 200);
const GPU = PORT >= 8200 ? 1 : 0;
const CONF_THRESHOLD = 0.25;

const NAME_RE = /^c(\d+)_b(\d+)_t(\d+)(?=$|\D)/i;

function countsFromName(filename) {
  const base = String(filename || "").split(/[\\/]/).pop();
  const m = NAME_RE.exec(base);
  if (!m) return { car: 5, bus: 0, truck: 0 };
  return { car: Number(m[1]), bus: Number(m[2]), truck: Number(m[3]) };
}

// Image size from the JPEG SOF / PNG IHDR header (null when unknown).
function imageSize(buf) {
  if (buf.length > 24 && buf.readUInt32BE(0) === 0x89504e47) return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) };
      i += 2 + buf.readUInt16BE(i + 2);
    }
  }
  return null;
}

// One grid cell per vehicle. Same integer math as layout() in hw/test/fixtures/make_fixtures.py,
// so for the test images the boxes sit on the vehicles drawn there.
const SIZE_PCT = { car: [60, 50], bus: [90, 60], truck: [90, 75] };
const MARGIN = 8;
function layout(answer, w, h) {
  const classes = ["car", "bus", "truck"].flatMap((c) => Array(answer[c]).fill(c));
  const n = classes.length;
  if (n === 0) return [];
  const cols = Math.ceil(Math.sqrt((n * w) / h));
  const rows = Math.ceil(n / cols);
  const cw = Math.floor((w - 2 * MARGIN) / cols), ch = Math.floor((h - 2 * MARGIN) / rows);
  return classes.map((cls, i) => {
    const x0 = MARGIN + (i % cols) * cw, y0 = MARGIN + Math.floor(i / cols) * ch;
    const bw = Math.floor((cw * SIZE_PCT[cls][0]) / 100), bh = Math.floor((ch * SIZE_PCT[cls][1]) / 100);
    const x1 = x0 + Math.floor((cw - bw) / 2), y1 = y0 + Math.floor((ch - bh) / 2);
    return { cls, xyxy: [x1, y1, x1 + bw, y1 + bh] };
  });
}

// Label boxes stored in a test photo by hw/test/fixtures/make_fixtures.py: JPEG comment or PNG
// text "rcboxes" = [[cls, x1, y1, x2, y2], ...] in image pixels. null when the file has none.
function embeddedBoxes(buf) {
  let text = null;
  try {
    if (buf.length > 8 && buf.readUInt32BE(0) === 0x89504e47) {
      for (let i = 8; i + 8 <= buf.length;) {
        const len = buf.readUInt32BE(i), type = buf.toString("latin1", i + 4, i + 8);
        if (type === "tEXt") {
          const chunk = buf.toString("latin1", i + 8, i + 8 + len), nul = chunk.indexOf("\0");
          if (chunk.slice(0, nul) === "rcboxes") { text = chunk.slice(nul + 1); break; }
        }
        if (type === "IDAT" || type === "IEND") break;
        i += 12 + len;
      }
    } else if (buf.length > 4 && buf[0] === 0xff && buf[1] === 0xd8) {
      for (let i = 2; i + 4 <= buf.length && buf[i] === 0xff;) {
        const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
        if (m === 0xda) break; // start of scan: no more headers
        if (m === 0xfe) {
          const c = buf.toString("latin1", i + 4, i + 2 + len);
          if (c.startsWith("rcboxes:")) { text = c.slice(8); break; }
        }
        i += 2 + len;
      }
    }
    const boxes = text && JSON.parse(text);
    return Array.isArray(boxes) ? boxes.map(([cls, ...xyxy]) => ({ cls, xyxy })) : null;
  } catch {
    return null;
  }
}

function fakeBoxes(answer, size, stored) {
  // One box per counted vehicle (conf above the threshold) plus one low-conf box that must not count.
  // A real test photo brings its label boxes; they are used only when they match the counts.
  const { w, h } = size || { w: 640, h: 640 };
  const same = stored && ["car", "bus", "truck"].every((c) => stored.filter((b) => b.cls === c).length === answer[c]);
  const boxes = (same ? stored : layout(answer, w, h)).map((b, i) => ({ ...b, conf: Number((0.95 - (i % 7) * 0.05).toFixed(4)) }));
  boxes.push({ cls: "car", conf: 0.12, xyxy: [w - 40, h - 40, w - 10, h - 10] });
  return boxes;
}

function send(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) });
  res.end(body);
}

const server = http.createServer((req, res) => {
  if (req.method === "GET" && req.url === "/health") return send(res, 200, { status: "ok", gpu: GPU, port: PORT });
  if (req.method !== "POST" || req.url !== "/predict") return send(res, 404, { error: "not_found" });
  if (req.headers["authorization"] !== `Bearer ${API_KEY}`) return send(res, 401, { error: "unauthorized" });

  const chunks = [];
  req.on("data", (c) => chunks.push(c));
  req.on("end", () => {
    let body;
    try {
      body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      return send(res, 400, { error: "bad_json" });
    }
    const name = String(body.filename || "");
    const attempt = Number(body.attempt || 1);
    setTimeout(() => {
      if (/poison/i.test(name)) return send(res, 500, { error: "poison" });
      if (/fail2/i.test(name) && attempt <= 2) return send(res, 500, { error: `fail2 attempt ${attempt}` });
      const answer = countsFromName(name);
      const fromName = NAME_RE.test(name.split(/[\\/]/).pop());
      let size = null, stored = null;
      try {
        const buf = Buffer.from(String(body.image_b64 || ""), "base64");
        size = imageSize(buf);
        stored = embeddedBoxes(buf);
      } catch { size = null; }
      send(res, 200, {
        model: "mock",
        raw: { boxes: fakeBoxes(answer, size, stored), conf_threshold: CONF_THRESHOLD, imgsz: 640, mock: true, from_name: fromName },
        answer,
      });
    }, DELAY);
  });
});

server.listen(PORT, () => console.log(`mock-ai gpu${GPU} listening on :${PORT} delay=${DELAY}ms`));
