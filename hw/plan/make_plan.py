#!/usr/bin/env python3
"""Draw dag.png / gantt-plan.png / gantt-actual.png and write agent-team/state.json, board.md.

Input: hw/plan/blocks.json, plus hw/plan/actuals.json (from actuals.py)
Output: the images above, plus Markdown tables printed to stdout for PLAN.md / REPORT.md

The plan is simulated with hypothetical accounts (stated in PLAN.md):
  claude1, claude2 = Claude Code (skill yolo / docs, and the worker of a review block)
  codex1           = Codex CLI (skill cyolo, and the reviewer of a review block, which must be another vendor)
  Each account runs at most 2 jobs at once.
"""
import json, os, sys, datetime as dt
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch

HERE = os.path.dirname(os.path.abspath(__file__))
TEAM = os.path.join(os.path.dirname(HERE), 'agent-team')
BLOCKS = json.load(open(os.path.join(HERE, 'blocks.json')))['blocks']
BY = {b['id']: b for b in BLOCKS}

MIN = {'S': 7.5, 'M': 18.75, 'L': 25.0}
TOK = {'S': 0.6, 'M': 1.5, 'L': 3.0}           # million tokens, worker side
REVIEW_TIME, REVIEW_TOK = 1.45, 0.30            # review = 1.45× time, reviewer adds 30% tokens
SLOTS = 2
COLOR = {'cyolo': '#2a78b5', 'yolo': '#d9822b', 'review': '#7a4fb5', 'docs': '#3b9a5a'}
SHORT = {
    'B01': 'Compose scaffold', 'B02': 'Phase-A docs', 'B03': 'DB schema+auth', 'B04': 'Rules R1-R4',
    'B05': 'mock-ai + NGINX', 'B06': 'Outbox Dispatcher', 'B07': 'API routes', 'B08': 'Web UI',
    'B09': 'Data prep + train', 'B10': 'GPU serving', 'B11': 'eval/loadgen/failover', 'B12': 'Integration + 61 TC',
}


def topo():
    seen, order = set(), []
    def visit(i, stack=()):
        if i in stack:
            raise SystemExit(f'cycle at {i}')
        if i in seen:
            return
        for d in BY[i]['depends_on']:
            visit(d, stack + (i,))
        seen.add(i); order.append(i)
    for b in BLOCKS:
        visit(b['id'])
    return order


def dur(b):
    return MIN[b['size']] * (REVIEW_TIME if b['skill'] == 'review' else 1)


def tokens(b):
    return TOK[b['size']] * (1 + REVIEW_TOK if b['skill'] == 'review' else 1)


def schedule(accounts):
    """accounts: {name: side}, side is 'claude' | 'codex' | 'gemini'. Returns {id: (start, end, worker, reviewer)}."""
    free = {a: [0.0] * SLOTS for a in accounts}
    side = lambda s: [a for a, v in accounts.items() if v == s]
    out = {}
    # priority = longest remaining path to the end (rank), same idea as the example
    rank = {}
    for i in reversed(topo()):
        kids = [k for k in BY if i in BY[k]['depends_on']]
        rank[i] = dur(BY[i]) + max([rank[k] for k in kids], default=0)
    pending = sorted(BY, key=lambda i: -rank[i])
    while pending:
        ready = [i for i in pending if all(d in out for d in BY[i]['depends_on'])]
        i = ready[0]
        b = BY[i]
        if any(out[d][1] is None for d in b['depends_on']):   # depends on a blocked block → blocked too
            out[i] = (None, None, '–', None); pending.remove(i); continue
        earliest = max([out[d][1] for d in b['depends_on']], default=0.0)
        work_side = 'codex' if b['skill'] == 'cyolo' else 'claude'
        workers = side(work_side) or side('claude')        # Codex unavailable → Claude does it
        def pick(cands):
            best = min(((max(min(free[a]), earliest), a) for a in cands), default=None)
            return best
        if not workers:
            raise SystemExit(f'{i}: no worker')
        t0, w = pick(workers)
        r = None
        if b['skill'] == 'review':
            others = [a for a, v in accounts.items() if v != accounts[w]]
            if not others:
                out[i] = (None, None, w, None); pending.remove(i); continue
            t1, r = pick(others)
            t0 = max(t0, t1)
        t1 = t0 + dur(b)
        for a in [x for x in (w, r) if x]:
            k = free[a].index(min(free[a])); free[a][k] = t1
        out[i] = (t0, t1, w, r)
        pending.remove(i)
    return out


