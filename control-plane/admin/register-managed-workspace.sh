#!/usr/bin/env bash
# Authorized private DBA operation; metadata only, never activates a tenant.
set -euo pipefail
set +x
umask 077
[[ $EUID == 0 && -t 0 && -t 1 && $# == 4 ]] || { echo 'Private root SSH required: register-managed-workspace.sh <allocation.json> <release-run> <release-sha> <verified-download.json>' >&2; exit 1; }
request=$1; run=$2; sha=$3; receipt=$4
[[ $run =~ ^[0-9]+$ && $sha =~ ^[a-f0-9]{40}$ ]]
root=$(cd "$(dirname "$0")/../.." && pwd)
repo=christianagbotah/susuapp
[[ $(gh run view "$run" -R "$repo" --json name,headSha,headBranch,event,conclusion --jq '.name+":"+.headSha+":"+.headBranch+":"+.event+":"+.conclusion') == "Release verification:$sha:main:push:success" ]]
proof=$(gh run list -R "$repo" --commit "$sha" --limit 100 --json headSha,headBranch,event,name,conclusion --jq '.[]|select(.headBranch=="main" and .event=="push" and .conclusion=="success")|[.headSha,.name]|@tsv')
for workflow in 'Release verification' 'Commercial security acceptance' 'Independent native client QA' 'Independent mobile QA binaries' 'Independent desktop client QA'; do grep -Fxq "$sha"$'\t'"$workflow" <<<"$proof"; done
git -C "$root" merge-base --is-ancestor "$sha" HEAD
git -C "$root" merge-base --is-ancestor eb8329367c20050dd402bb62ead7449d4798e879 "$sha"
# Ensure the running scripts and dependency modules match the accepted source checkout.
for f in control-plane/admin/register-managed-workspace.sh control-plane/admin/prepare-registration-transaction.mjs control-plane/src/registration-transaction.mjs control-plane/src/register-managed-workspace.mjs control-plane/src/workspace-manifest.mjs control-plane/src/dns-policy.mjs control-plane/src/cloudflare-reader.mjs control-plane/src/cloudflare-credentials.mjs control-plane/src/cloudflare-ipv4.mjs scripts/ops/durable_release.py; do git -C "$root" show "HEAD:$f" | cmp - "$root/$f"; done
exec 9>/run/lock/lightworld-deploy/heavy-deploy.lock; flock -n 9
exec 8>/run/lock/isusupro-control-bootstrap.lock; flock -n 8
tmp=$(mktemp -d /run/isusu-register.XXXXXX)
trap 'rm -f -- "$tmp/transaction.sql"; rmdir -- "$tmp"' EXIT
python3 - "$root" "$sha" "$receipt" <<'PY'
import sys,os,stat,json
from pathlib import Path
root,sha,receipt=sys.argv[1:]
sys.path.insert(0,root+'/scripts/ops')
from durable_release import durable_ok
p=Path(receipt)
assert p.is_absolute() and p.resolve()==p and p.parent.stat().st_uid==0 and not p.parent.stat().st_mode&0o077
fd=os.open(p,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
with os.fdopen(fd,'rb') as f:
 s=os.fstat(f.fileno()); assert stat.S_ISREG(s.st_mode) and s.st_uid==0 and s.st_nlink==1 and not s.st_mode&0o077 and 0<s.st_size<=65536
 data=f.read(65537); assert len(data)==s.st_size
 assert durable_ok(sha,'postgres',{sha:json.loads(data)},root)
print('Permanent recovery receipt verified; no runtime installation authorized.')
PY
node "$root/control-plane/admin/prepare-registration-transaction.mjs" "$request" "$sha" "$root" "$tmp/transaction.sql"
read -r -p 'Type REGISTER PLANNED to authorize this exact non-activating registry allocation: ' confirm
[[ $confirm == 'REGISTER PLANNED' ]] || { echo 'No database changes made.'; exit 1; }
read -r -p 'Authorized PostgreSQL administrator [postgres]: ' dba
dba=${dba:-postgres}
[[ $dba =~ ^[a-zA-Z_][a-zA-Z_0-9]{0,62}$ ]]
env -i PATH=/usr/bin:/bin TERM="${TERM:-dumb}" PGPASSFILE=/dev/null PGCONNECT_TIMEOUT=5 PGOPTIONS='-c statement_timeout=60000 -c lock_timeout=10000 -c search_path=public,pg_catalog' /usr/bin/psql -X -W -h 127.0.0.1 -p 5432 -U "$dba" -d isusu_control_plane -v ON_ERROR_STOP=1 -P pager=off -qAt -f "$tmp/transaction.sql"
echo 'Registration finished. No database creation, systemd installation, DNS write or payment performed.'
