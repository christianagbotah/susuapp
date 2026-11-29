#!/usr/bin/env python3
"""Capture a screenshot of EVERY portal page for the user manual.

Logs in with each demo account (PIN auto-fills), then walks the portal's
sidebar page by page and saves a 1440x900 screenshot (re-encoded as a lean
1280x800 q82 JPEG — the PDF embeds these for every manual page).

Run while both dev servers are up:
    python3 scripts/capture-manual-shots.py [portal ...]   # e.g. customer admin
    python3 scripts/capture-manual-shots.py login          # just the login page
"""
import json
import subprocess
import sys
import time
from pathlib import Path

OUT = Path('/home/z/my-project/public/manual')
OUT.mkdir(parents=True, exist_ok=True)

# (portal, demo account name, [(nav button label, manual page id), ...])
# Labels are the exact sidebar button texts in app-layout.tsx; ids are the
# ManualDoc ids the manual content files reference.
PAGES = {
    'customer': ('Ama Mensah', [
        ('Dashboard', 'dashboard'), ('Susu', 'susu'), ('Loans', 'loans'),
        ('Wallet', 'wallet'), ('Transfer', 'transfers'), ('Budget', 'budgeting'),
        ('Airtime', 'airtime'), ('Bills', 'bills'), ('USSD *713#', 'ussd'),
        ('Refer', 'referrals'), ('History', 'transactions'), ('Settings', 'settings'),
    ]),
    'agent': ('Emmanuel Osei', [
        ('Dashboard', 'dashboard'), ('Collections', 'collections'),
        ('Customers', 'customers'), ('Commissions', 'commissions'),
        ('Settings', 'settings'),
    ]),
    'admin': ('Daniel Tetteh', [
        ('Dashboard', 'dashboard'), ('Users', 'users'), ('Loans', 'loans'),
        ('Agents', 'agents'), ('Susu', 'susu-groups'), ('Payroll', 'payroll'),
        ('SSNIT', 'ssnit'), ('Tax & GRA', 'tax'), ('Analytics', 'analytics'),
        ('KYC Verification', 'kyc-verification'), ('Compliance', 'compliance'),
        ('Settings', 'settings'),
    ]),
    'treasurer': ('Patricia Ampah', [
        ('Dashboard', 'dashboard'), ('Groups', 'groups'), ('Payouts', 'payouts'),
        ('Members', 'members'), ('Reports', 'reports'), ('Settings', 'settings'),
    ]),
    'branch-manager': ('Nana Ampofo', [
        ('Dashboard', 'dashboard'), ('Staff', 'staff'),
        ('Approvals', 'loan-approvals'), ('Targets', 'targets'),
        ('Settings', 'settings'),
    ]),
    'loan-officer': ('Efua Sarpong', [
        ('Dashboard', 'dashboard'), ('Pipeline', 'pipeline'),
        ('Appraisals', 'appraisals'), ('Portfolio', 'portfolio'),
        ('Settings', 'settings'),
    ]),
    'teller': ('Yaw Antwi', [
        ('Dashboard', 'dashboard'), ('Counter', 'counter'),
        ('Reconcile', 'reconciliation'), ('Vault', 'vault'),
        ('Settings', 'settings'),
    ]),
    'field-supervisor': ('Abena Frimpong', [
        ('Dashboard', 'dashboard'), ('Agents', 'agents'), ('Routes', 'routes'),
        ('Spot Checks', 'spot-checks'), ('Settings', 'settings'),
    ]),
    'accountant': ('Kwesi Nyarko', [
        ('Dashboard', 'dashboard'), ('Ledger', 'ledger'),
        ('Statements', 'statements'), ('Reconcile', 'reconciliation'),
        ('Settings', 'settings'),
    ]),
    'compliance-officer': ('Gifty Owusu', [
        ('Dashboard', 'dashboard'), ('AML Alerts', 'aml-alerts'),
        ('STR Register', 'str-reports'), ('BoG Returns', 'bog-returns'),
        ('Settings', 'settings'),
    ]),
}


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


def find_ref(refs: dict, role: str, name: str) -> str | None:
    for ref, info in refs.items():
        if info.get('role') == role and name.lower() in (info.get('name') or '').lower():
            return ref
    return None


def save_shot(target: Path, shot: dict, failures: list, ctx: str) -> None:
    """Screenshot viewport → re-encode as lean 1280x800 JPEG."""
    png = target.with_suffix('.png')
    ab('screenshot', str(png), timeout=90)
    if png.exists():
        from PIL import Image as PILImage
        PILImage.open(png).convert('RGB').resize((1280, 800), PILImage.LANCZOS).save(
            target, 'JPEG', quality=82, optimize=True)
        png.unlink()
    ok = target.exists() and target.stat().st_size > 15_000
    print(f'    {"saved" if ok else "FAILED"} {target.name} '
          f'({target.stat().st_size if target.exists() else 0} bytes)', flush=True)
    if not ok:
        failures.append(f'{ctx}: screenshot missing/too small ({shot.get("raw", "")[:80]})')


def capture_login(failures: list) -> None:
    """The signed-out login page — used by the Getting Started chapter."""
    print('--- login page', flush=True)
    ab('storage', 'local', 'clear')
    ab('open', 'http://localhost:3000')
    ab('wait', '--load', 'networkidle', timeout=60)
    ab('wait', '1500')
    save_shot(OUT / 'login.jpg', {'raw': ''}, failures, 'login')


def capture_portal(portal: str, account: str, pages: list, failures: list) -> None:
    print(f'--- {portal} ({account})', flush=True)

    # Fresh login page
    ab('storage', 'local', 'clear')
    ab('open', 'http://localhost:3000')
    ab('wait', '--load', 'networkidle', timeout=60)

    # Open the demo-account combobox and pick the account
    r = refs()
    combo = find_ref(r, 'combobox', '')
    if not combo:
        failures.append(f'{portal}: combobox not found')
        return
    ab('click', combo)
    r = refs()
    option = find_ref(r, 'option', account)
    if not option:
        failures.append(f'{portal}: option "{account}" not found')
        return
    ab('click', option)
    ab('wait', '600')

    # Sign In (PIN is auto-filled by the demo account selection)
    r = refs()
    sign_in = find_ref(r, 'button', 'Sign In')
    if not sign_in:
        failures.append(f'{portal}: Sign In button not found')
        return
    ab('click', sign_in)
    ab('wait', '--load', 'networkidle', timeout=90)
    # Let the login toast fade out so manual screenshots are clean
    ab('wait', '6500')

    for label, page_id in pages:
        target = OUT / f'{portal}-{page_id}.jpg'
        r = refs()
        btn = find_ref(r, 'button', label)
        if not btn:
            failures.append(f'{portal}: nav button "{label}" not found')
            continue
        ab('click', btn)
        ab('wait', '--load', 'networkidle', timeout=90)
        ab('wait', '1200')
        save_shot(target, {'raw': ''}, failures, f'{portal}/{page_id}')


def main() -> None:
    only = sys.argv[1:]
    failures = []

    if not only or 'login' in only:
        capture_login(failures)

    for portal, (account, pages) in PAGES.items():
        if only and portal not in only:
            continue
        capture_portal(portal, account, pages, failures)

    print()
    if failures:
        print(f'FAILURES ({len(failures)}):')
        for f in failures:
            print(' -', f)
        sys.exit(1)
    print('All screenshots captured.')


if __name__ == '__main__':
    main()