def critical(sched):
    end = max(sched, key=lambda i: sched[i][1])
    path = [end]
    while BY[path[-1]]['depends_on']:
        path.append(max(BY[path[-1]]['depends_on'], key=lambda d: sched[d][1]))
    return list(reversed(path))


def draw_dag(path):
    order = topo()
    level = {}
    for i in order:
        level[i] = 1 + max([level[d] for d in BY[i]['depends_on']], default=-1)
    cols = {}
    for i in order:
        cols.setdefault(level[i], []).append(i)
    pos = {}
    for lv, ids in cols.items():
        for k, i in enumerate(ids):
            pos[i] = (lv * 3.0, -(k - (len(ids) - 1) / 2) * 1.5)
    crit = set(zip(path, path[1:]))
    fig, ax = plt.subplots(figsize=(14, 6.5))
    for i in BY:
        for d in BY[i]['depends_on']:
            (x0, y0), (x1, y1) = pos[d], pos[i]
            c = (d, i) in crit
            ax.annotate('', xy=(x1 - 1.05, y1), xytext=(x0 + 1.05, y0),
                        arrowprops=dict(arrowstyle='->', lw=2.4 if c else 1.1,
                                        color='#c0392b' if c else '#888',
                                        connectionstyle='arc3,rad=-0.4' if level[i] - level[d] > 1 else 'arc3'))
    for i, (x, y) in pos.items():
        b = BY[i]
        ax.add_patch(FancyBboxPatch((x - 1.05, y - 0.45), 2.1, 0.9, boxstyle='round,pad=0.03',
                                    fc=COLOR[b['skill']], ec='#c0392b' if i in path else 'white', lw=2.5))
        ax.text(x, y + 0.13, f"{i} · {b['size']}", ha='center', va='center', color='white', fontsize=10, weight='bold')
        ax.text(x, y - 0.18, SHORT[i], ha='center', va='center', color='white', fontsize=8.5)
    for k, (s, c) in enumerate(COLOR.items()):
        ax.add_patch(plt.Rectangle((k * 2.2, 3.3), 0.4, 0.3, color=c))
        ax.text(k * 2.2 + 0.5, 3.45, s, va='center', fontsize=9)
    ax.text(9.2, 3.45, 'red = critical path', color='#c0392b', va='center', fontsize=9)
    ax.set_xlim(-1.4, max(x for x, _ in pos.values()) + 1.4); ax.set_ylim(-3.6, 3.9)
    ax.axis('off'); ax.set_title('RoadCount · block DAG (hw/plan/blocks.json)', fontsize=13)
    fig.tight_layout(); fig.savefig(os.path.join(HERE, 'dag.png'), dpi=130); plt.close(fig)


def draw_gantt(rows, fname, title, xlabel, legend_loc='upper right'):
    """rows: [(id, [(start, length), ...], label)]"""
    fig, ax = plt.subplots(figsize=(13, 6))
    for k, (i, segs, label) in enumerate(rows):
        ax.broken_barh(segs, (k - 0.35, 0.7), facecolors=COLOR[BY[i]['skill']])
        right = max(s + l for s, l in segs)
        ax.text(right + 0.6, k, label, va='center', fontsize=8.5)
    ax.set_yticks(range(len(rows))); ax.set_yticklabels([f'{i} {SHORT[i]}' for i, _, _ in rows])
    ax.invert_yaxis(); ax.set_xlabel(xlabel); ax.set_title(title, fontsize=12)
    ax.grid(axis='x', alpha=0.3)
    handles = [plt.Rectangle((0, 0), 1, 1, color=c) for c in COLOR.values()]
    ax.legend(handles, COLOR.keys(), loc=legend_loc, fontsize=8)
    x1 = max(s + l for _, segs, _ in rows for s, l in segs)
    ax.set_xlim(0, x1 * 1.18)
    fig.tight_layout(); fig.savefig(os.path.join(HERE, fname), dpi=130); plt.close(fig)


