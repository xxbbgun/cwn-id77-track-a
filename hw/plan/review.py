#!/usr/bin/env python3
"""Have an other-vendor reviewer (Codex CLI · OpenAI) check the `review` blocks in blocks.json, and keep the evidence.

python hw/plan/review.py B04 1      → review block B04, round 1

Steps
  1. Export only the files tracked in git (git archive HEAD) into a temp folder, so the reviewer
     never sees .env or anything gitignored
  2. Run `codex exec --json -s read-only` in that folder, with a prompt built from the block's done criteria
  3. Save the review to hw/agent-team/reviews/<id>-r<round>.md
  4. Append 1 line to hw/agent-team/reviews/reviews.jsonl (actuals.py merges it into ledger.jsonl)
     with tokens taken from the usage events Codex reports
"""
import glob, json, os, re, subprocess, sys, tempfile, datetime as dt

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(os.path.dirname(HERE), 'agent-team', 'reviews')
BLOCKS = {b['id']: b for b in json.load(open(os.path.join(HERE, 'blocks.json')))['blocks']}
FILES = {
    'B04': ['hw/app/web/lib/rules.mjs', 'hw/app/web/lib/rules.test.mjs', 'hw/docs/REQUIREMENTS.md', 'hw/docs/BUGS-SECRET.md'],
    'B06': ['hw/app/web/lib/dispatcher.js', 'hw/app/web/app/api/telemetry/route.js', 'hw/app/web/lib/db.js',
            'hw/app/web/lib/items.js', 'hw/app/mock-ai/server.js', 'hw/app/nginx/templates/default.conf.template',
            'hw/docs/DESIGN.md', 'hw/docs/REQUIREMENTS.md'],
    'B12': ['hw/test/TEST-PLAN.md', 'hw/test/TEST-REPORT.md', 'hw/test/e2e/specs/', 'hw/test/e2e/playwright.config.mjs',
            'hw/docs/REQUIREMENTS.md', 'hw/app/smoke.sh'],
}
# Targets outside blocks.json: D3 = the Test Plan cross-check by another vendor (hw/test/PLAN-REVIEW.md)
SPECIAL = {
    'D3': {
        'title': 'Test Plan (hw/test/TEST-PLAN.md) · ขั้น D2/D3',
        'done': ('≥ 30 Test Case (code TC-…) · has every minimum Test Case from the problem file (TC-R1-1..6, TC-R2-1..3, TC-R3-1..3, '
                 'TC-R4-1..3, TC-PRI-1, TC-MOCK-1) with expected results matching the boundary table · every FR and BR in REQUIREMENTS.md '
                 'has a Test Case (traceability) · covers the general rules G1–G12 and the web tests V1–V17 · numeric Exit Criteria · '
                 'test data matches TEST-DATA.md'),
        'files': ['hw/test/TEST-PLAN.md', 'hw/docs/REQUIREMENTS.md', 'hw/docs/USER-STORIES.md', 'hw/docs/TEST-DATA.md',
                  '_spec/SPEC-EXCERPT.md (excerpt of the problem spec: G1–G12, V1–V17, R1–R4 boundary values, minimum Test Cases)'],
        'severity': ('high = a required minimum Test Case is missing, an expected result disagrees with the spec, '
                     'an FR/BR has no Test Case, or an Exit Criterion is not a number · '
                     'medium = coverage gap or ambiguity that could make the plan test the wrong thing · low = wording/format'),
    },
}
SECRET = re.compile(r'ak-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY')

PROMPT = """You are the reviewer (from a different vendor than the author) for block {id} of the RoadCount project (CWN final homework, track A problem 1).
Author: Claude Code (Anthropic) · you: Codex CLI (OpenAI) · read-only, do not edit any file

Block: {id} · {title}
Done criteria the block must meet:
{done}

Files to check (relative to the current folder):
{files}

What to do
1. Read the files above and check them against the done criteria and REQUIREMENTS.md, focusing on boundary values and correctness
2. Run only read-only commands where needed, such as `node --test` on a test that has no dependencies. Do not install anything, do not use the network
3. Answer in Thai, as Markdown, in this format:

## สรุป
(1–3 lines)

## ข้อค้นพบ
| # | ความรุนแรง (สูง/กลาง/ต่ำ) | ไฟล์:บรรทัด | ปัญหา | ข้อเสนอแก้ |
|---|---|---|---|---|

(if nothing was found, write "ไม่พบปัญหา")

The last line must be exactly one of these:
VERDICT: APPROVED
VERDICT: CHANGES_REQUESTED
(CHANGES_REQUESTED only when there is at least one high-severity finding)
{severity}
{extra}"""


def find_usage(obj, acc):
    """collect every dict that holds input_tokens/output_tokens (Codex's usage events)"""
    if isinstance(obj, dict):
        if 'input_tokens' in obj and 'output_tokens' in obj:
            acc.append(obj)
        for v in obj.values():
            find_usage(v, acc)
    elif isinstance(obj, list):
        for v in obj:
            find_usage(v, acc)


