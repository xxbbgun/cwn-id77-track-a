#!/usr/bin/env python3
"""Drive the track-A GPU box on Modal from our Mac (stands in for the rented Vast.ai machine).

One Modal Sandbox = one "rented machine": 2 GPUs in the same container, kept alive with
`sleep infinity`. Every script in hw/app/ai runs inside it unchanged (paths under ~/hw).

    python box.py up                     create the sandbox (GPU from $MODAL_GPU, default L40S:2)
    python box.py boot                   run bootstrap.sh inside: clone, recorder, checks
    python box.py sh "<cmd>"             run a command, stream its output (cwd ~/repo/hw/app/ai)
    python box.py bg <name> "<cmd>"      run a long command with nohup, log at ~/hw/logs/<name>.log
    python box.py tail <name> [n]        last n lines of that log
    python box.py phase <phase>          echo <phase> > ~/hw/PHASE
    python box.py put <local> <remote>   copy one file up (via exec stdin)
    python box.py get <remote_dir> <local_dir>   copy a folder down (tar over stdout, byte-exact)
    python box.py url                    tunnel URL of NGINX :8080 (AI_BASE_URL for the web)
    python box.py info <out.json>        machine record: modal_instance_start.json / _end.json
    python box.py probe                  JSON for the dashboard (probe.py inside)
    python box.py down <out.txt>         stop recorder (SIGTERM, wait final_push=ok), terminate,
                                         write instances_empty.txt
    python box.py id                     print the sandbox id (for `modal shell <id>`)

Secrets come from the Modal secret `hw77a` (GH_EVIDENCE_TOKEN, AI_API_KEY): never from the repo.
"""
from __future__ import annotations

import io
import json
import os
import shlex
import subprocess
import sys
import tarfile
import time
from datetime import datetime, timezone

import modal

TAG = "hw-77a-x7du74"
NONCE = "x7du74bgz3m6"  # not secret (also in submission.json)
APP_NAME = os.environ.get("MODAL_APP", TAG)   # smoke tests use another name, e.g. hw-77a-smoke
SECRET_NAME = os.environ.get("MODAL_SECRET", "hw77a")
GPU = os.environ.get("MODAL_GPU", "L40S:2")
TIMEOUT_H = float(os.environ.get("MODAL_TIMEOUT_H", "8"))
ID_FILE = os.path.expanduser("~/.hw77a_sandbox" + ("" if APP_NAME == TAG else "_" + APP_NAME))
HERE = os.path.dirname(os.path.abspath(__file__))
WORKDIR = "/root/repo/hw/app/ai"
ENV = {"NONCE": NONCE, "HOME": "/root", "PYTHONUNBUFFERED": "1"}

image = (
    # pytorch/pytorch runtime image: the spec warns that vastai/pytorch breaks CUDA on GeForce
    modal.Image.from_registry("pytorch/pytorch:2.5.1-cuda12.4-cudnn9-runtime")
    .apt_install("nginx", "libgl1", "libglib2.0-0", "git", "curl", "ffmpeg", "unzip", "procps", "psmisc")
    .pip_install("ultralytics", "pandas", "pyarrow", "huggingface_hub", "matplotlib",
                 "fastapi", "uvicorn", "requests")
    .env({"NONCE": NONCE})
)


def utc() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def die(msg: str) -> None:
    sys.exit(f"box: {msg}")


def sandbox() -> modal.Sandbox:
    if not os.path.exists(ID_FILE):
        die(f"no sandbox recorded in {ID_FILE}: run `box.py up` first")
    sb = modal.Sandbox.from_id(open(ID_FILE).read().strip())
    if sb.poll() is not None:
        die(f"sandbox {sb.object_id} has exited (code {sb.returncode})")
    return sb


def run(sb: modal.Sandbox, cmd: str, stream: bool = True, check: bool = True, timeout: int | None = None,
        env: dict | None = None) -> tuple[int, str]:
    p = sb.exec("bash", "-c", f"cd {WORKDIR} 2>/dev/null || cd ~; {cmd}",
                env={**ENV, **(env or {})}, timeout=timeout,
                secrets=[modal.Secret.from_name(SECRET_NAME)])
    out = []
    for line in p.stdout:
        out.append(line)
        if stream:
            sys.stdout.write(line); sys.stdout.flush()
    err = p.stderr.read()
    if err and stream:
        sys.stderr.write(err)
    code = p.wait()
    if check and code != 0:
        die(f"command failed ({code}): {cmd}")
    return code, "".join(out)


