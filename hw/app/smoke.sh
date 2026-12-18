#!/usr/bin/env bash
# Quick smoke test of the mock-mode web after `docker compose up -d --build` (not the Playwright suite).
#   bash hw/app/smoke.sh            # BASE=http://127.0.0.1:3430
# Checks: health · 4 logins · R1–R4 + G7 + mock default boundaries · G1/G3 · G5 fail2/poison ·
#         G6 429 · G8 reason · G12 · report row · telemetry upstreams.
set -uo pipefail
BASE="${BASE:-http://127.0.0.1:3430}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PY="${PY:-$ROOT/.venv/bin/python}"
FIX="$ROOT/hw/test/fixtures/out"
TK="X-Test-Key: hw-test-key"
J=$(mktemp -d)
PASS=0; FAIL=0
ok()   { PASS=$((PASS+1)); printf '  \033[32mPASS\033[0m %s\n' "$1"; }
bad()  { FAIL=$((FAIL+1)); printf '  \033[31mFAIL\033[0m %s  (%s)\n' "$1" "$2"; }
check(){ [ "$2" = "$3" ] && ok "$1" || bad "$1" "got '$2' want '$3'"; }

login() { curl -s -c "$J/$1" -H 'Content-Type: application/json' -d "{\"username\":\"$1\",\"password\":\"${2:-Hw-test-pass}\"}" -o /dev/null -w '%{http_code}' "$BASE/api/auth/login"; }
send()  { # send <user> <urgent> files... -> http code
  local u=$1 urg=$2; shift 2; local args=()
  for f in "$@"; do args+=(-F "files=@$f"); done
  curl -s -b "$J/$u" -F "urgent=$urg" "${args[@]}" -o "$J/last" -D "$J/hdr" -w '%{http_code}' "$BASE/api/batches"; }
results() { curl -s -b "$J/reviewer1" "$BASE/api/results"; }
status_of() { results | "$PY" -c "import json,sys; d=json.load(sys.stdin)['items']; m=[i for i in d if i['filename']==sys.argv[1]]; print(m[0]['status'] if m else 'MISSING')" "$1"; }
field_of() { results | "$PY" -c "import json,sys; d=json.load(sys.stdin)['items']; m=[i for i in d if i['filename']==sys.argv[1]]; print(m[0][sys.argv[2]] if m else 'MISSING')" "$1" "$2"; }
wait_idle() { for _ in $(seq 1 120); do n=$(results | "$PY" -c "import json,sys; print(sum(i['status'] in ('QUEUED','PROCESSING') for i in json.load(sys.stdin)['items']))"); [ "$n" = 0 ] && return; sleep 0.5; done; }
reset() { curl -s -X POST -H "$TK" "$BASE/api/test/reset" -o /dev/null; }
pause() { curl -s -X POST -H "$TK" -H 'Content-Type: application/json' -d "{\"paused\":$1}" "$BASE/api/test/dispatcher" -o /dev/null; }

echo "== fixtures"; "$PY" "$ROOT/hw/test/fixtures/make_fixtures.py" "$FIX" >/dev/null && echo "  ok $FIX"

echo "== V1 health + login"
check "health 200" "$(curl -s -o /dev/null -w '%{http_code}' "$BASE/api/health")" 200
for u in staff1 staff2 reviewer1 admin1; do check "login $u" "$(login $u)" 200; done
check "wrong password 401" "$(login staff1 nope)" 401; login staff1 >/dev/null
reset

echo "== V2–V6 R1–R4 · G7 · mock default (staff1, 640x640 unless noted)"
F=(c15_b0_t0 c16_b0_t0 c17_b0_t0 c30_b0_t0 c31_b0_t0 c32_b0_t0 c7_b3_t0 c6_b4_t0 c5_b5_t0 c9_b0_t7 c8_b0_t8 c7_b0_t9 photo)
W=(OK WARN WARN WARN ALERT ALERT OK OK WARN WARN ALERT ALERT OK)
files=(); for f in "${F[@]}"; do files+=("$FIX/$f.jpg"); done
check "send 13 boundary files" "$(send staff1 false "${files[@]}")" 201
check "send R4/G7 files" "$(send staff1 false "$FIX/c5_b0_t0_h319.jpg" "$FIX/c5_b0_t0_h320.jpg" "$FIX/c5_b0_t0_h321.jpg" "$FIX/c2_b0_t8_h319.jpg")" 201
wait_idle
for i in "${!F[@]}"; do check "${F[$i]}" "$(status_of "${F[$i]}.jpg")" "${W[$i]}"; done
check "640x319 c5_b0_t0" "$(status_of c5_b0_t0_h319.jpg)" INVALID
check "640x320 c5_b0_t0" "$(status_of c5_b0_t0_h320.jpg)" OK
check "640x321 c5_b0_t0" "$(status_of c5_b0_t0_h321.jpg)" OK
check "G7 640x319 c2_b0_t8" "$(status_of c2_b0_t8_h319.jpg)" INVALID

