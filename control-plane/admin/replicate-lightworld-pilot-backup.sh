#!/usr/bin/env bash
# Encrypt first; upload only ciphertext to an explicitly approved remote.
set -euo pipefail
set +x
umask 077
[[ $EUID == 0 && $# == 1 ]] || { echo 'Usage: replicate-lightworld-pilot-backup.sh --check|backup-directory-name' >&2; exit 1; }
store=/var/backups/isusupro-lightworld-pilot
cfg=/etc/isusupro-instances/lightworld_pilot/offsite
for cmd in age rclone sha256sum tar python3; do command -v "$cmd" >/dev/null || { echo "Missing required tool: $cmd"; exit 1; }; done
[[ -d $cfg && ! -L $cfg && $(realpath "$cfg") == "$cfg" && $(stat -c '%u:%g:%a' "$cfg") == 0:0:700 ]]
for f in recipient destination rclone.conf; do [[ -f $cfg/$f && ! -L $cfg/$f && $(stat -c '%u:%g:%a:%h' "$cfg/$f") == 0:0:600:1 ]]; done
recipient=$(cat "$cfg/recipient"); destination=$(cat "$cfg/destination")
[[ $recipient =~ ^age1[0-9a-z]{58}$ && $destination =~ ^[a-zA-Z0-9_-]+:[a-zA-Z0-9_-]+(/[a-zA-Z0-9_-]+)*$ ]]
remote="${destination%%:*}"
# Never accept a filesystem alias, crypt remote or union of unverified backends.
python3 - "$cfg/rclone.conf" "$remote" <<'PY'
import configparser,sys
c=configparser.ConfigParser(interpolation=None)
with open(sys.argv[1]) as f:c.read_file(f)
if not c.has_section(sys.argv[2]) or c[sys.argv[2]].get('type') not in ('s3','b2','drive','azureblob','sftp'):
    raise SystemExit('Approved remote backend required')
PY
rclone --config "$cfg/rclone.conf" --contimeout 10s --timeout 30s lsf "$destination" --max-depth 1 >/dev/null
if [[ $1 == --check ]]; then echo 'PASS encrypted off-site configuration and remote read access; no upload performed.'; exit 0; fi
[[ $1 =~ ^backup-[0-9]{8}T[0-9]{6}Z-[A-Za-z0-9]{6}$ ]]
b="$store/$1"
[[ -d $b && ! -L $b && $(realpath "$b") == "$b" && $(stat -c '%u:%g:%a' "$b") == 0:0:700 ]]
for f in database.dump inventory.txt SHA256SUMS BACKUP-VERIFIED.json; do [[ -f $b/$f && ! -L $b/$f && $(stat -c '%u:%g:%a:%h' "$b/$f") == 0:0:600:1 ]]; done
exec 9>/run/lock/lightworld-deploy/heavy-deploy.lock; flock -w 30 9
(cd "$b"; [[ $(wc -l < SHA256SUMS) == 2 ]]; grep -Eq '^[a-f0-9]{64}  database\.dump$' SHA256SUMS; grep -Eq '^[a-f0-9]{64}  inventory\.txt$' SHA256SUMS; sha256sum -c SHA256SUMS >/dev/null)
python3 - "$b" <<'PY'
import json,pathlib,sys
p=pathlib.Path(sys.argv[1]);r=json.loads((p/'BACKUP-VERIFIED.json').read_text())
assert r['database']=='isusupro_lightworld_pilot' and r['scope']=='full_logical_database' and r['checksums']=='verified' and r['archiveDecode']=='verified' and r['archiveBytes']==(p/'database.dump').stat().st_size
PY
# Reuse the exact encrypted attempt after interruption. Never replace an
# ambiguous attempt; an incomplete intent requires independent review.
helper="$(dirname "$(realpath "$0")")/offsite-replica-evidence.py"
[[ -f $helper && ! -L $helper && $(stat -c '%u:%g:%h' "$helper") == 0:0:1 && ( $(stat -c '%a' "$helper") == 600 || $(stat -c '%a' "$helper") == 700 ) ]]
out="$b/offsite-pending"
trap 'echo "Private ciphertext staging retained for review: $out" >&2' ERR
if [[ ! -e $out && ! -L $out ]]; then
 [[ ! -e $b/OFFSITE-VERIFIED.json && ! -L $b/OFFSITE-VERIFIED.json ]]
 mkdir -m 700 "$out"
 tar -C "$b" -cf - database.dump inventory.txt SHA256SUMS BACKUP-VERIFIED.json | age -r "$recipient" -o "$out/database.tar.age"
 chmod 600 "$out/database.tar.age"
 python3 "$helper" prepare "$b" "$cfg"
fi
hash=$(python3 "$helper" verify "$b" "$cfg")
[[ $hash =~ ^[a-f0-9]{64}$ ]]
object="$destination/$1-$hash.tar.age"
if [[ ! -e $b/OFFSITE-VERIFIED.json && ! -L $b/OFFSITE-VERIFIED.json ]]; then
 rclone --config "$cfg/rclone.conf" --contimeout 10s --timeout 60s --retries 2 copyto --immutable "$out/database.tar.age" "$object"
fi
readback=$(rclone --config "$cfg/rclone.conf" --contimeout 10s --timeout 60s cat "$object" | sha256sum | cut -d' ' -f1)
python3 "$helper" complete "$b" "$cfg" "$readback"
trap - ERR
echo 'PASS encrypted replica and complete remote ciphertext checksum readback. Independent off-site decryption/restoration remains required.'
