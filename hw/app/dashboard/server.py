#!/usr/bin/env python3
"""Live Training Dashboard (spec ขั้นที่ 4) · 1280 × 720 · 4 panes · runs on our Mac.

    python server.py                 talk to the Modal sandbox recorded by hw/app/ai/modal_box/box.py
    HW_LOCAL=<dir> python server.py  rehearsal: read <dir>/hw/... with probe.py locally, no Modal pane

Pane 1  Modal page of the sandbox (GPU spec, uptime, cost), captured with OUR logged-in storage
        state (~/.hw77a/modal-storage-state.json, never committed, never copied to the box);
        emails and money amounts are blurred before every capture.
Pane 2  nvidia-smi of both GPUs (probe every 5 s)
Pane 3  train loss · val loss · val mAP50 from train-log.csv / val-log.csv
Pane 4  eval progress per predictions file: done / total · errors · answers per upstream
Corner  UTC clock (seconds) · nonce · short sha of ~/evidence HEAD · phase

GET /            the page        GET /api/state   latest probe JSON        GET /pane1.png   Modal page
"""
from __future__ import annotations

import http.server
import json
import os
import subprocess
import sys
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "ai", "modal_box"))
PORT = int(os.environ.get("DASH_PORT", "8765"))
LOCAL = os.environ.get("HW_LOCAL")
STATE_FILE = os.path.expanduser(os.environ.get("MODAL_STATE", "~/.hw77a/modal-storage-state.json"))
PANE1 = os.path.expanduser("~/.hw77a/pane1.png")

state = {"json": b"{}", "err": None}
lock = threading.Lock()

BLUR_JS = r"""
() => {
  const rx = /[\w.+-]+@[\w-]+\.[\w.]+|\$\s?\d[\d,]*(\.\d+)?|(api|token|secret)[-_ ]?key/i;
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let n; const hits = [];
  while ((n = walk.nextNode())) if (rx.test(n.textContent)) hits.push(n.parentElement);
  for (const el of hits) el.style.filter = 'blur(6px)';
  return hits.length;
}
"""


def probe_loop():
    sb = None
    while True:
        t0 = time.time()
        try:
            if LOCAL:
                out = subprocess.run([sys.executable, os.path.join(HERE, "..", "ai", "modal_box", "probe.py")],
                                     capture_output=True, text=True, timeout=20, env={**os.environ, "HW_HOME": LOCAL}).stdout
            else:
                import box  # noqa: PLC0415
                sb = sb or box.sandbox()
                p = sb.exec("python3", "/root/repo/hw/app/ai/modal_box/probe.py", timeout=30)
                out = p.stdout.read(); p.wait()
            json.loads(out)
            with lock:
                state["json"], state["err"] = out.encode(), None
        except Exception as e:  # noqa: BLE001
            sb = None
            with lock:
                state["err"] = str(e)[:200]
        time.sleep(max(0.5, 5 - (time.time() - t0)))


def modal_pane_loop():
    if LOCAL or not os.path.exists(STATE_FILE):
        print(f"pane 1: no Modal capture ({'rehearsal' if LOCAL else 'missing ' + STATE_FILE})", flush=True)
        return
    import box  # noqa: PLC0415
    from playwright.sync_api import sync_playwright  # noqa: PLC0415
    url = box.sandbox().get_dashboard_url()
    with sync_playwright() as pw:
        br = pw.chromium.launch()
        ctx = br.new_context(storage_state=STATE_FILE, viewport={"width": 1280, "height": 800})
        page = ctx.new_page()
        while True:
            try:
                page.goto(url, wait_until="networkidle", timeout=45000)
                page.wait_for_timeout(4000)
                for _ in range(20):          # the Modal page renders client-side behind a spinner
                    if page.locator("text=/GPU|L40S|Running|running/").count() > 0:
                        break
                    page.wait_for_timeout(1000)
                body = page.inner_text("body")
                if box.sandbox().object_id not in body and "L40S" not in body:
                    print("pane 1: Modal page not rendered (spinner or 503); keeping the info card", flush=True)
                else:
                    page.evaluate(BLUR_JS)
                    page.screenshot(path=PANE1 + ".tmp.png")
                    os.replace(PANE1 + ".tmp.png", PANE1)
            except Exception as e:  # noqa: BLE001
                print(f"pane 1 capture failed: {e}", flush=True)
            time.sleep(30)


class H(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, code, ctype, body):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path.startswith("/api/state"):
            with lock:
                body = json.dumps({"state": json.loads(state["json"]), "err": state["err"],
                                   "local": bool(LOCAL)}).encode()
            self.send(200, "application/json", body)
        elif self.path.startswith("/api/box"):
            info = {}
            try:
                info = json.load(open(os.path.expanduser("~/.hw77a/modal_instance_start.json")))
            except (OSError, ValueError):
                pass
            keep = ("provider", "sandbox_id", "label", "gpu_spec", "captured_utc", "status", "nvidia_smi")
            self.send(200, "application/json", json.dumps({k: info.get(k) for k in keep}).encode())
        elif self.path.startswith("/pane1.png"):
            if os.path.exists(PANE1):
                self.send(200, "image/png", open(PANE1, "rb").read())
            else:
                self.send(404, "text/plain", b"no capture yet")
        elif self.path in ("/", "/index.html"):
            self.send(200, "text/html; charset=utf-8", open(os.path.join(HERE, "index.html"), "rb").read())
        else:
            self.send(404, "text/plain", b"not found")


if __name__ == "__main__":
    os.makedirs(os.path.dirname(PANE1), exist_ok=True)
    threading.Thread(target=probe_loop, daemon=True).start()
    threading.Thread(target=modal_pane_loop, daemon=True).start()
    print(f"dashboard http://127.0.0.1:{PORT}  ({'rehearsal ' + LOCAL if LOCAL else 'Modal sandbox'})", flush=True)
    http.server.ThreadingHTTPServer(("127.0.0.1", PORT), H).serve_forever()