echo "== V7 G1 / G2 · V8 G3"
mk() { for i in $(seq 1 "$1"); do cp "$FIX/c5_b0_t0.jpg" "$J/c5_b0_t0_n$i.jpg"; echo "$J/c5_b0_t0_n$i.jpg"; done; }
rm -f "$J"/c5_b0_t0_n*.jpg
check "G1 30 accepted" "$(send staff1 false $(mk 30))" 201
check "G1 31 rejected" "$(send staff1 false $(mk 31))" 400
check "G2 5,242,880 B accepted" "$(send staff1 false "$FIX/c4_b0_t0_size_max.jpg")" 201
check "G2 5,242,881 B rejected" "$(send staff1 false "$FIX/c4_b0_t0_size_max+1.jpg")" 400
check "G2 gif rejected" "$(send staff1 false "$FIX/c4_b0_t0_png.png" "$FIX/c4_b0_t0_wrongtype.gif")" 400
check "G3 urgent 5 accepted" "$(send staff1 true $(mk 5))" 201
check "G3 urgent 6 rejected" "$(send staff1 true $(mk 6))" 400
wait_idle

echo "== V10 G5"
reset
check "send fail2+poison" "$(send staff1 false "$FIX/c3_b0_t0_fail2.jpg" "$FIX/c3_b0_t0_poison.jpg" "$FIX/c5_b0_t0.jpg")" 201
wait_idle
check "fail2 -> OK" "$(status_of c3_b0_t0_fail2.jpg)" OK
check "fail2 attempts 3" "$(field_of c3_b0_t0_fail2.jpg attempts)" 3
check "poison -> ERROR" "$(status_of c3_b0_t0_poison.jpg)" ERROR
check "poison attempts 3" "$(field_of c3_b0_t0_poison.jpg attempts)" 3

echo "== V11 G6"
reset; pause true
for _ in 1 2 3 4 5 6; do send staff1 false $(mk 30) >/dev/null; done   # 180
rm -f "$J"/c5_b0_t0_n*.jpg
check "P+n=199 accepted" "$(send staff1 false $(mk 19))" 201
check "P+n=200 accepted" "$(send staff1 false "$FIX/c5_b0_t0.jpg")" 201
check "P+n=201 -> 429" "$(send staff1 false "$FIX/c15_b0_t0.jpg")" 429
check "Retry-After 60" "$(grep -i '^retry-after' "$J/hdr" | tr -d '\r' | awk '{print $2}')" 60
check "urgent still accepted" "$(send staff1 true "$FIX/c16_b0_t0.jpg")" 201
reset

echo "== V12 G8 · V14 G12"
send staff1 false "$FIX/c15_b0_t0.jpg" >/dev/null; wait_idle
ID=$(field_of c15_b0_t0.jpg id)
ov() { curl -s -b "$J/$1" -H 'Content-Type: application/json' -d "{\"status\":\"WARN\",\"reason\":\"$2\"}" -o /dev/null -w '%{http_code}' "$BASE/api/results/$ID/override"; }
check "reason 9 rejected" "$(ov reviewer1 '  รถติดหนัก  ')" 400
check "reason 10 accepted" "$(ov reviewer1 'รถติดหนักม')" 200
check "status now WARN" "$(status_of c15_b0_t0.jpg)" WARN
check "original stays OK" "$(field_of c15_b0_t0.jpg computed_status)" OK
check "staff1 cannot override" "$(ov staff1 'รถติดหนักมาก')" 403
check "admin1 cannot submit" "$(send admin1 false "$FIX/c5_b0_t0.jpg")" 403
check "staff2 sees no U1 rows" "$(curl -s -b "$J/staff2" "$BASE/api/results" | "$PY" -c "import json,sys; print(sum(i['unit']=='U1' for i in json.load(sys.stdin)['items']))")" 0
check "staff1 /telemetry -> /login" "$(curl -s -b "$J/staff1" -o /dev/null -w '%{redirect_url}' "$BASE/telemetry" | sed 's#.*/login.*#/login#')" /login

echo "== V13 report · V15 telemetry"
R=$(curl -s -b "$J/reviewer1" "$BASE/api/report")
check "U1 ok_rate after override (0 OK of 1)" "$(echo "$R" | "$PY" -c "import json,sys; print([r for r in json.load(sys.stdin)['rows'] if r['unit']=='U1'][0]['ok_rate'])")" 0.0
check "CSV header" "$(curl -s -b "$J/reviewer1" "$BASE/api/report/csv" | head -1)" "date,unit,total,ok,warn,alert,invalid,error,ok_rate"
send staff1 false $(mk 30) >/dev/null; wait_idle
check "2 upstreams with count>0" "$(curl -s -b "$J/admin1" "$BASE/api/telemetry" | "$PY" -c "import json,sys; print(sum(u['ok_count']>0 for u in json.load(sys.stdin)['upstreams']))")" 2
check "nginx log has 2 upstream ports" "$(grep -oE ':(8101|8201)\|' "$ROOT/hw/app/logs/nginx_access.log" 2>/dev/null | sort -u | wc -l | tr -d ' ')" 2

echo
echo "PASS $PASS · FAIL $FAIL"
rm -rf "$J"
[ "$FAIL" = 0 ]
