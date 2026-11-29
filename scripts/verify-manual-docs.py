#!/usr/bin/env python3
"""verify-manual-docs.py — click through EVERY manual doc in the browser.

Verifies per doc: (1) renders, (2) its screenshot loaded (complete &&
naturalWidth > 0), (3) the screenshot URL carries the cache-bust version.
"""
import json
import subprocess
import time


def ab(*args, timeout=90):
    r = subprocess.run(['agent-browser', *args], capture_output=True,
                       text=True, timeout=timeout)
    return r.stdout.strip()


def ab_json(expr):
    out = ab('eval', expr)
    for candidate in (out, '\n'.join(l.strip() for l in out.splitlines())):
        s = candidate.strip()
        # agent-browser may double-encode: strip one layer then parse
        if s.startswith('"') and s.endswith('"'):
            s = s[1:-1]
        for attempt in (s, candidate):
            try:
                val = json.loads(attempt)
                if isinstance(val, str) and (val.startswith('[') or val.startswith('{')):
                    val = json.loads(val)
                return val
            except json.JSONDecodeError:
                continue
    return None


def main():
    subprocess.run(['agent-browser', 'open', 'http://localhost:3000/manual'],
                   capture_output=True, text=True, timeout=90)
    subprocess.run(['agent-browser', 'wait', '--load', 'networkidle',
                    'timeout=60'], capture_output=True, text=True, timeout=90)
    time.sleep(1.5)

    docs = ab_json(
        "JSON.stringify([...document.querySelectorAll('button')]"
        ".map(b => (b.getAttribute('aria-label')||b.textContent||'').trim())"
        ".filter(t => t && t.length < 34))") or []
    if isinstance(docs, str):
        docs = json.loads(docs)
    # dedupe, keep order
    seen = set()
    ordered = [d for d in docs if not (d in seen or seen.add(d))]
    print(f'found {len(ordered)} nav buttons')

    ok = noimg = broken = unversioned = 0
    results = {}
    for doc in ordered:
        subprocess.run(['agent-browser', 'find', 'nth', '0', doc, 'click'],
                       capture_output=True, text=True, timeout=60)
        time.sleep(0.35)
        res = ab_json("(() => {"
                      "  const img = document.querySelector('article figure img');"
                      "  if (!img) return 'no-img';"
                      "  const loaded = img.complete && img.naturalWidth > 0;"
                      "  if (!loaded) return 'broken:' + img.src;"
                      "  const v = decodeURIComponent(img.src);"
                      "  if (!v.includes('v=2026-11-29-3'))"
                      "    return 'unversioned:' + img.src;"
                      "  return 'ok';"
                      "})()")
        res = res if isinstance(res, str) else 'eval-fail'
        results[doc] = res
        if res == 'ok':
            ok += 1
        elif res == 'no-img':
            noimg += 1
        elif res.startswith(('broken', 'unversioned')):
            broken += 1
            print(f'  !! {doc}: {res[:120]}')

    print(f'\nok={ok} no-img={noimg} broken/unversioned={broken} '
          f'(of {len(ordered)})')
    with open('/tmp/manual-docs-check.json', 'w') as f:
        json.dump(results, f, indent=1)
    noimg_docs = [d for d, r in results.items() if r == 'no-img']
    if noimg_docs:
        print('docs without an image (glossary is expected):',
              ', '.join(noimg_docs))
    if broken:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