def main(bid, rnd, extra=''):
    b = BLOCKS.get(bid) or SPECIAL[bid]
    assert bid in SPECIAL or b['skill'] == 'review', f'{bid} is not a review block'
    files = b.get('files') or FILES[bid]
    os.makedirs(OUT, exist_ok=True)
    with tempfile.TemporaryDirectory(prefix='rc-review-') as src:
        subprocess.run(f'git -C "{ROOT}" archive HEAD hw/app hw/docs hw/test | tar -x -C "{src}"',
                       shell=True, check=True)
        # files not committed yet (written in this round) → copy from the working tree, but only files tracked in git
        changed = subprocess.run(['git', '-C', ROOT, 'diff', '--name-only', 'HEAD', '--', 'hw/app', 'hw/docs', 'hw/test'],
                                 capture_output=True, text=True).stdout.split()
        for f in changed:
            if os.path.exists(os.path.join(ROOT, f)):
                os.makedirs(os.path.dirname(os.path.join(src, f)), exist_ok=True)
                with open(os.path.join(ROOT, f), 'rb') as r, open(os.path.join(src, f), 'wb') as w:
                    w.write(r.read())
        # spec excerpt (a public document) for the reviewer to compare against: REVIEW_SPEC_DIR → _spec/
        spec_dir = os.environ.get('REVIEW_SPEC_DIR')
        if spec_dir:
            os.makedirs(os.path.join(src, '_spec'), exist_ok=True)
            for f in os.listdir(spec_dir):
                with open(os.path.join(spec_dir, f), 'rb') as r, open(os.path.join(src, '_spec', f), 'wb') as w:
                    w.write(r.read())
        # earlier review rounds (the reply in round 2+ refers to them)
        prev = os.path.join(src, 'agent-team', 'reviews')
        os.makedirs(prev, exist_ok=True)
        for f in sorted(os.listdir(OUT)):
            if f.startswith(bid + '-r') and f.endswith('.md'):
                with open(os.path.join(OUT, f), 'rb') as r, open(os.path.join(prev, f), 'wb') as w:
                    w.write(r.read())
        assert not any(n == '.env' for _, _, fs in os.walk(src) for n in fs), '.env found in the export'
        sev = b.get('severity', '')
        prompt = PROMPT.format(id=bid, title=b['title'], done=b['done'],
                               files='\n'.join('- ' + f for f in files),
                               severity=f'Severity levels: {sev}' if sev else '', extra=extra)
        last = os.path.join(src, '_last.md')
        t0 = dt.datetime.now(dt.timezone.utc)
        p = subprocess.run(['codex', 'exec', '--json', '-s', 'read-only', '--skip-git-repo-check',
                            '-C', src, '-o', last, prompt], capture_output=True, text=True)
        t1 = dt.datetime.now(dt.timezone.utc)
        if p.returncode != 0:
            sys.stderr.write(p.stderr[-2000:])
            raise SystemExit(f'codex exit {p.returncode}')
        review = open(last).read()
    usages, model = [], None
    for line in p.stdout.splitlines():
        try:
            ev = json.loads(line)
        except ValueError:
            continue
        find_usage(ev, usages)
        mm = re.search(r'"model"\s*:\s*"([^"]+)"', line)
        model = model or (mm and mm.group(1))
    if not model:   # codex exec --json does not report the model → read it from Codex's session log for this run (cwd = temp folder)
        for fn in sorted(glob.glob(os.path.expanduser('~/.codex/sessions/**/*.jsonl'), recursive=True),
                         key=os.path.getmtime, reverse=True)[:20]:
            txt = open(fn, encoding='utf-8', errors='ignore').read()
            if os.path.basename(src) in txt:
                mm = re.search(r'"model"\s*:\s*"([^"]+)"', txt)
                model = mm and mm.group(1)
                break
    u = usages[-1] if usages else {}
    tok_in = u.get('input_tokens', 0) - u.get('cached_input_tokens', 0)   # same definition: exclude cache read
    tokens = max(tok_in, 0) + u.get('output_tokens', 0)
    # Codex links files with the absolute path of the temp folder → make them relative to the repo (don't leak local machine paths)
    review = re.sub(r'/(?:private/)?(?:var/folders|tmp)/[^)\s]*?/rc-review-[A-Za-z0-9_]+/', '', review)
    if SECRET.search(review):
        raise SystemExit('the review contains a key/token pattern; not saved')
    m = re.findall(r'VERDICT:\s*(APPROVED|CHANGES_REQUESTED)', review)
    verdict = m[-1] if m else 'UNKNOWN'
    fn = os.path.join(OUT, f'{bid}-r{rnd}.md')
    with open(fn, 'w') as f:
        f.write(f'# Review {bid} · round {rnd}\n\n'
                f'- reviewer: codex1 · Codex CLI (OpenAI){" · " + model if model else ""}\n'
                f'- author: claude-code · Claude Code (Anthropic)\n'
                f'- time: {t0:%Y-%m-%d %H:%M:%S}–{t1:%H:%M:%S} UTC · tokens {tokens:,} (input {u.get("input_tokens", 0):,}, '
                f'cached {u.get("cached_input_tokens", 0):,}, output {u.get("output_tokens", 0):,})\n'
                f'- checked from: git archive HEAD (+ files changed in this round) · sandbox read-only\n\n---\n\n{review}\n')
    line = {'ts': t1.isoformat(), 'block': bid, 'event': 'review', 'round': rnd, 'account': 'codex1',
            'cli': 'codex', 'vendor': 'openai', 'model': model or 'codex-default', 'tokens': tokens,
            'minutes': round((t1 - t0).total_seconds() / 60, 2), 'verdict': verdict,
            'file': f'agent-team/reviews/{bid}-r{rnd}.md'}
    with open(os.path.join(OUT, 'reviews.jsonl'), 'a') as f:
        f.write(json.dumps(line, ensure_ascii=False) + '\n')
    print(json.dumps(line, ensure_ascii=False))


if __name__ == '__main__':
    main(sys.argv[1], int(sys.argv[2]), sys.argv[3] if len(sys.argv) > 3 else '')