def cmd_up(_):
    if os.path.exists(ID_FILE):
        old = modal.Sandbox.from_id(open(ID_FILE).read().strip())
        if old.poll() is None:
            die(f"sandbox {old.object_id} is still running; `box.py down` it first")
    app = modal.App.lookup(APP_NAME, create_if_missing=True)
    print(f"creating sandbox gpu={GPU} timeout={TIMEOUT_H}h …", flush=True)
    sb = modal.Sandbox.create(
        "sleep", "infinity", app=app, tags={"label": TAG if APP_NAME == TAG else APP_NAME}, image=image,
        gpu=GPU, cpu=16, memory=65536, timeout=int(TIMEOUT_H * 3600),
        secrets=[modal.Secret.from_name(SECRET_NAME)], encrypted_ports=[8080], env=ENV,
    )
    with open(ID_FILE, "w") as f:
        f.write(sb.object_id)
    print(f"sandbox {sb.object_id} up · shell: modal shell {sb.object_id}")
    print(f"dashboard: {sb.get_dashboard_url()}")


def cmd_boot(_):
    sb = sandbox()
    script = open(os.path.join(HERE, "bootstrap.sh"), "rb").read()
    put_bytes(sb, script, "/root/bootstrap.sh")
    run(sb, "bash /root/bootstrap.sh", env={"INSTANCE_ID": sb.object_id, "TAG": TAG})


def cmd_sh(a):
    code, _ = run(sandbox(), " ".join(a), check=False)
    sys.exit(code)


def cmd_bg(a):
    if len(a) < 2:
        die("bg <name> <cmd>")
    name, cmd = a[0], " ".join(a[1:])
    log = f"/root/hw/logs/{name}.log"
    run(sandbox(), f"mkdir -p /root/hw/logs; nohup bash -c {shlex.quote(cmd)} > {log} 2>&1 & "
                   f"echo $! > /root/hw/logs/{name}.pid; echo started {name} pid $(cat /root/hw/logs/{name}.pid) log {log}")


def cmd_tail(a):
    n = a[1] if len(a) > 1 else "40"
    name = a[0]
    run(sandbox(), f"tail -n {int(n)} /root/hw/logs/{name}.log; "
                   f"p=$(cat /root/hw/logs/{name}.pid 2>/dev/null); "
                   f"[ -n \"$p\" ] && (kill -0 $p 2>/dev/null && echo '[running]' || echo '[finished]')", check=False)


def cmd_phase(a):
    allowed = {"setup", "train", "eval", "serve", "load", "failover", "teardown"}
    if not a or a[0] not in allowed:
        die(f"phase one of {sorted(allowed)}")
    run(sandbox(), f"echo {a[0]} > /root/hw/PHASE && echo phase=$(cat /root/hw/PHASE) at $(date -u +%FT%TZ)")


def remote_path(p: str) -> str:
    """~/x or a path the local shell already expanded to $HOME/x (zsh does) -> /root/x on the box."""
    home = os.path.expanduser("~")
    if p == "~" or p.startswith("~/"):
        return "/root" + p[1:]
    if p == home or p.startswith(home + "/"):
        return "/root" + p[len(home):]
    return p


def put_bytes(sb: modal.Sandbox, data: bytes, remote: str) -> None:
    remote = remote_path(remote)
    tmp = f"{remote}.part"
    p = sb.exec("bash", "-c", f"mkdir -p \"$(dirname {shlex.quote(remote)})\" && cat > {shlex.quote(tmp)} "
                              f"&& mv {shlex.quote(tmp)} {shlex.quote(remote)}", text=False)
    for i in range(0, len(data), 1 << 20):
        p.stdin.write(data[i:i + (1 << 20)])
        p.stdin.drain()
    p.stdin.write_eof()
    p.stdin.drain()
    if p.wait() != 0:
        die(f"put {remote} failed: {p.stderr.read()!r}")


def cmd_put(a):
    if len(a) != 2:
        die("put <local> <remote>")
    data = open(a[0], "rb").read()
    put_bytes(sandbox(), data, a[1])
    print(f"put {a[0]} -> {remote_path(a[1])} ({len(data)} bytes)")


