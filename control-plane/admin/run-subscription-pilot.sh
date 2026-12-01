#!/usr/bin/env bash
set -euo pipefail
set +x
umask 077
[[ $EUID == 0 && -t 0 && -t 1 && $# == 1 ]] || { echo 'Private interactive root SSH session and one operation required.' >&2; exit 1; }
case "$1" in prepare|otp|checkout|status|notify|status-local|online-prepare|online-review|online-checkout|online-status|online-notify|online-status-local) ;; *) echo 'Unknown pilot operation.' >&2; exit 1;; esac
# Direct collection requires an available callback route before requesting a prompt.
if [[ $1 == checkout ]]; then
  base=https://isusupro.lightworldtech.com/api/subscription
  [[ $(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{}' "$base/callback") == 400 ]] || { echo 'Pilot callback route not ready; no checkout requested.' >&2; exit 1; }
fi
if [[ $1 == online-checkout ]]; then
  base=https://isusupro.lightworldtech.com/api/subscription/online
  [[ $(curl -sS --max-time 10 -o /dev/null -w '%{http_code}' -X POST -H 'Content-Type: application/json' -d '{}' "$base/callback") == 400 ]]
  [[ $(curl -fsS --max-time 10 -o /dev/null -w '%{http_code}' "$base/return") == 200 ]]
  [[ $(curl -fsS --max-time 10 -o /dev/null -w '%{http_code}' "$base/cancel") == 200 ]] || { echo 'Online callback/return routes not ready.' >&2; exit 1; }
fi
cd "$(dirname "${BASH_SOURCE[0]}")/.."
state_dir=/var/lib/isusupro-subscription-pilot
if [[ ! -e $state_dir && ! -L $state_dir ]]; then mkdir -m 700 "$state_dir" || true; fi
[[ -d $state_dir && ! -L $state_dir && $(stat -c '%u:%a' "$state_dir") == 0:700 && ! -L $state_dir/operator.lock ]] || { echo 'Protected pilot state directory unavailable.' >&2; exit 1; }
exec 9>>"$state_dir/operator.lock"
[[ $(stat -c '%u:%a:%h' "$state_dir/operator.lock") == 0:600:1 ]] || { echo 'Unsafe pilot lock.' >&2; exit 1; }
flock -n 9 || { echo 'Another operator session is active.' >&2; exit 1; }
if [[ $1 == online-* ]]; then
  ISUSU_PILOT_OPERATOR=1 node src/subscription-online-cli.mjs "$1"
else
  ISUSU_PILOT_OPERATOR=1 node src/subscription-pilot-cli.mjs "$1"
fi
