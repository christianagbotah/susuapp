#!/usr/bin/env bash
# Compatibility entrypoint. Central credentials are provisioned only by Lightworld administrators.
set -euo pipefail
set +x
[[ $EUID == 0 ]] || { echo 'Authorized server administrator required.' >&2; exit 1; }
echo 'Central credentials are managed by Lightworld. This command verifies access only; no files are written.'
exec node "$(dirname -- "${BASH_SOURCE[0]}")/verify-cloudflare.mjs" "$@"
