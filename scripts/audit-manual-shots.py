#!/usr/bin/env python3
"""Audit all manual screenshots: is an AI chat panel open in any of them?

Batches 4 images per vision call; per-image verdicts collected into a report.
Usage: python3 scripts/audit-manual-shots.py
"""
import json
import subprocess
import sys
from pathlib import Path

MANUAL = Path('/home/z/my-project/public/manual')
OUT = Path('/tmp/manual-audit.json')


def vlm_batch(files):
    prompt = (
        "These are " + str(len(files)) + " numbered screenshots (in order: "
        + ", ".join(f"{i+1}={f.name}" for i, f in enumerate(files))
        + ") of web app pages taken for a user manual. For EACH image answer strictly: "
        "is an AI chat panel / chatbot conversation window OPEN on the page (a floating "
        "round sparkle BUTTON does not count — only an open chat/conversation window with "
        "messages)? Reply exactly one line per image like: '1: yes' or '1: no'. "
        "Nothing else."
    )
    cmd = ['z-ai', 'vision', '-p', prompt]
    for f in files:
        cmd += ['-i', str(f)]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
    try:
        d = json.loads(OUT.read_text()) if False else None
    except Exception:
        d = None
    # z-ai vision prints JSON to stdout when -o omitted? It prints usage-ish preamble;
    # parse the last lines
    out = r.stdout
    try:
        start = out.index('{')
        d = json.loads(out[start:])
        return d['choices'][0]['message']['content']
    except Exception:
        return 'PARSE_FAIL: ' + (out[-300:] if out else r.stderr[-300:])


def main():
    files = sorted(MANUAL.glob('*.jpg'))
    print(f'auditing {len(files)} screenshots ...')
    results = {}
    for i in range(0, len(files), 4):
        batch = files[i:i + 4]
        content = vlm_batch(batch)
        print(f'--- batch {i//4 + 1}: {content.strip()[:200]}')
        for line in content.splitlines():
            line = line.strip().rstrip('.')
            if ':' not in line:
                continue
            num, verdict = line.split(':', 1)
            try:
                idx = int(num.strip()) - 1
            except ValueError:
                continue
            if 0 <= idx < len(batch):
                results[batch[idx].name] = 'chat-open' if 'yes' in verdict.lower() else 'clean'
    Path('/tmp/manual-audit.txt').write_text(
        '\n'.join(f'{k}: {v}' for k, v in sorted(results.items())))
    open_ = [k for k, v in results.items() if v == 'chat-open']
    print(f'\ntotal: {len(results)} | chat-open: {len(open_)}')
    for k in open_:
        print(' -', k)


if __name__ == '__main__':
    main()
