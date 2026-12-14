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
[[ ! -e $b/OFFSITE-VERIFIED.json ]]
exec 9>/run/lock/lightworld-deploy/heavy-deploy.lock; flock -w 30 9
(cd "$b"; [[ $(wc -l < SHA256SUMS) == 2 ]]; grep -Eq '^[a-f0-9]{64}  database\.dump$' SHA256SUMS; grep -Eq '^[a-f0-9]{64}  inventory\.txt$' SHA256SUMS; sha256sum -c SHA256SUMS >/dev/null)
python3 - "$b" <<'PY'
import json,pathlib,sys
p=pathlib.Path(sys.argv[1]);r=json.loads((p/'BACKUP-VERIFIED.json').read_text())
assert r['database']=='isusupro_lightworld_pilot' and r['scope']=='full_logical_database' and r['checksums']=='verified' and r['archiveDecode']=='verified' and r['archiveBytes']==(p/'database.dump').stat().st_size
PY
out=$(mktemp -d "$store/offsite-pending-XXXXXXXX")
trap 'echo "Private ciphertext staging retained for review: $out" >&2' ERR
tar -C "$b" -cf - database.dump inventory.txt SHA256SUMS BACKUP-VERIFIED.json | age -r "$recipient" -o "$out/database.tar.age"
hash=$(sha256sum "$out/database.tar.age" | cut -d' ' -f1)
object="$destination/$1-$hash.tar.age"
rclone --config "$cfg/rclone.conf" --contimeout 10s --timeout 60s --retries 2 copyto --immutable "$out/database.tar.age" "$object"
readback=$(rclone --config "$cfg/rclone.conf" --contimeout 10s --timeout 60s cat "$object" | sha256sum | cut -d' ' -f1)
[[ $readback == "$hash" ]]
python3 - "$b" "$out" "$hash" "$object" <<'PY'
import datetime,json,os,pathlib,sys
b,out=map(pathlib.Path,sys.argv[1:3]);h,obj=sys.argv[3:]
r={'scope':'encrypted_offsite_replica','ciphertextSha256':h,'ciphertextBytes':(out/'database.tar.age').stat().st_size,'remoteObject':obj,'remoteReadback':'verified','verifiedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'offsiteDecryptionRestore':'not_tested'}
with (b/'OFFSITE-VERIFIED.json').open('x') as f:json.dump(r,f,indent=2);f.write('\n');f.flush();os.fsync(f.fileno())
fd=os.open(b,os.O_RDONLY|os.O_DIRECTORY);os.fsync(fd);os.close(fd)
PY
trap - ERR
echo 'PASS encrypted replica and complete remote ciphertext checksum readback. Independent off-site decryption/restoration remains required.'
