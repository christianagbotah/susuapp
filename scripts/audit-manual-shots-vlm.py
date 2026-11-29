#!/usr/bin/env python3
"""Authoritative VLM audit of every manual screenshot.

Batched 4 images per vision call. For each image the model reports whether an
AI chat panel / AI guide slide-over / any modal dialog is open. Verdicts are
collected into /tmp/manual-vlm-audit.txt.

customer-ai-assistant.jpg legitimately shows the open chat (its doc IS the
assistant page) — reported separately, not a failure.

Usage: python3 scripts/audit-manual-shots-vlm.py
"""
import json
import subprocess
import sys
import time
from pathlib import Path

MANUAL = Path('/home/z/my-project/public/manual')
OUT = Path('/tmp/manual-vlm-audit.txt')
BATCH = 4

PROMPT = (
    "These are {n} screenshots (in order: {names}) of pages of a Ghana fintech "
    "web app, taken for its user manual. For EACH image, is any AI assistant "
    "CHAT PANEL open (a floating white card with a green header reading "
    "'Susu AI' and 'Online', containing chat messages / suggestion chips), or "
    "any AI Guide slide-over panel, or any modal dialog covering the page? "
    "A small collapsed round floating button does NOT count, and a green "
    "banner or card that is part of the page layout does NOT count. "
    "Answer with EXACTLY one line per image: '<image number>: OPEN - what' "
    "or '<image number>: clean'. Nothing else."
)


def vlm_batch(files):
    names = ', '.join(f'{i + 1}={f.name}' for i, f in enumerate(files))
    cmd = ['z-ai', 'vision', '-p', PROMPT.format(n=len(files), names=names)]
    for f in files:
        cmd += ['-i', str(f)]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=300)
    out = r.stdout
    try:
        start = out.index('{')
        d = json.loads(out[start:])
        return d['choices'][0]['message']['content']
    except Exception:  # noqa: BLE001
        return 'PARSE_FAIL:' + (out[-300:] if out else r.stderr[-300:])


def main() -> int:
    files = sorted(MANUAL.glob('*.jpg'))
    print(f'VLM-auditing {len(files)} screenshots, {BATCH} per call', flush=True)
    results: dict[str, str] = {}
    for i in range(0, len(files), BATCH):
        batch = files[i:i + BATCH]
        content = vlm_batch(batch)
        print(f'--- batch {i // BATCH + 1}: {batch[0].name}.. '
              f'{content.strip()[:160]}', flush=True)
        for line in content.splitlines():
            line = line.strip()
            if ':' not in line:
                continue
            num, verdict = line.split(':', 1)
            try:
                idx = int(num.strip()) - 1
            except ValueError:
                continue
            if 0 <= idx < len(batch):
                results[batch[idx].name] = verdict.strip()
        if i + BATCH < len(files):
            time.sleep(3)

    OUT.write_text('\n'.join(f'{k}: {v}' for k, v in sorted(results.items())))
    flagged = {k: v for k, v in results.items()
               if v.lower().startswith('open')}
    print(f'\ntotal: {len(results)}/68 audited | flagged: {len(flagged)}')
    for k, v in flagged.items():
        print(' !!', k, '->', v[:120])
    if len(results) < len(files):
        print(f'WARNING: only {len(results)} parsed — rerun')
        return 2
    return 0 if not flagged else 1


if __name__ == '__main__':
    sys.exit(main())
