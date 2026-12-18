#!/usr/bin/env bash
# Local demo: run the real YOLO model server on this Mac so the web shows real detection boxes.
#   bash hw/app/ai/serve/run_local.sh              # baseline yolo11s (COCO car/bus/truck) on mps, port 8199
#   MODEL=trained WEIGHTS=.rehearsal/results/weights/best.pt bash hw/app/ai/serve/run_local.sh
# Then in hw/app/.env set AI_BASE_URL=http://host.docker.internal:8199 and run: docker compose up -d web
# (This bypasses NGINX: demo only. Grading uses mock mode; phase C uses NGINX on the Modal GPU box.)
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../../../.." && pwd)"
export MODEL="${MODEL:-baseline}" DEVICE="${DEVICE:-mps}" PORT="${PORT:-8199}" AI_API_KEY="${AI_API_KEY:-mock-dev-key}"
export WEIGHTS="${WEIGHTS:-$ROOT/.rehearsal/results/weights/best.pt}"
if [ "$MODEL" = "trained" ]; then
  export TRAIN_CONFIG="${TRAIN_CONFIG:-$ROOT/.rehearsal/results/train-config.json}"   # conf chosen on validation
else
  export TRAIN_CONFIG="${TRAIN_CONFIG:-/nonexistent}" CONF_THRESHOLD="${CONF_THRESHOLD:-0.25}"  # demo default for baseline
fi
mkdir -p "$ROOT/.rehearsal" && cd "$ROOT/.rehearsal"   # yolo11s.pt is downloaded here
echo "model=$MODEL device=$DEVICE port=$PORT conf=${CONF_THRESHOLD:-from $TRAIN_CONFIG}"
exec "$ROOT/.venv/bin/uvicorn" --app-dir "$ROOT/hw/app/ai/serve" server:app --host 0.0.0.0 --port "$PORT"
