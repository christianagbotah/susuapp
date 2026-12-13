#!/usr/bin/env bash
# Full logical backup of one dedicated institutional database. No app credentials.
set -euo pipefail
set +x
umask 077
[[ $EUID == 0 && ( $# == 0 || ( $# == 1 && $1 == --check ) ) ]] || exit 1
db=isusupro_lightworld_pilot
role=isusupro_lightworld_pilot_backup
slot=/etc/isusupro-instances/lightworld_pilot/backup-credentials
passfile=$slot/backup.pgpass
store=/var/backups/isusupro-lightworld-pilot
[[ -d $slot && ! -L $slot && $(stat -c '%u:%g:%a' "$slot") == 0:0:700 && $(realpath "$slot") == "$slot" ]] || { echo 'Dedicated backup credential directory not provisioned.' >&2; exit 1; }
[[ -f $passfile && ! -L $passfile && $(stat -c '%u:%g:%a:%h' "$passfile") == 0:0:600:1 && $(stat -c '%s' "$passfile") -gt 0 && $(stat -c '%s' "$passfile") -le 4096 ]] || { echo 'Dedicated backup credential file not provisioned.' >&2; exit 1; }
# libpq reads the dedicated passfile. Never print, parse or use application credentials.
run(){ env -i PATH=/usr/bin:/bin PGPASSFILE="$passfile" PGCONNECT_TIMEOUT=5 PGOPTIONS='-c default_transaction_read_only=on -c statement_timeout=600000 -c lock_timeout=5000' "$@"; }
query(){ run /usr/bin/psql -X -w -h 127.0.0.1 -p 5432 -U "$role" -d "$db" -v ON_ERROR_STOP=1 -Atq -c "$1"; }
proof=$(query "SELECT current_database()='$db' AND current_user='$role' AND current_setting('transaction_read_only')='on' AND EXISTS(SELECT 1 FROM pg_roles WHERE rolname=current_user AND rolcanlogin AND NOT(rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)) AND NOT EXISTS(SELECT 1 FROM pg_auth_members WHERE member=(SELECT oid FROM pg_roles WHERE rolname=current_user)) AND NOT has_database_privilege(current_user,current_database(),'CREATE,TEMP') AND NOT has_schema_privilege(current_user,'public','CREATE') AND NOT EXISTS(SELECT 1 FROM pg_database WHERE left(datname,9)='isusupro_' AND datname<>current_database() AND has_database_privilege(current_user,oid,'CONNECT')) AND NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p','m','v','f') AND (c.relowner=(SELECT oid FROM pg_roles WHERE rolname=current_user) OR c.relrowsecurity OR NOT has_table_privilege(current_user,c.oid,'SELECT') OR has_table_privilege(current_user,c.oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') OR has_any_column_privilege(current_user,c.oid,'INSERT,UPDATE,REFERENCES'))) AND NOT EXISTS(SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind='S' AND (NOT has_sequence_privilege(current_user,c.oid,'SELECT') OR has_sequence_privilege(current_user,c.oid,'USAGE,UPDATE'))) AND to_regclass('public._prisma_migrations') IS NOT NULL AND to_regclass('public.\"User\"') IS NOT NULL AND to_regclass('public.\"Txn\"') IS NOT NULL")
[[ $proof == t ]] || { echo 'Backup identity or read-only completeness proof failed.' >&2; exit 1; }
# Match the server major, not merely the archive reader. Newer clients can
# emit SQL settings that older servers cannot execute during restoration.
version=$(query "SELECT current_setting('server_version_num')")
[[ $version =~ ^[0-9]{6}$ ]] || { echo 'Unrecognized PostgreSQL server version.' >&2; exit 1; }
major=$((version/10000))
[[ $major -ge 16 && $major -le 18 ]] || { echo 'Unaccepted PostgreSQL server major.' >&2; exit 1; }
client_dir=''
for candidate in "/usr/lib/postgresql/$major/bin" "/usr/pgsql-$major/bin" "/usr/bin"; do
 [[ -x $candidate/pg_dump && -x $candidate/pg_restore ]] || continue
 dump_version=$("$candidate/pg_dump" --version)
 restore_version=$("$candidate/pg_restore" --version)
 if [[ $dump_version =~ ^pg_dump\ \(PostgreSQL\)\ $major\. && $restore_version =~ ^pg_restore\ \(PostgreSQL\)\ $major\. ]]; then
  client_dir=$candidate
  break
 fi
done
[[ -n $client_dir ]] || { echo "Matching PostgreSQL $major dump and restore clients required." >&2; exit 1; }
echo "Verified PostgreSQL $major backup client compatibility."
if [[ ${1:-} == --check ]]; then echo 'PASS dedicated backup role is restricted and can read all public tables and sequences. No backup written.'; exit 0; fi
exec 9>/run/lock/lightworld-deploy/heavy-deploy.lock
flock -w 30 9 || { echo 'Deployment lock busy; backup not attempted.' >&2; exit 1; }
# Recheck the protected destination; never overwrite a prior backup.
if [[ ! -e $store && ! -L $store ]]; then mkdir -m 700 "$store"; fi
[[ -d $store && ! -L $store && $(stat -c '%u:%g:%a' "$store") == 0:0:700 && $(realpath "$store") == "$store" ]]
count=$(find "$store" -mindepth 1 -maxdepth 1 -type d -name 'backup-*' -printf '.\n' | wc -l)
[[ $count -lt 14 ]] || { echo 'Backup retention review required; no existing backup removed.' >&2; exit 1; }
bytes=$(query "SELECT pg_database_size(current_database())")
free=$(df -B1 --output=avail "$store" | tail -1 | tr -d ' ')
[[ $bytes =~ ^[0-9]+$ && $free =~ ^[0-9]+$ && $bytes -lt 100000000000 && $free -gt $((2*bytes+1073741824)) ]] || { echo 'Insufficient bounded backup capacity.' >&2; exit 1; }
out=$(mktemp -d "$store/backup-$(date -u +%Y%m%dT%H%M%SZ)-XXXXXX")
# Partial output is retained privately for diagnosis and has no completion receipt.
trap 'echo "Backup incomplete; private partial evidence retained: $out" >&2' ERR
run /usr/bin/timeout 900 "$client_dir/pg_dump" -w -h 127.0.0.1 -p 5432 -U "$role" -d "$db" --format=custom --no-owner --no-privileges --lock-wait-timeout=5s --file="$out/database.dump" 2>"$out/dump.log"
[[ -s $out/database.dump ]]
/usr/bin/timeout 120 "$client_dir/pg_restore" --list "$out/database.dump" >"$out/inventory.txt" 2>"$out/verify.log"
for name in _prisma_migrations User Txn; do grep -Eq " TABLE DATA public $name " "$out/inventory.txt"; done
/usr/bin/timeout 900 "$client_dir/pg_restore" --no-owner --no-privileges --file=/dev/null "$out/database.dump" 2>>"$out/verify.log"
(cd "$out"; sha256sum database.dump inventory.txt > SHA256SUMS; sha256sum -c SHA256SUMS >/dev/null)
python3 - "$out" "$major" <<'PY'
import datetime,json,os,pathlib,sys
p=pathlib.Path(sys.argv[1])
r={'database':'isusupro_lightworld_pilot','scope':'full_logical_database','backupRole':'isusupro_lightworld_pilot_backup','createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'archiveBytes':(p/'database.dump').stat().st_size,'postgresMajor':int(sys.argv[2]),'archiveDecode':'verified','checksums':'verified','actualRestore':'not_tested','commercialActivation':'not_assessed'}
for file in ('database.dump','inventory.txt','SHA256SUMS'):
    with (p/file).open('rb') as f: os.fsync(f.fileno())
with (p/'BACKUP-VERIFIED.json').open('x') as f:
    json.dump(r,f,indent=2);f.write('\n');f.flush();os.fsync(f.fileno())
for path in (p,p.parent):
    fd=os.open(path,os.O_RDONLY|os.O_DIRECTORY);os.fsync(fd);os.close(fd)
PY
trap - ERR
echo "PASS full pilot logical backup, checksum and complete archive decoding. Actual restore remains pending: $out"
