#!/usr/bin/env python3
"""Insert screenshot: '/manual/<group>-<page>.jpg' into every ManualDoc that
lacks one, across src/lib/manual/*.ts.

Pass 1 parses blocks (a block = from one 6-space `id:` to the next); pass 2
rewrites, inserting the field right after each screenshot-less page's
`summary:` line. Special cases (getting-started) map to descriptive shots.
"""
import re
from pathlib import Path

SRC = Path('/home/z/my-project/src/lib/manual')

GETTING_STARTED = {
    'welcome': '/manual/login.jpg',
    'signing-in': '/manual/login.jpg',
    'susu-basics': '/manual/customer-susu.jpg',
    'wallet-and-momo': '/manual/customer-wallet.jpg',
    'loan-lifecycle': '/manual/customer-loans.jpg',
    'security': '/manual/customer-settings.jpg',
    'susu-ai-assistant': '/manual/customer-ai-assistant.jpg',
    'getting-help': '/manual/manual-page.jpg',
}

GROUP_RE = re.compile(r"^  id: '([a-z-]+)',$")
PAGE_RE = re.compile(r"^      id: '([a-z-]+)',$")
SUMMARY_RE = re.compile(r'^      summary: ')


def patch(path: Path) -> tuple[int, int]:
    lines = path.read_text().splitlines(keepends=True)

    # Pass 1: locate each page block [start, end) and whether it has a shot.
    group = None
    blocks = []  # (start, end, group, page_id, has_screenshot, summary_idx)
    cur = None
    for i, line in enumerate(lines):
        s = line.rstrip('\n')
        m = GROUP_RE.match(s)
        if m:
            group = m.group(1)
            continue
        if PAGE_RE.match(s):
            if cur:
                cur[1] = i
                blocks.append(cur)
            cur = [i, len(lines), group, PAGE_RE.match(s).group(1), False, None]
            continue
        if cur is not None:
            if SUMMARY_RE.match(line):
                cur[5] = i
            if 'screenshot:' in line:
                cur[4] = True
    if cur:
        blocks.append(cur)

    # Pass 2: rewrite — insert after the summary line of screenshot-less pages.
    added = kept = 0
    insertions = {}  # line index → line to insert after it
    for start, end, grp, page_id, has_shot, summary_idx in blocks:
        if has_shot:
            kept += 1
            continue
        shot = (GETTING_STARTED.get(page_id)
                if grp == 'getting-started'
                else f'/manual/{grp}-{page_id}.jpg')
        anchor = summary_idx if summary_idx is not None else start
        insertions[anchor] = f"      screenshot: '{shot}',\n"
        added += 1

    if insertions:
        out = []
        for i, line in enumerate(lines):
            out.append(line)
            if i in insertions:
                out.append(insertions[i])
        path.write_text(''.join(out))
    return added, kept


total_added = total_kept = 0
for f in sorted(SRC.glob('portal-*.ts')) + [SRC / 'getting-started.ts']:
    a, k = patch(f)
    print(f'{f.name}: +{a} screenshots ({k} already had one)')
    total_added += a
    total_kept += k
print(f'TOTAL: +{total_added}, existing {total_kept}')
