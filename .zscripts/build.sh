#!/bin/bash
# Retired legacy scaffold packager. It copied a database into release artifacts.
set -euo pipefail
printf '%s\n' 'Use GitHub Release verification to build separate checksum-verified web/API runtime artifacts. The legacy database-copy packaging path is disabled.' >&2
exit 1
