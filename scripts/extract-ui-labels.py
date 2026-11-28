#!/usr/bin/env python3
"""Extract visible UI text labels (button text, tabs, headings) from page components.

Used to ground the user-manual content in the real UI text of each page.
"""
import re
import sys
from pathlib import Path

BASE = Path('/home/z/my-project/src/components/pages')

SKIP_WORDS = {
    # pure data/noise tokens that aren't labels
}


def extract_labels(text: str) -> list[str]:
    labels = set()
    # Text between JSX tags, single-line: <Foo>Label</Foo> or >Label<
    for m in re.finditer(r'>([A-Za-z][A-Za-z0-9 &\'\.\,\+/()₵%-]{2,42})<', text):
        raw = m.group(1).strip()
        if not raw:
            continue
        # keep human-looking labels: has a space or mixed case or known words
        words = raw.split()
        if len(words) > 8:
            continue
        # all-caps acronyms are fine (AML, STR) but ALLCAPS sentences are noise
        if raw.isupper() and len(raw) > 6:
            continue
        labels.add(raw)
    # String literals in common label props
    for m in re.finditer(r'(?:label|title|placeholder|aria-label)="([^"]{2,42})"', text):
        labels.add(m.group(1))
    return sorted(labels)


def main() -> None:
    targets = sys.argv[1:] if len(sys.argv) > 1 else None
    for portal_dir in sorted(BASE.iterdir()):
        if not portal_dir.is_dir() or portal_dir.name == 'auth':
            continue
        for f in sorted(portal_dir.glob('*.tsx')):
            rel = f.relative_to(BASE)
            if targets and not any(t in str(rel) for t in targets):
                continue
            text = f.read_text(encoding='utf-8', errors='replace')
            labels = extract_labels(text)
            print(f'### {rel}')
            print(' | '.join(labels))
            print()


if __name__ == '__main__':
    main()