def cmd_get(a):
    if len(a) != 2:
        die("get <remote_dir> <local_dir>")
    remote = remote_path(a[0])
    parent, base = os.path.dirname(remote.rstrip("/")), os.path.basename(remote.rstrip("/"))
    p = sandbox().exec("tar", "-C", parent, "-cf", "-", base, text=False)
    buf = io.BytesIO()
    for chunk in p.stdout:
        buf.write(chunk)
    if p.wait() != 0:
        die(f"tar failed: {p.stderr.read()!r}")
    buf.seek(0)
    os.makedirs(a[1], exist_ok=True)
    with tarfile.open(fileobj=buf) as t:
        t.extractall(a[1], filter="tar")  # keeps bytes and mtimes as-is
    print(f"got {remote} -> {os.path.join(a[1], base)} ({buf.getbuffer().nbytes} bytes tar)")


def cmd_url(_):
    t = sandbox().tunnels()[8080]
    print(t.url)


def cmd_info(a):
    if len(a) != 1:
        die("info <out.json>")
    sb = sandbox()
    _, smi = run(sb, "nvidia-smi -L; nvidia-smi --query-gpu=index,uuid,name,memory.total,driver_version "
                     "--format=csv,noheader", stream=False, check=False)
    rec = {
        "provider": "modal", "captured_utc": utc(), "sandbox_id": sb.object_id, "app_name": APP_NAME,
        "label": TAG, "tags": sb.get_tags(), "gpu_spec": GPU, "cpu": 16, "memory_mb": 65536,
        "timeout_s": int(TIMEOUT_H * 3600), "image": "pytorch/pytorch:2.5.1-cuda12.4-cudnn9-runtime",
        "dashboard_url": sb.get_dashboard_url(), "status": "running" if sb.poll() is None else "exited",
        "nvidia_smi": smi.strip().splitlines(),
        "secrets": f"Modal secret '{SECRET_NAME}' (values not recorded)",
    }
    with open(a[0], "w") as f:
        json.dump(rec, f, indent=2, ensure_ascii=False)
    print(json.dumps(rec, indent=2, ensure_ascii=False))


def cmd_probe(_):
    _, out = run(sandbox(), "python3 /root/repo/hw/app/ai/modal_box/probe.py", stream=False, check=False)
    print(out.strip())


def cmd_down(a):
    if len(a) != 1:
        die("down <instances_empty.txt>")
    sb = sandbox()
    print("stopping recorder with SIGTERM (not -9) and waiting for final_push=ok …", flush=True)
    code, out = run(sb, "p=$(pgrep -f 'python3 .*recorder.py' | head -1); [ -n \"$p\" ] || { echo no recorder; exit 3; }; "
                        "kill $p; for i in $(seq 1 120); do grep -q 'final_push=ok' /root/recorder.log && break; sleep 1; done; "
                        "tail -n 3 /root/recorder.log; grep -q 'final_push=ok' /root/recorder.log",
                    stream=True, check=False)
    if code != 0 and os.environ.get("FORCE") != "1":
        die("recorder did not report final_push=ok; fix it (or FORCE=1) before deleting the box")
    sid = sb.object_id
    sb.terminate()
    for _ in range(60):
        if sb.poll() is not None:
            break
        time.sleep(1)
    os.remove(ID_FILE)
    app = modal.App.lookup(APP_NAME, create_if_missing=True)
    running = [s.object_id for s in modal.Sandbox.list(app_id=app.app_id)]
    apps = subprocess.run(["modal", "app", "list"], capture_output=True, text=True).stdout
    lines = [f"{utc()} modal sandbox list after terminate", f"terminated: {sid} (label {TAG if APP_NAME == TAG else APP_NAME})",
             f"running sandboxes in app {APP_NAME}: {len(running)}"] + [f"  {s}" for s in running]
    lines += ["", "$ modal app list", apps.rstrip()]
    with open(a[0], "w") as f:
        f.write("\n".join(lines) + "\n")
    print("\n".join(lines))
    if running:
        die("some sandboxes still run: terminate them before recording instances_empty.txt")


def cmd_id(_):
    print(sandbox().object_id)


COMMANDS = {"up": cmd_up, "boot": cmd_boot, "sh": cmd_sh, "bg": cmd_bg, "tail": cmd_tail, "phase": cmd_phase,
            "put": cmd_put, "get": cmd_get, "url": cmd_url, "info": cmd_info, "probe": cmd_probe,
            "down": cmd_down, "id": cmd_id}

if __name__ == "__main__":
    if len(sys.argv) < 2 or sys.argv[1] not in COMMANDS:
        print(__doc__); sys.exit(1)
    COMMANDS[sys.argv[1]](sys.argv[2:])
