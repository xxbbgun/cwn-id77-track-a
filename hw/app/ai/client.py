"""HTTP client shared by run_eval.py and loadgen.py: one POST /predict through NGINX.
request_id and x_upstream are taken from the response headers exactly as received (never made up)."""
from __future__ import annotations

import base64
import json
import os
import time
from datetime import datetime, timezone

import requests

TIMEOUT_S = 60


def iso(ts: float | None) -> str | None:
    if ts is None:
        return None
    return datetime.fromtimestamp(ts, timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def api_key() -> str:
    key = os.environ.get("AI_API_KEY", "").strip()
    if not key:
        path = os.path.expanduser("~/hw/secrets/ai_api_key")
        if os.path.exists(path):
            key = open(path).read().strip()
    if not key:
        raise SystemExit("Set AI_API_KEY (or write ~/hw/secrets/ai_api_key)")
    return key


def payload(item_id: str, filename: str, image: bytes) -> bytes:
    return json.dumps({"item_id": item_id, "attempt": 1, "filename": filename,
                       "image_b64": base64.b64encode(image).decode()}).encode()


def valid_answer(a) -> bool:
    return isinstance(a, dict) and all(isinstance(a.get(k), int) and 0 <= a[k] <= 999
                                       for k in ("car", "bus", "truck"))


def post(session: requests.Session, url: str, key: str, body: bytes) -> dict:
    """Returns t_start/t_first/t_end (epoch seconds), status (0 = no response), headers, body, error."""
    out = {"t_start": time.time(), "t_first": None, "t_end": None, "status": 0,
           "request_id": None, "x_upstream": None, "body": None, "error": None}
    try:
        with session.post(url, data=body, timeout=TIMEOUT_S, stream=True,
                          headers={"Content-Type": "application/json", "Authorization": f"Bearer {key}"}) as r:
            out["t_first"] = time.time()          # status line + headers received = first byte
            content = r.content
            out["t_end"] = time.time()
            out["status"] = r.status_code
            out["request_id"] = r.headers.get("X-Request-Id")
            out["x_upstream"] = r.headers.get("X-Upstream")
        if out["status"] != 200:
            out["error"] = f"HTTP {out['status']}"
        else:
            out["body"] = json.loads(content)
            if not valid_answer(out["body"].get("answer")):
                out["error"] = "bad answer"
    except requests.Timeout:
        out["error"] = "timeout 60s"
    except requests.ConnectionError as e:
        out["error"] = f"connect: {type(e).__name__}"
    except ValueError:
        out["error"] = "bad json"
    return out
