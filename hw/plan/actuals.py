#!/usr/bin/env python3
"""Rebuild per-block actuals (time, rounds, tokens) from the Claude Code transcript.

There was no agent-team run on this machine: one Claude Code session wrote the whole project.
This script reads only metadata from that session's transcript (.jsonl). It never copies
message text, so a key or token pasted in the chat cannot end up in the output:
  - timestamp, model, usage of each assistant message
  - the file_path of Write/Edit, and the paths that appear in Bash commands (used to tell which block it is)
  - the timestamp of messages the user typed (used to count rounds)

Rules
  - Each assistant message belongs to the block of the most recent file it touched (carried forward to the next message)
  - tokens = input + output + cache_creation (not cache_read), the same definition as the example REPORT
  - minutes = sum of gaps between consecutive messages of the same block, each gap capped at IDLE_CAP minutes
  - rounds = number of user messages whose work afterwards lands in that block
  - the cutoff is the user message that started category B (this planning work itself is not counted)

Usage: python hw/plan/actuals.py <transcript.jsonl>  → writes hw/plan/actuals.json, hw/agent-team/*
"""
import json, re, sys, os, datetime as dt
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
HW = os.path.dirname(HERE)
IDLE_CAP = 5.0  # minutes
CUTOFF_MARK = 'ทำหมวด B'

# Path pattern → block (checked in order; the first match wins)
RULES = [
    (r'hw/plan/|hw/agent-team/', None),  # category B work itself: not counted
    (r'hw/test/|playwright|hw/evidence|smoke\.sh|finalize\.sh|report\.mjs', 'B12'),
    (r'ai/eval/|ai/loadgen/|check_logs', 'B11'),
    (r'ai/serve/|rehearse|client\.py', 'B10'),
    (r'ai/train/|ai/common|test_common|ai/README', 'B09'),
    (r'web/components/|web/app/[a-z]+/page|web/app/page|globals\.css|layout\.js', 'B08'),
    (r'lib/dispatcher|api/telemetry|api/test/dispatcher|instrumentation', 'B06'),
    (r'web/app/api/|lib/items|lib/report|lib/testapi|lib/stamp|lib/image', 'B07'),
    (r'mock-ai|nginx', 'B05'),
    (r'lib/rules', 'B04'),
    (r'lib/db|lib/auth|lib/password', 'B03'),
    (r'hw/docs/|PROMPTS\.md', 'B02'),
    (r'docker-compose|\.env\.example|web/Dockerfile|package\.json|next\.config|README\.md|\.gitignore|submission\.json', 'B01'),
]
RX = [(re.compile(p), b) for p, b in RULES]
SKIP = object()


def block_of(text):
    for rx, b in RX:
        if rx.search(text):
            return b if b else SKIP
    return None


def ts(s):
    return dt.datetime.fromisoformat(s.replace('Z', '+00:00'))


def typed_text(m):
    """True if this is a message the user typed (not a tool_result or a context summary)."""
    c = m.get('content')
    if isinstance(c, str):
        t = c
    elif isinstance(c, list):
        if any(isinstance(x, dict) and x.get('type') == 'tool_result' for x in c):
            return None
        t = ' '.join(x.get('text', '') for x in c if isinstance(x, dict) and x.get('type') == 'text')
    else:
        return None
    t = t.strip()
    if not t or t.startswith('<') or 'This session is being continued' in t:
        return None
    return t


