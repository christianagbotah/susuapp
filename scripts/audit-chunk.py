#!/usr/bin/env python3
"""audit-chunk.py — audit N unaudited manual screenshots via z-ai vision CLI.

Keeps state in /tmp/audit-state.json so successive runs continue where the
last one stopped (3 images per vision call, 3 calls per run by default).
"""
import json
import subprocess
import sys
import time
from pathlib import Path

MANUAL = Path('/home/z/my-project/public/manual')
STATE = Path('/tmp/audit-state.json')
# customer-ai-assistant.jpg legitimately shows the open chat — its doc
# describes the Susu AI assistant. Skip it in the "must be closed" audit.
SKIP = {'customer-ai-assistant.jpg'}

PROMPT = (
    "These are {n} web app screenshots in order: {names}. "
    "For EACH image answer strictly: is an AI assistant CHAT PANEL or AI GUIDE "
    "slide-over panel or any modal dialog OPEN and covering part of the page "
    "(a small collapsed round floating button does NOT count)? "
    "Reply exactly one line per image like '1: YES - what you see' or '1: NO'. "
    "Nothing else."
)


def load_state():
    if STATE.exists():
        return json.loads(STATE.read_text())
    files = sorted(p.name for p in MANUAL.glob('*.jpg') if p.name not in SKIP)
    return {'done': {}, 'pending': files}


def save_state(st):
    STATE.write_text(json.dumps(st))


def vlm(files):
    names = ', '.join(f'{i+1}={f}' for i, f in enumerate(files))
    cmd = ['z-ai', 'vision', '-p', PROMPT.format(n=len(files), names=names),
           '-o', '/tmp/audit-one.json']
    for f in files:
        cmd += ['-i', str(MANUAL / f)]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=280)
    try:
        d = json.loads(Path('/tmp/audit-one.json').read_text())
        return d['choices'][0]['message']['content']
    except Exception:
        return 'PARSE_FAIL:' + (r.stdout[-200:] + r.stderr[-200:])


def main():
    n_calls = int(sys.argv[1]) if len(sys.argv) > 1 else 3
    st = load_state()
    made = 0
    while st['pending'] and made < n_calls:
        batch = st['pending'][:3]
        content = vlm(batch)
        print('--- batch:', batch)
        print(content.strip()[:600])
        verdicts = {}
        for line in content.splitlines():
            line = line.strip()
            if ':' not in line:
                continue
            num, rest = line.split(':', 1)
            try:
                idx = int(num.strip()) - 1
            except ValueError:
                continue
            if 0 <= idx < len(batch):
                verdicts[batch[idx]] = rest.strip()
        for f in batch:
            st['done'][f] = verdicts.get(f, 'UNPARSED: ' + content.strip()[:120])
            if f in st['pending']:
                st['pending'].remove(f)
        made += 1
        save_state(st)
        if st['pending']:
            time.sleep(12)
    flagged = {f: v for f, v in st['done'].items()
               if v.strip().upper().startswith('YES')}
    print(f'\n== audited {len(st["done"])}, pending {len(st["pending"])}, '
          f'FLAGGED {len(flagged)}')
    for f, v in flagged.items():
        print('  !!', f, '->', v[:120])


if __name__ == '__main__':
    main()
