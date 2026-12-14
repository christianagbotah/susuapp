#!/usr/bin/env bash
set -euo pipefail
set +x
umask 077
[[ $EUID == 0 && $# == 0 && -t 0 && -t 1 ]] || { echo 'Private root SSH terminal required.' >&2; exit 1; }
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
exec 9>/run/lock/lightworld-deploy/heavy-deploy.lock; flock -n 9
exec 8>/run/lock/isusupro-control-bootstrap.lock; flock -n 8
for file in enroll-lightworld-pilot-member.sh enroll-lightworld-pilot-member.cjs; do git -C "$root" show "HEAD:control-plane/admin/$file" | cmp - "$root/control-plane/admin/$file"; done
echo 'Internal pilot only. Verify identity and role approval in person; recipient enters their own private PIN.'
read -r -p 'Display name: ' name
read -r -p 'Email: ' email
read -r -p 'Ghana mobile number: ' phone
read -r -p 'Approved role: ' role
read -rs -p 'Recipient private six-digit PIN: ' pin; printf '\n'
read -rs -p 'Confirm PIN: ' second; printf '\n'
[[ $pin == "$second" && $pin =~ ^[0-9]{6}$ ]] || exit 1
unset second
read -rs -p 'Existing administrator enters private PIN: ' admin_pin; printf '\n'
[[ $admin_pin =~ ^[0-9]{6}$ && $admin_pin != "$pin" ]] || exit 1
read -r -p 'Type ENROLL PILOT MEMBER to confirm: ' confirm
[[ $confirm == 'ENROLL PILOT MEMBER' ]] || exit 1
printf '%s\n' "$name" "$email" "$phone" "$role" "$pin" "$admin_pin" | /usr/bin/node "$root/control-plane/admin/enroll-lightworld-pilot-member.cjs"
unset pin admin_pin
