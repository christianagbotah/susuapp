#!/usr/bin/env bash
# Private SSH operator enrollment. Never enter PIN or password in chat/arguments.
set -euo pipefail
set +x
umask 077
[[ $EUID == 0 && $# == 0 && -t 0 && -t 1 ]] || { echo 'Private root SSH terminal required.' >&2; exit 1; }
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
exec 9>/run/lock/lightworld-deploy/heavy-deploy.lock; flock -n 9
exec 8>/run/lock/isusupro-control-bootstrap.lock; flock -n 8
for unit in isusupro-lightworld_pilot-api.service isusupro-lightworld_pilot-web.service; do systemctl is-active --quiet "$unit"; done
git -C "$root" show HEAD:control-plane/admin/enroll-lightworld-pilot-admin.cjs | cmp - "$root/control-plane/admin/enroll-lightworld-pilot-admin.cjs"
git -C "$root" show HEAD:control-plane/admin/enroll-lightworld-pilot-admin.sh | cmp - "$root/control-plane/admin/enroll-lightworld-pilot-admin.sh"
echo 'First administrator of Lightworld internal pilot only; no payment or commercial activation.'
read -r -p 'Administrator display name: ' name
read -r -p 'Administrator email: ' email
read -r -p 'Your Ghana mobile number (local 10 digits): ' phone
read -rs -p 'Choose private six-digit PIN: ' pin; printf '\n'
read -rs -p 'Confirm PIN: ' second; printf '\n'
[[ $pin == "$second" && $pin =~ ^[0-9]{6}$ ]] || { echo 'PIN confirmation mismatch or invalid length.' >&2; exit 1; }
unset second
read -r -p 'Type ENROLL PILOT ADMIN to proceed: ' confirm
[[ $confirm == 'ENROLL PILOT ADMIN' ]] || exit 1
printf '%s\n' "$name" "$email" "$phone" "$pin" | env -i PATH=/usr/bin:/bin /usr/bin/node "$root/control-plane/admin/enroll-lightworld-pilot-admin.cjs"
unset pin
