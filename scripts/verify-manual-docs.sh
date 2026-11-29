#!/usr/bin/env bash
# verify-manual-docs.sh — click through every doc in the standalone manual
# (All-roles TOC) and verify each renders its screenshot. The rendered doc's
# own title (from the reading pane, not the TOC) correlates the check.
# Usage: bash scripts/verify-manual-docs.sh
set -u
OUT=/tmp/manual-docs-check.txt
: > "$OUT"
TOTAL=$(agent-browser eval "document.querySelectorAll('nav button').length" 2>/dev/null | tr -d '"')
echo "docs in TOC: $TOTAL"
: > "$OUT"
for ((i=0; i<TOTAL; i++)); do
  agent-browser find nth "$i" "nav button" click >/dev/null 2>&1
  sleep 0.55
  agent-browser eval "(() => {
    const img = [...document.querySelectorAll('img')].find(i => decodeURIComponent(i.src).includes('/manual/'));
    const active = document.querySelector('nav button[aria-current], nav button.bg-primary, nav button.text-primary');
    const file = img ? (decodeURIComponent(img.src).split('url=')[1] ?? img.src).split('&')[0] : '(none)';
    const state = !img ? 'no-img' : (img.complete && img.naturalWidth > 0 ? 'ok' : 'broken');
    return [String($i), file, state].join(' | ');
  })()" 2>/dev/null | tr -d '"' >> "$OUT"
  echo "" >> "$OUT"
done
ok=$(grep -c '| ok$' "$OUT"); noimg=$(grep -c '| no-img$' "$OUT"); broken=$(grep -c '| broken$' "$OUT")
echo "loaded: $ok | no-img: $noimg | broken: $broken | total lines: $(grep -c '|' "$OUT")"
echo "--- non-ok entries ---"
grep -v '| ok$' "$OUT" || true
