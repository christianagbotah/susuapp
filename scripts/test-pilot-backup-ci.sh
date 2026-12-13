#!/usr/bin/env bash
# Exact production backup procedure, but ONLY on a disposable hosted runner.
set -euo pipefail
umask 077
[[ ${CI:-} == true && ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted && ${RUNNER_OS:-} == Linux && ${RUNNER_TEMP:-} == /* && ${ISUSU_POSTGRES_CI_CONTAINER:-} =~ ^[a-f0-9]{12,64}$ ]]
[[ ${DATABASE_URL:-} == 'postgresql://isusu_ci:isusu_ci_ephemeral@127.0.0.1:5432/isusu_ci?schema=public' ]]
[[ ${JWT_SECRET:-} == ci-only-ephemeral-key-not-for-deployment-0000 ]]
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
db=isusupro_lightworld_pilot
role=isusupro_lightworld_pilot_backup
restored=isusu_ci_pilot_backup_restore
store=/var/backups/isusupro-lightworld-pilot
slot=/etc/isusupro-instances/lightworld_pilot/backup-credentials
# No existing pilot resources are eligible, even in CI.
for path in /etc/isusupro-instances/lightworld_pilot "$store"; do
 [[ ! -e $path && ! -L $path ]]
done
psql_ci(){ local name=$1; shift; docker exec -i "$ISUSU_POSTGRES_CI_CONTAINER" psql -X -qAt -v ON_ERROR_STOP=1 -U isusu_ci -d "$name" "$@"; }
[[ $(psql_ci isusu_ci -c "SELECT current_user='isusu_ci' AND NOT EXISTS(SELECT 1 FROM pg_database WHERE datname IN ('$db','$restored')) AND NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='$role')") == t ]]
# Duplicate the already restored synthetic canonical schema and records.
psql_ci isusu_ci -c "CREATE DATABASE $db TEMPLATE isusu_ci_restore;"
psql_ci isusu_ci -c "REVOKE ALL ON DATABASE $db FROM PUBLIC;"
psql_ci "$db" -c 'REVOKE ALL ON SCHEMA public FROM PUBLIC;'
# Only substitute the interactive password prompt with a nonsecret fixture value.
# Every other statement is the reviewed private DBA provisioning SQL.
sql="$root/control-plane/admin/prepare-lightworld-pilot-backup-role.sql"
[[ $(grep -Fxc '\password isusupro_lightworld_pilot_backup' "$sql") == 1 ]]
python3 - "$sql" "$RUNNER_TEMP/isusu-ci-backup-role.sql" <<'PY'
from pathlib import Path
import sys
source=Path(sys.argv[1]).read_text()
old=chr(92)+"password isusupro_lightworld_pilot_backup"
assert source.splitlines().count(old)==1
source=source.replace(old,"ALTER ROLE isusupro_lightworld_pilot_backup PASSWORD 'ci-only-pilot-backup-fixture';")
Path(sys.argv[2]).write_text(source)
PY
psql_ci "$db" < "$RUNNER_TEMP/isusu-ci-backup-role.sql"
sudo install -d -m 0700 /etc/isusupro-instances/lightworld_pilot "$slot"
printf '127.0.0.1:5432:%s:%s:ci-only-pilot-backup-fixture\n' "$db" "$role" | sudo tee "$slot/backup.pgpass" >/dev/null
sudo chmod 0600 "$slot/backup.pgpass"
sudo install -d -m 0755 /run/lock/lightworld-deploy
# The same unmodified backup runner that will be used by the private operator.
sudo -n bash "$root/control-plane/admin/backup-lightworld-pilot.sh" --check
sudo -n bash "$root/control-plane/admin/backup-lightworld-pilot.sh"
mapfile -t backups < <(sudo find "$store" -mindepth 2 -maxdepth 2 -name BACKUP-VERIFIED.json -type f -printf '%h\n')
[[ ${#backups[@]} == 1 ]]
out=${backups[0]}
sudo test -s "$out/database.dump"
sudo bash -c 'cd "$1" && sha256sum -c SHA256SUMS' bash "$out"
psql_ci isusu_ci -c "CREATE DATABASE $restored TEMPLATE template0;"
psql_ci isusu_ci -c "REVOKE ALL ON DATABASE $restored FROM PUBLIC;"
# Use the same host client version that produced/decoded the archive.
# The PostgreSQL 16 container client cannot read a newer host archive format.
# Authentication here is exclusively the existing disposable CI superuser.
sudo cat "$out/database.dump" | env -i PATH=/usr/bin:/bin PGPASSWORD=isusu_ci_ephemeral PGCONNECT_TIMEOUT=5 /usr/bin/pg_restore -w -h 127.0.0.1 -p 5432 -U isusu_ci -d "$restored" --exit-on-error --single-transaction --no-owner --no-privileges
python3 "$root/scripts/verify-postgres-ci-restore.py" --pilot-backup
# A read grant missing or a mutation grant introduced must fail closed.
psql_ci "$db" -c "REVOKE SELECT ON public._prisma_migrations FROM $role;"
if sudo -n bash "$root/control-plane/admin/backup-lightworld-pilot.sh" --check; then echo 'Missing migration history access accepted' >&2; exit 1; fi
psql_ci "$db" -c "GRANT SELECT ON public._prisma_migrations TO $role;"
psql_ci "$db" -c "GRANT UPDATE ON public.\"User\" TO $role;"
if sudo -n bash "$root/control-plane/admin/backup-lightworld-pilot.sh" --check; then echo 'Excess mutation grant accepted' >&2; exit 1; fi
psql_ci "$db" -c "REVOKE UPDATE ON public.\"User\" FROM $role;"
sudo -n bash "$root/control-plane/admin/backup-lightworld-pilot.sh" --check
echo 'PASS actual restricted-role logical dump and restore; all schema/row fingerprints, privilege drift rejection and archive checksums verified.'
