#!/usr/bin/env bash
# Start / stop the track-A model processes on the GPU node (all bind 127.0.0.1, behind NGINX :8080).
#
#   launch.sh c1 [trained|baseline]   1 process GPU 0 port 8101, MAX_BATCH=1
#   launch.sh c2 [trained|baseline]   1 process GPU 0 port 8101, MAX_BATCH=$MAX_BATCH (micro-batching)
#   launch.sh c3 [trained|baseline]   $PROCS_PER_GPU processes per GPU: 8101.. (GPU 0) and 8201.. (GPU 1)
#   launch.sh stop [all|0|1]          SIGKILL a GPU group (failover uses `stop 1`) or everything
#   launch.sh start-group 1           restart one group with the config/model last launched
#   launch.sh status
#   launch.sh nginx <c1|c2|c3>        point ~/hw/run/nginx.conf at that config's file, start or reload NGINX
#
# Env: PROCS_PER_GPU=4 MAX_BATCH=32 BATCH_WAIT_MS=5 PYTHON=python3 (SERVE_DEVICE=mps: Mac rehearsal only)
# Key: read from ~/hw/secrets/ai_api_key (written by nginx_conf.py --write-key), never from the repo.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
RUN="$HOME/hw/run"; LOGS="$HOME/hw/logs"; mkdir -p "$RUN" "$LOGS"
PYTHON="${PYTHON:-python3}"
PROCS_PER_GPU="${PROCS_PER_GPU:-4}"
MAX_BATCH="${MAX_BATCH:-32}"
BATCH_WAIT_MS="${BATCH_WAIT_MS:-5}"
KEY_FILE="$HOME/hw/secrets/ai_api_key"

ports_of() {  # ports_of <config> <group>
  local cfg=$1 g=$2 n
  if [ "$cfg" = c3 ]; then n=$PROCS_PER_GPU; else [ "$g" = 0 ] && n=1 || n=0; fi
  for ((i = 1; i <= n; i++)); do echo $(( (g == 0 ? 8100 : 8200) + i )); done
}

start_one() {  # start_one <port> <gpu> <model> <max_batch>
  local port=$1 gpu=$2 model=$3 mb=$4
  # exec: the pid written below is uvicorn itself, not a wrapper shell
  ( cd "$RUN" && CUDA_VISIBLE_DEVICES=$gpu DEVICE=${SERVE_DEVICE:-0} PORT=$port MODEL=$model MAX_BATCH=$mb \
      BATCH_WAIT_MS=$BATCH_WAIT_MS AI_API_KEY="$(cat "$KEY_FILE")" \
      WEIGHTS="$HOME/hw/results/train/weights/best.pt" TRAIN_CONFIG="$HOME/hw/results/train/train-config.json" \
      exec nohup "$PYTHON" -m uvicorn --app-dir "$HERE" server:app --host 127.0.0.1 --port "$port" \
      --log-level warning > "$LOGS/serve_$port.log" 2>&1 ) &
  echo $! > "$RUN/serve_$port.pid"
}

stop_group() {  # stop_group <0|1|all>
  local f port
  for f in "$RUN"/serve_*.pid; do
    [ -e "$f" ] || continue
    port=$(basename "$f" .pid); port=${port#serve_}
    if [ "$1" = all ] || { [ "$1" = 0 ] && [ "$port" -lt 8200 ]; } || { [ "$1" = 1 ] && [ "$port" -ge 8200 ]; }; then
      kill -9 "$(cat "$f")" 2>/dev/null || true
      pkill -9 -f -- "uvicorn .*--port $port( |$)" 2>/dev/null || true   # anything else still on the port
      rm -f "$f"
      echo "stopped $port"
    fi
  done
}

wait_health() {  # wait_health <model> <ports...>
  local model=$1; shift
  for port in "$@"; do
    for _ in $(seq 1 180); do
      body=$(curl -sf "http://127.0.0.1:$port/health" 2>/dev/null || true)
      [ -n "$body" ] && break; sleep 1
    done
    echo "$body" | grep -q "\"model\":\"$model\"" || { echo "port $port not healthy as $model: $body" >&2; exit 1; }
    echo "up $port $body"
  done
}

start_group() {  # start_group <config> <model> <group>
  local cfg=$1 model=$2 g=$3 mb ports
  [ "$cfg" = c1 ] && mb=1 || mb=$MAX_BATCH
  ports=$(ports_of "$cfg" "$g")
  [ -n "$ports" ] || return 0
  for p in $ports; do start_one "$p" "$g" "$model" "$mb"; done
  # shellcheck disable=SC2086
  wait_health "$model" $ports
}

cmd=${1:-}
case "$cmd" in
  c1|c2|c3)
    model=${2:-trained}
    [ -s "$KEY_FILE" ] || { echo "missing $KEY_FILE: run nginx_conf.py --write-key first" >&2; exit 1; }
    stop_group all
    echo "$cmd $model $PROCS_PER_GPU $MAX_BATCH" > "$RUN/state"
    start_group "$cmd" "$model" 0
    start_group "$cmd" "$model" 1
    echo "config=$cmd model=$model procs_per_gpu=$PROCS_PER_GPU max_batch=$([ "$cmd" = c1 ] && echo 1 || echo "$MAX_BATCH") batch_wait_ms=$BATCH_WAIT_MS"
    ;;
  stop) stop_group "${2:-all}" ;;
  start-group)
    read -r cfg model PROCS_PER_GPU MAX_BATCH < "$RUN/state"
    start_group "$cfg" "$model" "${2:?group 0 or 1}"
    ;;
  nginx)
    case "${2:-}" in c1|c2) src="nginx_$2.conf" ;; c3) src=nginx.conf ;; *) echo "nginx c1|c2|c3" >&2; exit 1 ;; esac
    # reload re-reads the path NGINX was started with, so start it on a stable symlink
    ln -sf "$HOME/hw/results/serving/$src" "$RUN/nginx.conf"
    nginx -t -c "$RUN/nginx.conf"
    if [ -s "$RUN/nginx.pid" ] && kill -0 "$(cat "$RUN/nginx.pid")" 2>/dev/null; then
      nginx -c "$RUN/nginx.conf" -s reload; echo "nginx reloaded -> $src"
    else
      nginx -c "$RUN/nginx.conf"; echo "nginx started -> $src"
    fi
    ;;
  status)
    cat "$RUN/state" 2>/dev/null || true
    for f in "$RUN"/serve_*.pid; do [ -e "$f" ] && echo "$(basename "$f" .pid) pid $(cat "$f")"; done
    ;;
  *) sed -n '2,14p' "$0"; exit 1 ;;
esac
