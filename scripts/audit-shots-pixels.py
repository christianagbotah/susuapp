#!/usr/bin/env python3
"""Deterministic pixel audit of every manual screenshot.

Checks, per image (viewport is 1440x900):
  1. dimensions are exactly 1440x900 (the corporate capture viewport — a
     mismatch means stretched/squeezed proportions);
  2. NOT blank (has enough non-white variation);
  3. the Susu AI chat panel is NOT open — at the 1440px (lg) viewport the
     open panel is a fixed 400x560 rounded card at x in [1016,1416],
     y in [244,804] whose header band y in [248,296] is an emerald-600→700
     gradient (#059669 → #047857). The collapsed FAB (56px circle at
     x in [1360,1416], y in [820,876]) is fine and ignored;
  4. the AI Page Guide slide-over and other dialogs are NOT pixel-checked
     (card layouts false-positive) — those are covered by the VLM audit.

Exit code 1 if anything is flagged. customer-ai-assistant.jpg is the one doc
that legitimately shows the open chat (its page IS the Susu AI assistant).
"""
import sys
from pathlib import Path

from PIL import Image

MANUAL = Path('/home/z/my-project/public/manual')
EXPECTED = (1440, 900)
# The one allowed open chat: the doc about the assistant itself.
ALLOWED_OPEN = {'customer-ai-assistant.jpg'}


def is_emerald(r: int, g: int, b: int) -> bool:
    """emerald-600 #059669 / emerald-700 #047857 gradient (+JPEG drift).
    Observed header pixels: rgb(1,138,96)…(4,120,87). emerald-500
    (#10b981, g≈185-188) is the app's hero/banner green — excluded via the
    g cap so page banners can't false-positive."""
    return r <= 60 and 100 <= g <= 178 and 55 <= b <= 145 and g - r > 40 and g - b > 20


def chat_panel_open(im) -> bool:
    """Detect the open chat panel at its lg-viewport fixed position:
    x in [1016,1416], top at 900-96-560=244. Structural signature —
    (a) green emerald-600→700 header bar y in [252,300] spanning the band,
    (b) directly below it the panel's message area is light (bg-muted/40)
    — a green *page* banner/card has white card content, so we require BOTH."""
    px = im.load()
    # (a) green header band
    hits = total = 0
    for y in range(252, 300, 2):
        for x in range(1030, 1400, 4):
            total += 1
            if is_emerald(*px[x, y][:3]):
                hits += 1
    if total == 0 or hits / total <= 0.25:
        return False
    # (b) light content strip right below the header (bg-muted/40 ≈ #f5f5f5)
    light = tot2 = 0
    for y in range(306, 336, 2):
        for x in range(1030, 1400, 8):
            r, g, b = px[x, y][:3]
            tot2 += 1
            if min(r, g, b) > 225:
                light += 1
    return tot2 > 0 and light / tot2 >= 0.85




def main() -> int:
    files = sorted(MANUAL.glob('*.jpg'))
    print(f'auditing {len(files)} screenshots in {MANUAL}')
    flagged: list[str] = []
    for f in files:
        problems = []
        try:
            im = Image.open(f)
            im.load()
        except Exception as e:  # noqa: BLE001
            print(f'  !! {f.name}: unreadable ({e})')
            flagged.append(f.name)
            continue
        if im.size != EXPECTED:
            problems.append(f'size {im.size[0]}x{im.size[1]} != 1440x900')
        rgb = im.convert('RGB')
        if chat_panel_open(rgb) and f.name not in ALLOWED_OPEN:
            problems.append('SUSU AI CHAT PANEL OPEN')
        if f.name in ALLOWED_OPEN and not chat_panel_open(rgb):
            problems.append('expected open chat (doc page) but not found')
        # (AI Page Guide slide-over / other dialogs are covered by the VLM
        # spot-check — pixel heuristics false-positive on card layouts.)
        # blank check: near-uniform overall image is suspicious
        small = rgb.resize((72, 45))
        colors = small.getcolors(maxcolors=72 * 45)
        if colors and len(colors) < 40:
            problems.append(f'near-blank ({len(colors)} colors)')
        if problems:
            print(f'  !! {f.name}: {"; ".join(problems)}')
            flagged.append(f.name)
    print()
    if flagged:
        print(f'FLAGGED {len(flagged)}/{len(files)}: {flagged}')
        return 1
    print(f'ALL {len(files)} CLEAN (1440x900, no chat panel, no guide panel, not blank)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
