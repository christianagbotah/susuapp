#!/usr/bin/env python3
"""Capture a screenshot of EVERY portal page for the user manual.

Corporate-grade capture rules (2026-11-29, after the "Susu AI open + squeezed
width" report):
  * viewport is set explicitly to 1440x900 and NEVER resized afterwards — the
    stored JPEG is exactly what the browser rendered, so the proportions are
    always the original ones (the old script resized to 1280x800, which
    distorted shots taken at a 1280x720 default viewport).
  * nav buttons are matched EXACTLY by accessible name. The old substring
    match clicked the "Open Susu AI assistant" FAB when looking for the nav
    item "Susu", leaving the chat panel open over every following page.
  * every overlay is explicitly closed before each shot (AI chat, dialogs,
    notification panel, "more" sheet) and the page change is verified via
    document.title ("<page> · iSusuPro Ghana").

Special shots: login (signed out), customer-ai-assistant (chat OPEN on
purpose — it is the page the doc describes), manual-page (the /manual tab).

Run while both dev servers are up:
    python3 scripts/capture-manual-shots.py [portal ...]   # e.g. customer admin
    python3 scripts/capture-manual-shots.py login          # just the login page
    python3 scripts/capture-manual-shots.py specials       # login + ai + manual
"""
import json
import subprocess
import sys
import time
from pathlib import Path

OUT = Path('/home/z/my-project/public/manual')
OUT.mkdir(parents=True, exist_ok=True)
VIEWPORT = (1440, 900)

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
    r = subprocess.run(['agent-browser', *args], capture_output=True, text=True,
                       timeout=timeout)
    out = r.stdout.strip()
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


def exact_ref(refs: dict, role: str, name: str) -> str | None:
    """First element whose accessible role AND name match EXACTLY."""
    for ref, info in refs.items():
        if info.get('role') == role and (info.get('name') or '').strip() == name:
            return ref
    return None


def close_overlays() -> None:
    """Close anything floating before a shot: AI chat, dialogs, sheets."""
    ab('eval', (
        "(() => {"
        "  const click = (sel) => { const el = document.querySelector(sel);"
        "    if (el) { el.click(); return true; } return false; };"
        "  let closed = [];"
        "  if (click('button[aria-label=\"Close chat\"]')) closed.push('ai-chat');"
        "  if (click('[data-state=\"open\"][role=\"dialog\"] [aria-label=\"Close\"]'))"
        "    closed.push('dialog');"
        "  return closed.join(',') || 'none';"
        "})()"))
    # Radix overlays (dialogs, sheets, dropdowns) all close on Escape
    ab('press', 'Escape')
    time.sleep(0.4)


def save_shot(target: Path, failures: list, ctx: str) -> None:
    """Screenshot the viewport AS-IS (1440x900, no resize, no distortion)."""
    png = target.with_suffix('.png')
    ab('screenshot', str(png), timeout=90)
    if png.exists():
        from PIL import Image as PILImage
        PILImage.open(png).convert('RGB').save(
            target, 'JPEG', quality=85, optimize=True)
        png.unlink()
    ok = (target.exists() and target.stat().st_size > 15_000)
    size = f'{target.stat().st_size // 1024}KB' if target.exists() else '0KB'
    print(f'    {"saved" if ok else "FAILED"} {target.name} ({size})', flush=True)
    if not ok:
        failures.append(f'{ctx}: screenshot missing/too small')


def ensure_viewport() -> None:
    ab('set', 'viewport', str(VIEWPORT[0]), str(VIEWPORT[1]))
    got = ab('eval', '[window.innerWidth, window.innerHeight].join("x")')
    print(f'    viewport: {got.get("raw", "?")} (target '
          f'{VIEWPORT[0]}x{VIEWPORT[1]})', flush=True)


def login(account: str, failures: list, portal: str) -> bool:
    """Fresh signed-in session for a demo account. Returns True on success."""
    ab('storage', 'local', 'clear')
    ab('open', 'http://localhost:3000')
    ab('wait', '--load', 'networkidle', timeout=60)

    r = refs()
    # The demo-account combobox has no accessible name (its visible label is
    # only a hint) — match by role alone; it is the only combobox on the page.
    combo = next((ref for ref, info in r.items()
                  if info.get('role') == 'combobox'), None)
    if not combo:
        failures.append(f'{portal}: demo-account combobox not found')
        return False
    ab('click', combo)
    r = refs()
    # Option names carry the account + role + phone, e.g.
    # "Emmanuel Osei — API Susu Agent · 026 556 6778" → match by prefix.
    option = next((ref for ref, info in r.items()
                   if info.get('role') == 'option'
                   and (info.get('name') or '').strip().startswith(account)), None)
    if not option:
        failures.append(f'{portal}: demo option "{account}" not found')
        return False
    ab('click', option)
    ab('wait', '600')

    r = refs()
    sign_in = exact_ref(r, 'button', 'Sign In')
    if not sign_in:
        failures.append(f'{portal}: Sign In button not found')
        return False
    ab('click', sign_in)
    ab('wait', '--load', 'networkidle', timeout=90)
    # Let the login toast fade out so manual screenshots are clean
    ab('wait', '6500')
    return True


def capture_login(failures: list) -> None:
    print('--- login page', flush=True)
    ab('storage', 'local', 'clear')
    ab('open', 'http://localhost:3000')
    ab('wait', '--load', 'networkidle', timeout=60)
    ab('wait', '1500')
    close_overlays()
    save_shot(OUT / 'login.jpg', failures, 'login')


def capture_ai_assistant(failures: list) -> None:
    """The Susu AI doc's shot: the chat panel open — on purpose."""
    print('--- customer AI assistant (chat open on purpose)', flush=True)
    if not login('Ama Mensah', failures, 'ai-assistant'):
        return
    ab('eval',
       "document.querySelector('button[aria-label=\"Open Susu AI assistant\"]')"
       "?.click()")
    ab('wait', '2500')  # greeting message renders
    save_shot(OUT / 'customer-ai-assistant.jpg', failures, 'ai-assistant')


def capture_manual_page(failures: list) -> None:
    print('--- /manual standalone tab', flush=True)
    ab('open', 'http://localhost:3000/manual')
    ab('wait', '--load', 'networkidle', timeout=60)
    ab('wait', '1800')  # focus the default doc + images decode
    save_shot(OUT / 'manual-page.jpg', failures, 'manual-page')


def capture_portal(portal: str, account: str, pages: list, failures: list) -> None:
    print(f'--- {portal} ({account})', flush=True)
    if not login(account, failures, portal):
        return
    for label, page_id in pages:
        target = OUT / f'{portal}-{page_id}.jpg'
        r = refs()
        btn = exact_ref(r, 'button', label)
        if not btn:
            failures.append(f'{portal}: nav button "{label}" not found')
            continue
        ab('click', btn)
        ab('wait', '--load', 'networkidle', timeout=90)
        ab('wait', '1200')
        close_overlays()
        # verify the page actually changed (title = "<label> · iSusuPro Ghana";
        # agent-browser prefixes output with a ✓ line, so match anywhere)
        title = ab('get', 'title').get('raw', '')
        if f'{label} ·' not in title:
            failures.append(
                f'{portal}/{page_id}: page did not change (title="{title}")')
        save_shot(target, failures, f'{portal}/{page_id}')


def main() -> None:
    only = sys.argv[1:]
    failures = []
    ensure_viewport()

    specials = not only or 'specials' in only
    if specials or 'login' in only:
        capture_login(failures)
    if specials:
        capture_ai_assistant(failures)
        capture_manual_page(failures)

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