def main(path):
    events = []  # (time, kind, payload)
    seen = {}    # message.id → event
    for line in open(path, encoding='utf-8'):
        try:
            d = json.loads(line)
        except ValueError:
            continue
        m = d.get('message')
        if not isinstance(m, dict) or 'timestamp' not in d:
            continue
        t = ts(d['timestamp'])
        if d.get('type') == 'user':
            txt = typed_text(m)
            if txt is not None:
                events.append((t, 'user', CUTOFF_MARK in txt))
        elif d.get('type') == 'assistant':
            u = m.get('usage') or {}
            paths = []
            for x in m.get('content') or []:
                if isinstance(x, dict) and x.get('type') == 'tool_use':
                    inp = x.get('input') or {}
                    if x['name'] in ('Write', 'Edit') and inp.get('file_path'):
                        paths.append(inp['file_path'])
                    elif x['name'] == 'Bash':
                        paths.append(inp.get('command', ''))
            tok = u.get('input_tokens', 0) + u.get('output_tokens', 0) + u.get('cache_creation_input_tokens', 0)
            # The transcript writes 1 line per content block of the same API response (same message.id, same usage)
            # → merge them into 1 call: count tokens once, collect paths from every line
            mid = m.get('id')
            if mid and mid in seen:
                ev = seen[mid]
                ev['paths'].extend(paths)
                ev['tok'] = max(ev['tok'], tok)
                ev['t'] = max(ev['t'], t)      # use the time of the last line = when the response finished
                continue
            ev = {'model': m.get('model'), 'tok': tok, 'paths': paths, 't': t}
            if mid:
                seen[mid] = ev
            events.append((t, 'asst', ev))
    events = [(e[2]['t'], e[1], e[2]) if e[1] == 'asst' else e for e in events]
    events.sort(key=lambda e: e[0])

    cur, pending_user = 'B01', None
    blocks = defaultdict(lambda: {'tokens': 0, 'calls': 0, 'minutes': 0.0, 'rounds': [],
                                  'start': None, 'end': None, 'models': set(), 'last': None,
                                  'segs': []})
    ledger = []
    cutoff = None
    prev_t = None          # time of the previous call (any block) → duration of this call
    prev_set = ()
    for t, kind, p in events:
        if kind == 'user':
            if p:
                cutoff = t
                break
            pending_user = t
            prev_t = t     # time spent waiting for the user is not counted
            continue
        if p['model'] in (None, '<synthetic>'):
            continue
        touched = []
        for s in p['paths']:
            b = block_of(s)
            if b is SKIP:
                touched.append(None)
            elif b and b not in touched:
                touched.append(b)
        if touched:
            cur = touched[-1]
            touched = [b for b in touched if b]
        else:
            touched = [cur] if cur else []
        dur = 0.0 if prev_t is None else min((t - prev_t).total_seconds() / 60, IDLE_CAP)
        prev_t = t
        if not touched:
            prev_set = ()
            continue
        # 1 call touching several blocks → split tokens and time equally (remainder tokens go to the first block)
        n = len(touched)
        shares = [p['tok'] // n + (1 if k < p['tok'] % n else 0) for k in range(n)]
        for b, tok in zip(touched, shares):
            B = blocks[b]
            gap = None if B['last'] is None else (t - B['last']).total_seconds() / 60
            if gap is None or gap > IDLE_CAP or b not in prev_set:
                B['segs'].append([t - dt.timedelta(minutes=dur), t])
            else:
                B['segs'][-1][1] = t
            B['minutes'] += dur / n
            B['last'] = t
            B['start'] = B['start'] or t
            B['end'] = t
            B['tokens'] += tok
            B['calls'] += 1
            B['models'].add(p['model'])
            if pending_user is not None:
                B['rounds'].append(pending_user)
                ledger.append({'ts': pending_user.isoformat(), 'block': b, 'event': 'round_start',
                               'round': len(B['rounds'])})
            entry = {'ts': t.isoformat(), 'block': b, 'event': 'call', 'account': 'claude-code',
                     'cli': 'claude', 'model': p['model'], 'tokens': tok}
            if n > 1:
                entry['split'] = n
            ledger.append(entry)
        pending_user = None
        prev_set = set(touched)
    return blocks, ledger, cutoff


if __name__ == '__main__':
    src = sys.argv[1]
    blocks, ledger, cutoff = main(src)
    ids = [b['id'] for b in json.load(open(os.path.join(HERE, 'blocks.json')))['blocks']]
    out = {'source': 'claude-code-transcript', 'cutoff': cutoff and cutoff.isoformat(),
           'idle_cap_min': IDLE_CAP, 'blocks': {}}
    for i in ids:
        B = blocks.get(i)
        if not B or not B['calls']:
            out['blocks'][i] = None
            continue
        out['blocks'][i] = {
            'start': B['start'].isoformat(), 'end': B['end'].isoformat(),
            'minutes': round(B['minutes'], 2), 'rounds': max(1, len(B['rounds'])),
            'tokens': B['tokens'], 'calls': B['calls'], 'models': sorted(B['models']),
            'segments': [[a.isoformat(), b.isoformat()] for a, b in B['segs']],
        }
    json.dump(out, open(os.path.join(HERE, 'actuals.json'), 'w'), ensure_ascii=False, indent=2)
    team = os.path.join(HW, 'agent-team')
    rv = os.path.join(team, 'reviews', 'reviews.jsonl')   # other-vendor review lines from review.py
    if os.path.exists(rv):
        ledger += [json.loads(l) for l in open(rv) if l.strip()]
    ledger.sort(key=lambda e: e['ts'])
    with open(os.path.join(team, 'ledger.jsonl'), 'w') as f:
        for e in ledger:
            f.write(json.dumps(e, ensure_ascii=False) + '\n')
    tot = sum(e['tokens'] for e in ledger if e['event'] == 'call' and e.get('cli') == 'claude')
    print('cutoff', out['cutoff'], 'ledger', len(ledger), 'tokens', tot)
    for i, v in out['blocks'].items():
        print(i, v and (v['minutes'], v['rounds'], v['tokens'], v['calls'], v['start'][11:16], v['end'][11:16]))
