#!/usr/bin/env bash
# Only the disposable hosted CI service, never the shared VPS or commercial data.
set -euo pipefail
umask 077
[[ ${CI:-} == true && ${GITHUB_ACTIONS:-} == true && ${RUNNER_TEMP:-} == /* && ${GITHUB_SHA:-} =~ ^[a-f0-9]{40}$ ]]
[[ ${DATABASE_URL:-} == 'postgresql://isusu_ci:isusu_ci_ephemeral@127.0.0.1:5432/isusu_ci?schema=public' ]]
[[ ${JWT_SECRET:-} == ci-only-ephemeral-key-not-for-deployment-0000 ]]
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
d=$(mktemp -d "$RUNNER_TEMP/isusu-packaged-tenant.XXXXXX")
mkdir "$d/api" "$d/web"
# The original boundary test has already migrated and populated both disposable databases.
(cd "$RUNNER_TEMP" && sha256sum -c isusu-postgres-SHA256SUMS)
(cd "$RUNNER_TEMP/packaged-web-acceptance" && sha256sum -c isusu-web-SHA256SUMS)
printf 'database_engine=postgresql\ncommit=%s\n' "$GITHUB_SHA" | cmp - "$RUNNER_TEMP/isusu-postgres-runtime-manifest.txt"
# Exercise the exact production extraction implementation before starting the
# actual packaged runtimes. CI checksums above are not publication authority.
PYTHONPATH="$root/scripts/ops" python3 - "$RUNNER_TEMP" "$d" <<'PY'
from pathlib import Path
import sys
from prepare_workspace_runtime import extract_runtime, API, WEB, API_REQUIRED
source, destination = map(Path, sys.argv[1:])
for archive, part, required in [(source / API, "api", API_REQUIRED),
                                (source / "packaged-web-acceptance" / WEB, "web", ["server.js"])]:
    with archive.open("rb") as f:
        print(part, extract_runtime(f, destination / part, required), flush=True)
PY
grep -Eq 'provider[[:space:]]*=[[:space:]]*"postgresql"' "$d/api/node_modules/.prisma/client/schema.prisma"
node --check "$d/api/dist/main.js"; node --check "$d/api/tenant-api-launch.mjs"; node --check "$d/web/server.js"
pids=()
cleanup(){
 local p
 for p in "${pids[@]}"; do kill "$p" 2>/dev/null || true; done
 for p in "${pids[@]}"; do wait "$p" 2>/dev/null || true; done
}
trap cleanup EXIT
# All ports are fixed and dedicated; refuse to test against an existing listener.
for port in 29461 29462 29463 29464 29465; do
 if [[ -n $(ss -H -ltn "sport = :$port") ]]; then echo 'Fixture port occupied'; exit 1; fi
done
start_api(){
 local code=$1 port=$2 db=$3
 local credentials="$d/credentials-$code"
 mkdir -m 700 "$credentials"
 printf '%s\n' "$db" >"$credentials/db-url"
 printf '%s\n' "$JWT_SECRET" >"$credentials/jwt-secret"
 chmod 400 "$credentials/db-url" "$credentials/jwt-secret"
 (cd "$d/api" && exec env -i PATH="$PATH" node tenant-api-launch.mjs "$code" "$port" "$credentials") >"$d/api-$code.log" 2>&1 &
 pids+=("$!")
}
start_web(){
 local code=$1 port=$2 api=$3
 local settings=()
 if [[ -n $api ]]; then settings+=("ISUSU_API_BASE=http://127.0.0.1:$api/api/v1"); fi
 (cd "$d/web" && exec env -i PATH="$PATH" HOME="$HOME" NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=127.0.0.1 PORT="$port" ISUSU_INSTANCE_CODE="$code" ISUSU_PREVIEW_MODE=1 "${settings[@]}" node server.js) >"$d/web-$code.log" 2>&1 &
 pids+=("$!")
}
start_api qa_one 29462 'postgresql://isusupro_qa_one_app:ci-boundary-fixture-one@127.0.0.1:5432/isusupro_qa_one?schema=public'
start_api qa_two 29464 'postgresql://isusupro_qa_two_app:ci-boundary-fixture-two@127.0.0.1:5432/isusupro_qa_two?schema=public'
start_web qa_one 29461 29462
start_web qa_two 29463 29464
start_web qa_missing 29465 ''
ready=false
for i in $(seq 1 30); do
 for p in "${pids[@]}"; do kill -0 "$p" 2>/dev/null || { echo 'Packaged fixture process exited'; exit 1; }; done
 if curl -fsS --max-time 2 http://127.0.0.1:29461/api/nest/health >/dev/null 2>&1 &&
    curl -fsS --max-time 2 http://127.0.0.1:29463/api/nest/health >/dev/null 2>&1 &&
    [[ $(curl -sS --max-time 2 -o /dev/null -w '%{http_code}' http://127.0.0.1:29465/api/nest/health 2>/dev/null) == 503 ]]; then ready=true; break; fi
 sleep 1
done
$ready || { echo 'Packaged tenant readiness failed'; exit 1; }
node "$root/scripts/test-tenant-session-isolation.cjs" --packaged-web
echo 'Exact checksum-verified PostgreSQL and web packages passed two-institution session acceptance'
