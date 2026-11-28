#!/usr/bin/env python3
"""Capture the 10 portal dashboard screenshots for the user manual.

Logs in with each demo account (PIN auto-fills), waits for the dashboard,
and saves a 1440x900 screenshot to public/manual/<portal>-dashboard.png.

Run while both dev servers are up:
    python3 scripts/capture-manual-shots.py
"""
import json
import subprocess
import sys
import time
from pathlib import Path

OUT = Path('/home/z/my-project/public/manual')
OUT.mkdir(parents=True, exist_ok=True)

PORTALS = [
    ('customer', 'Ama Mensah'),
    ('treasurer', 'Patricia Ampah'),
    ('agent', 'Emmanuel Osei'),
    ('branch-manager', 'Nana Ampofo'),
    ('loan-officer', 'Efua Sarpong'),
    ('teller', 'Yaw Antwi'),
    ('field-supervisor', 'Abena Frimpong'),
    ('accountant', 'Kwesi Nyarko'),
    ('compliance-officer', 'Gifty Owusu'),
    ('admin', 'Daniel Tetteh'),
]


def ab(*args: str, timeout: int = 60) -> dict:
    """Run an agent-browser command, returning parsed JSON when possible."""
    cmd = ['agent-browser', *args]
    r = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
    out = r.stdout.strip()
    # some commands print a preamble line (✓ …) before the JSON
    lines = [l for l in out.splitlines() if l.startswith('{')]
    if lines:
        try:
            return json.loads('\n'.join(lines))
        except json.JSONDecodeError:
            pass
    return {'success': r.returncode == 0, 'raw': out, 'stderr': r.stderr.strip()}


def refs() -> dict:
    snap = ab('snapshot', '-i', '--json')
    return (snap.get('data') or {}).get('refs') or {}


def find_ref(refs: dict, role: str, name_contains: str = '') -> str | None:
    for ref, info in refs.items():
        if info.get('role') != role:
            continue
        if name_contains and name_contains.lower() not in (info.get('name') or '').lower():
            continue
        return ref
    return None


def main() -> None:
    only = sys.argv[1:]
    failures = []
    for portal, account in PORTALS:
        if only and portal not in only:
            continue
        target = OUT / f'{portal}-dashboard.jpg'
        print(f'--- {portal} ({account})', flush=True)

        # Fresh login page
        ab('storage', 'local', 'clear')
        ab('open', 'http://localhost:3000')
        ab('wait', '--load', 'networkidle', timeout=60)

        # Open the demo-account combobox
        r = refs()
        combo = find_ref(r, 'combobox')
        if not combo:
            failures.append(f'{portal}: combobox not found')
            continue
        ab('click', combo)

        # Pick the account
        r = refs()
        option = find_ref(r, 'option', account)
        if not option:
            failures.append(f'{portal}: option "{account}" not found')
            continue
        ab('click', option)
        ab('wait', '600')

        # Sign In (PIN is auto-filled by the demo account selection)
        r = refs()
        sign_in = find_ref(r, 'button', 'Sign In')
        if not sign_in:
            failures.append(f'{portal}: Sign In button not found')
            continue
        ab('click', sign_in)
        ab('wait', '--load', 'networkidle', timeout=90)
        # 7s lets the login toast fade out so manual screenshots are clean
        ab('wait', '7000')

        # Screenshot the dashboard viewport (PNG for crisp UI, then converted
        # to a lean q88 JPEG — the PDF embeds JPEGs to keep the manual small)
        png = target.with_suffix('.png')
        shot = ab('screenshot', str(png), timeout=90)
        if png.exists():
            from PIL import Image as PILImage
            PILImage.open(png).convert('RGB').save(target, 'JPEG', quality=88, optimize=True)
            png.unlink()
        ok = target.exists() and target.stat().st_size > 15_000
        print(f'    {"saved" if ok else "FAILED"} {target.name} ({target.stat().st_size if target.exists() else 0} bytes)', flush=True)
        if not ok:
            failures.append(f'{portal}: screenshot missing/too small ({shot.get("raw", "")[:80]})')

    print()
    if failures:
        print('FAILURES:')
        for f in failures:
            print(' -', f)
        sys.exit(1)
    print('All 10 dashboard screenshots captured.')


if __name__ == '__main__':
    main()
