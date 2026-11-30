#!/usr/bin/env bash
# Run interactively on the authorized Linux VPS, never through a logged automation.
set -euo pipefail
umask 077
set +x
[[ $EUID == 0 && -t 0 && -t 1 ]] || { echo 'Run as root in your private interactive SSH terminal.' >&2; exit 1; }
dir=/etc/isusupro-control-plane/credentials
[[ -d $dir && ! -L $dir && $(stat -c '%u:%a' "$dir") == 0:700 ]] || { echo 'Protected credential directory is not ready.' >&2; exit 1; }
for slot in cloudflare-api-token cloudflare-zone-id; do
  path="$dir/$slot"
  if [[ -e $path || -L $path ]]; then
    [[ -f $path && ! -L $path && -s $path && $(stat -c '%u:%a:%h' "$path") == 0:600:1 ]] || { echo 'Existing credential slot needs administrator review.' >&2; exit 1; }
    echo "$slot already installed; leaving unchanged."
    continue
  fi
  if [[ $slot == cloudflare-api-token ]]; then prompt='Paste Cloudflare API token, then press Enter: '; pattern='^[A-Za-z0-9_-]{20,256}$'; else prompt='Paste Cloudflare Zone ID, then press Enter: '; pattern='^[a-fA-F0-9]{32}$'; fi
  IFS= read -r -s -p "$prompt" value </dev/tty || { printf '\nInput interrupted; reconnect and run this installer again.\n'; exit 1; }
  printf '\n'
  [[ $value =~ $pattern ]] || { unset value; echo 'Input format invalid; no value written to this slot.' >&2; exit 1; }
  (set -o noclobber; printf '%s' "$value" > "$path")
  unset value
  echo "$slot installed."
done
node /root/isusu-review/susuapp/control-plane/src/verify-cloudflare.mjs
