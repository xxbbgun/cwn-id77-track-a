#!/usr/bin/env bash
# Local rehearsal of M1 -> M3 on a small subset (NOT the real run; results are not submitted).
#
#   bash hw/app/ai/rehearse.sh                 # 120 images/split, 5 min, Apple GPU (mps)
#   LIMIT=60 MINUTES=2 DEVICE=cpu bash hw/app/ai/rehearse.sh
#
# Output goes to .rehearsal/ at the repo root (gitignored).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
AI="$ROOT/hw/app/ai"
PY="${PY:-$ROOT/.venv/bin/python}"
OUT="$ROOT/.rehearsal"
LIMIT="${LIMIT:-120}"
MINUTES="${MINUTES:-5}"
DEVICE="${DEVICE:-mps}"
BATCH="${BATCH:-8}"
export NONCE="${NONCE:-rehearsal0000}"   # dummy; the real nonce is only used on Vast.ai

if [ ! -x "$PY" ]; then
  echo "creating .venv and installing libraries (first time only)..."
  python3 -m venv "$ROOT/.venv"
  "$ROOT/.venv/bin/pip" install -q --upgrade pip
  "$ROOT/.venv/bin/pip" install -q ultralytics pandas pyarrow huggingface_hub matplotlib pillow
fi

rm -rf "$OUT" && mkdir -p "$OUT"
cd "$OUT"   # yolo11s.pt and runs/ land here, not in the repo

echo "== 0/4 unit tests (rules + metrics)"
"$PY" "$AI/test_common.py"

echo "== 1/4 M1 prep_data: $LIMIT images per split"
"$PY" "$AI/train/prep_data.py" --out "$OUT/data" --results "$OUT/results" --limit "$LIMIT"

echo "== 2/4 M2 train: $MINUTES min on $DEVICE"
"$PY" "$AI/train/train.py" --data "$OUT/data/data.yaml" --results "$OUT/results" \
  --minutes "$MINUTES" --batch "$BATCH" --device "$DEVICE" --workers 2 --project "$OUT/runs" \
  2>&1 | grep -E '^\[hw|best.pt|done:|Error|error' || true

echo "== 3/4 M3 eval_val: baseline vs trained on validation"
"$PY" "$AI/eval/eval_val.py" --data "$OUT/data" --results "$OUT/results" --device "$DEVICE"

echo "== 4/4 recompute metrics from val_predictions.jsonl"
"$PY" "$AI/eval/score.py" "$OUT/results/val_predictions.jsonl" | grep -E '"(baseline|trained)"|status_agreement"|wape_|mismatch'

echo
echo "done. open: $OUT/results/curves.png  ·  $OUT/results/DATA-CARD.md  ·  $OUT/results/val_summary.json"