def md_plan(sched, title):
    print(f'\n### {title}\n')
    print('| block | skill | size · M tok | waits for | account (role) | start–end (min) |')
    print('|---|---|---|---|---|---|')
    for i in sorted(BY, key=lambda i: (sched[i][0] if sched[i][0] is not None else 1e9, i)):
        b = BY[i]; s0, s1, w, r = sched[i]
        who = f'{w} (worker)' + (f', {r} (reviewer)' if r else '')
        when = '**blocked**' if s0 is None else f'{s0:.1f}–{s1:.1f}'
        if s0 is None:
            who = f'{w} (worker), no other-vendor reviewer'
        print(f"| {i} | {b['skill']} | {b['size']} · {tokens(b):.2f} | {', '.join(b['depends_on']) or '–'} | {who} | {when} |")
    done = [v for v in sched.values() if v[1] is not None]
    print(f'\ntotal time {max(v[1] for v in done):.1f} min · assigned {len(done)}/{len(sched)} blocks')


def main():
    base = {'claude1': 'claude', 'claude2': 'claude', 'codex1': 'codex'}
    plan = schedule(base)
    path = critical(plan)
    draw_dag(path)
    draw_gantt([(i, [(plan[i][0], plan[i][1] - plan[i][0])], f"{plan[i][2]}{'+' + plan[i][3] if plan[i][3] else ''}")
                for i in sorted(BY, key=lambda i: plan[i][0])],
               'gantt-plan.png', 'RoadCount · planned Gantt (2 Claude + 1 Codex accounts, 2 slots each)', 'minutes from start')
    print('critical path:', ' → '.join(path), f'· {sum(tokens(BY[i]) for i in path):.2f}M tok')
    md_plan(plan, 'main plan')
    md_plan(schedule({'claude1': 'claude', 'claude2': 'claude'}), 'What-if: codex1 out of quota, no other vendor')
    md_plan(schedule({'claude1': 'claude', 'claude2': 'claude', 'gemini1': 'gemini'}), 'What-if: codex1 out of quota → gemini1 reviews instead')

    act = json.load(open(os.path.join(HERE, 'actuals.json')))
    A = act['blocks']
    t0 = min(dt.datetime.fromisoformat(v['start']) for v in A.values() if v)
    m = lambda s: (dt.datetime.fromisoformat(s) - t0).total_seconds() / 60
    rows = []
    for i in sorted(BY, key=lambda i: A[i]['start'] if A[i] else 'z'):
        if not A[i]:
            continue
        segs = [(m(a), max(m(b) - m(a), 0.6)) for a, b in A[i]['segments']]
        rows.append((i, segs, f"{A[i]['minutes']:.0f} min active · {A[i]['rounds']} rounds"))
    draw_gantt(rows, 'gantt-actual.png',
               'RoadCount · actual Gantt (Claude Code session, bars = active periods)',
               f'minutes from {t0:%Y-%m-%d %H:%M} UTC', legend_loc='lower right')

    print('\n| block | skill | planned account | actual account | planned min | actual min | rounds | tokens (excl. cache read) | calls | status | output file |')
    print('|---|---|---|---|---|---|---|---|---|---|---|')
    tot = 0
    for i in sorted(BY):
        b, v, p = BY[i], A[i], plan[i]
        who = p[2] + (f', {p[3]} (reviewer)' if p[3] else '')
        ok = os.path.exists(os.path.join(os.path.dirname(HERE), b['output']))
        if v:
            tot += v['tokens']
            print(f"| {i} | {b['skill']} | {who} | claude-code | {p[1]-p[0]:.2f} | {v['minutes']:.2f} | {v['rounds']} | {v['tokens']:,} | {v['calls']} | ok | {'✅' if ok else '❌'} {b['output']} |")
        else:
            print(f"| {i} | {b['skill']} | {who} | – | {p[1]-p[0]:.2f} | no log | – | – | – | – | {'✅' if ok else '❌'} {b['output']} |")
    led = [json.loads(l) for l in open(os.path.join(TEAM, 'ledger.jsonl'))]
    lt = sum(e['tokens'] for e in led if e['event'] == 'call')
    rv = [e for e in led if e['event'] == 'review']
    RV = {}
    for e in rv:
        RV.setdefault(e['block'], []).append(e)

    def rstatus(i):
        """APPROVED when the last round passed · ESCALATED when max_rounds is used up without passing (a person decides)"""
        r = RV.get(i, [])
        if not r:
            return 'not-reviewed'
        if r[-1]['verdict'] == 'APPROVED':
            return 'APPROVED'
        return 'ESCALATED' if len(r) >= BY[i].get('max_rounds', 2) else 'IN-REVIEW'
    print(f'\nblock tokens total (claude) {tot:,} · ledger claude total {lt:,} · {"match" if tot == lt else "MISMATCH"}')
    if rv:
        print('\n| block | round | reviewer | CLI · vendor | minutes | tokens (excl. cache read) | verdict | review file |')
        print('|---|---|---|---|---|---|---|---|')
        for e in rv:
            print(f"| {e['block']} | {e['round']} | {e['account']} | {e['cli']} · {e['vendor']} | {e['minutes']:.2f} | {e['tokens']:,} | {e['verdict']} | [{e['file'].split('/')[-1]}](../{e['file']}) |")
        print(f"\nreview tokens total {sum(e['tokens'] for e in rv):,} · {len(rv)} reviews")
    print(f"plan time {max(v[1] for v in plan.values()):.1f} min · actual active time {sum(v['minutes'] for v in A.values() if v):.1f} min")

    state = {'run': 'roadcount-' + t0.strftime('%Y%m%d-%H%M%S'),
             'source': 'reconstructed-from-claude-code-transcript',
             'note': 'no agent-team run: rebuilt from the Claude Code session that wrote the project; see hw/plan/actuals.py',
             'cutoff': act['cutoff'],
             'blocks': {i: ({'status': 'done', 'skill': BY[i]['skill'], 'account': 'claude-code', 'cli': 'claude',
                             'started': A[i]['start'], 'ended': A[i]['end'], 'rounds': A[i]['rounds'],
                             'tokens': A[i]['tokens'], 'output': BY[i]['output'],
                             **({'reviews': [{k: e[k] for k in ('round', 'account', 'cli', 'vendor', 'model', 'tokens', 'verdict', 'file')}
                                             for e in RV.get(i, [])],
                                 'review_status': rstatus(i)}
                                if BY[i]['skill'] == 'review' else {})} if A[i] else
                            {'status': 'no-log', 'skill': BY[i]['skill'], 'output': BY[i]['output']})
                        for i in sorted(BY)}}
    json.dump(state, open(os.path.join(TEAM, 'state.json'), 'w'), ensure_ascii=False, indent=2)
    with open(os.path.join(TEAM, 'board.md'), 'w') as f:
        f.write(f"# Board · {state['run']}\n\n")
        f.write('> **Reconstructed from the Claude Code session log**: this project did not run agent-team for real. '
                'One Claude Code session wrote everything. `hw/plan/actuals.py` reads only timestamp, usage and '
                'the paths of files touched from the transcript, and the cutoff is the start of category B\n\n')
        f.write('| block | title | skill | status | worker | reviewer (other vendor) | started (UTC) | ended (UTC) | rounds | tokens |\n|---|---|---|---|---|---|---|---|---|---|\n')
        for i in sorted(BY):
            v = A[i]
            r = RV.get(i, [])
            rev = (f"codex1 · {len(r)} rounds · **{rstatus(i)}**" if r else
                   ('not reviewed yet' if BY[i]['skill'] == 'review' else '–'))
            if v:
                f.write(f"| {i} | {BY[i]['title']} | {BY[i]['skill']} | ✅ done | claude-code | {rev} | {v['start'][11:19]} | {v['end'][11:19]} | {v['rounds']} | {v['tokens']:,} |\n")
            else:
                f.write(f"| {i} | {BY[i]['title']} | {BY[i]['skill']} | – no log | – | {rev} | – | – | – | – |\n")
        f.write(f"\nTotal: worker {tot:,} tokens + reviewer {sum(e['tokens'] for e in rv):,} tokens · ledger `ledger.jsonl` {len(led)} lines\n")
        if rv:
            f.write('\n## Reviews by another vendor (Codex CLI · OpenAI)\n\n| block | round | verdict | tokens | file |\n|---|---|---|---|---|\n')
            for e in rv:
                f.write(f"| {e['block']} | {e['round']} | {e['verdict']} | {e['tokens']:,} | [{e['file'].split('/')[-1]}](reviews/{e['file'].split('/')[-1]}) |\n")


if __name__ == '__main__':
    main()
