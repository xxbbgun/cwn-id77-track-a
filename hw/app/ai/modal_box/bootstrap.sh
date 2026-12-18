#!/usr/bin/env bash
# Runs INSIDE the Modal sandbox (via `box.py boot`). Spec "ขั้นที่ 2": clone, start recorder first.
# Needs env: NONCE, TAG, INSTANCE_ID (sandbox id, passed by box.py), GH_EVIDENCE_TOKEN (Modal secret).
# Safe to re-run: every step checks whether it is already done.
set -euo pipefail
REPO_URL="https://github.com/xxbbgun/cwn-id77-track-a.git"
RECORDER_URL="https://raw.githubusercontent.com/Tuchsanai/Teaching_CWN2026/main/05_Final_Homework/t0_kit/recorder.py"
RECORDER_SHA="954d3c36115e00a9f0d90f5f1024283e3d6addc6126e3ac0ead50517545d4f3a"
: "${NONCE:?}" "${TAG:?}" "${INSTANCE_ID:?}" "${GH_EVIDENCE_TOKEN:?missing in Modal secret}"
cd /root
mkdir -p ~/hw/results/train ~/hw/run ~/hw/logs

# 1. nvidia-smi where recorder.py looks for it (/usr/bin, /usr/local/nvidia/bin, /usr/local/bin).
#    Link the real driver binary; recorder.py itself is never changed.
if [ ! -x /usr/bin/nvidia-smi ] && [ ! -x /usr/local/nvidia/bin/nvidia-smi ] && [ ! -x /usr/local/bin/nvidia-smi ]; then
  smi=$(command -v nvidia-smi || true)
  [ -n "$smi" ] || { echo "nvidia-smi not found in PATH" >&2; exit 1; }
  ln -sf "$(readlink -f "$smi")" /usr/local/bin/nvidia-smi
  echo "linked /usr/local/bin/nvidia-smi -> $(readlink -f "$smi")"
fi
nvidia-smi -L

# 2. two GPUs visible to torch
python3 -c "import torch;n=torch.cuda.device_count();print('cuda',torch.cuda.is_available(),n);assert n==2"

# 3. code (main) and the evidence-live branch (token stays in this container only)
[ -d ~/repo/.git ] || git clone --depth 1 "$REPO_URL" ~/repo
git -C ~/repo log -1 --format='repo %h %s'
if [ ! -d ~/evidence/.git ]; then
  git clone --branch evidence-live --single-branch \
    "https://x-access-token:${GH_EVIDENCE_TOKEN}@github.com/xxbbgun/cwn-id77-track-a.git" ~/evidence
fi
mkdir -p ~/evidence/evidence/live/timelapse/frames
grep -qx "$TAG" ~/evidence/evidence/live/TAG || { echo "evidence-live TAG != $TAG" >&2; exit 1; }

# 4. recorder.py from t0_kit, checked against the published sha256, started FIRST
[ -f ~/recorder.py ] || curl -fsSL "$RECORDER_URL" -o ~/recorder.py
echo "$RECORDER_SHA  /root/recorder.py" | sha256sum -c -
[ -s ~/hw/PHASE ] || echo setup > ~/hw/PHASE
if pgrep -f 'python3 .*recorder.py' >/dev/null; then
  echo "recorder already running (pid $(pgrep -f 'python3 .*recorder.py' | head -1))"
else
  nohup python3 ~/recorder.py --nonce "$NONCE" --examinee 77a \
    --repo ~/evidence --watch ~/hw/results --phase-file ~/hw/PHASE \
    --instance-id "$INSTANCE_ID" > ~/recorder.log 2>&1 &
  echo "recorder started pid $!"
  sleep 15
fi
tail -n 5 ~/recorder.log
echo "phase=$(cat ~/hw/PHASE) · next: box.py info → put modal_instance_start.json into ~/evidence/evidence/live/"
