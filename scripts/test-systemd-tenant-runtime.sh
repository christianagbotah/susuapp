#!/usr/bin/env bash
# Actual systemd acceptance on the disposable GitHub-hosted VM only.
# No shared VPS, customer records, or real credentials are eligible.
set -euo pipefail
umask 077
[[ ${CI:-} == true && ${GITHUB_ACTIONS:-} == true && ${RUNNER_ENVIRONMENT:-} == github-hosted && ${RUNNER_OS:-} == Linux && ${RUNNER_TEMP:-} == /* && ${GITHUB_SHA:-} =~ ^[a-f0-9]{40}$ ]]
[[ ${DATABASE_URL:-} == 'postgresql://isusu_ci:isusu_ci_ephemeral@127.0.0.1:5432/isusu_ci?schema=public' ]]
[[ ${JWT_SECRET:-} == ci-only-ephemeral-key-not-for-deployment-0000 ]]
[[ $(ps -p 1 -o comm=) == systemd ]]
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)
d=$(mktemp -d "$RUNNER_TEMP/isusu-systemd-tenant.XXXXXX")
node_path=$(command -v node)
[[ $node_path == /opt/hostedtoolcache/node/*/x64/bin/node ]]
(cd "$RUNNER_TEMP" && sha256sum -c isusu-postgres-SHA256SUMS)
(cd "$RUNNER_TEMP/packaged-web-acceptance" && sha256sum -c isusu-web-SHA256SUMS)
printf 'database_engine=postgresql\ncommit=%s\n' "$GITHUB_SHA" | cmp - "$RUNNER_TEMP/isusu-postgres-runtime-manifest.txt"
units=(isusupro-qa_one-api.service isusupro-qa_one-web.service isusupro-qa_two-api.service isusupro-qa_two-web.service)
# Refuse pre-existing accounts, unit names, directories or listeners.
for path in /opt/isusupro-instances /etc/isusupro-instances /var/lib/isusupro-instances; do
 [[ ! -e $path && ! -L $path ]]
done
for code in qa_one qa_two; do
 for suffix in a w; do
  account="isu-$code-$suffix"
  if getent passwd "$account" || getent group "$account"; then echo 'Unexpected existing fixture account'; exit 1; fi
 done
done
for unit in "${units[@]}"; do
 [[ $(systemctl show "$unit" --property=LoadState --value) == not-found ]]
 [[ ! -e /etc/systemd/system/$unit && ! -L /etc/systemd/system/$unit ]]
done
for port in 29461 29462 29463 29464; do
 [[ -z $(ss -H -ltn "sport = :$port") ]]
done
# Reuse the reviewed archive extractor; only the resulting validated fixture
# files are copied into the disposable systemd runtime directories.
mkdir "$d/api" "$d/web"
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
installed=()
cleanup(){
 local status=$?
 if (( status != 0 )); then
  echo 'Systemd synthetic fixture diagnostics (no production credentials)'
  for unit in "${installed[@]}"; do
   sudo systemctl show "$unit" --property=ActiveState,SubState,Result,ExecMainCode,ExecMainStatus,MainPID,User,NRestarts || true
   # Only disposable fixture service logs, with connection strings and tokens redacted.
   sudo journalctl -u "$unit" --no-pager -n 60 -o cat | sed -E 's#postgres(ql)?://[^[:space:]"<>]+#[redacted database URL]#g;s#(Bearer |eyJ)[A-Za-z0-9._-]+#[redacted token]#g;s#ci-only-ephemeral-key-not-for-deployment-0000#[redacted fixture key]#g;s#ci-boundary-fixture-(one|two)#[redacted fixture password]#g' || true
  done
  for port in 29461 29462 29463 29464; do
   ss -H -ltn "sport = :$port" || true
   endpoint=/api/nest/health
   if [[ $port == 29462 || $port == 29464 ]]; then endpoint=/api/v1/health; fi
   printf 'Fixture port %s health status: ' "$port"
   curl -sS --max-time 2 -o /dev/null -w '%{http_code}\n' "http://127.0.0.1:$port$endpoint" || true
  done
 fi
 for unit in "${installed[@]}"; do sudo systemctl stop "$unit" >/dev/null 2>&1 || true; done
 return "$status"
 # Files and users exist only on this disposable hosted runner; preserve
 # evidence until runner disposal. Never remove or alter any other unit.
}
trap cleanup EXIT
node "$root/scripts/render-systemd-ci-fixture.mjs" "$d" "$GITHUB_SHA" "$node_path"
sudo install -d -m 0755 /opt/isusupro-instances
sudo install -d -m 0700 /etc/isusupro-instances
for code in qa_one qa_two; do
 for suffix in a w; do
  sudo useradd --system --user-group --no-create-home --shell /usr/sbin/nologin "isu-$code-$suffix"
 done
 instance="/opt/isusupro-instances/$code"
 release="$instance/releases/$GITHUB_SHA"
 sudo install -d -m 0755 "$instance" "$instance/releases" "$release"
 for part in api web; do
  suffix=a; [[ $part == api ]] || suffix=w
  target="$release/$part"
  sudo install -d -m 0750 -o root -g "isu-$code-$suffix" "$target"
  sudo cp -a --no-preserve=ownership "$d/$part/." "$target/"
  # The package contains internal npm symlinks only. Never chmod through a link.
  sudo find "$target" -type d -exec chmod 0755 '{}' +
  sudo find "$target" -type f -perm /111 -exec chmod 0755 '{}' +
  sudo find "$target" -type f ! -perm /111 -exec chmod 0644 '{}' +
  sudo chmod 0750 "$target"
  sudo chown root:"isu-$code-$suffix" "$target"
 done
 credential="/etc/isusupro-instances/$code/credentials"
 sudo install -d -m 0700 "/etc/isusupro-instances/$code" "$credential"
 if [[ $code == qa_one ]]; then password=ci-boundary-fixture-one; else password=ci-boundary-fixture-two; fi
 printf '%s\n' "postgresql://isusupro_${code}_app:$password@127.0.0.1:5432/isusupro_$code?schema=public" | sudo tee "$credential/db-url" >/dev/null
 printf '%s\n' "$JWT_SECRET" | sudo tee "$credential/jwt-secret" >/dev/null
 sudo chmod 0400 "$credential/db-url" "$credential/jwt-secret"
 # The runtime accounts cannot directly read source credentials, write the
 # packaged runtime, or enter another institution's private runtime subtree.
 for suffix in a w; do
  account="isu-$code-$suffix"
  other=qa_one; [[ $code != qa_one ]] || other=qa_two
  if sudo -u "$account" test -r "$credential/db-url" || sudo -u "$account" test -w "$release" || sudo -u "$account" test -x "/etc/isusupro-instances/$other"; then echo 'Fixture OS isolation failed'; exit 1; fi
 done
 sudo -u "isu-$code-a" test -r "$release/api/dist/main.js"
 sudo -u "isu-$code-w" test -r "$release/web/server.js"
 if sudo -u "isu-$code-w" test -r "$release/api/dist/main.js" || sudo -u "isu-$code-a" test -r "$release/web/server.js"; then echo 'API/web runtime identity separation failed'; exit 1; fi
done
for code in qa_one qa_two; do
 other=qa_one; [[ $code != qa_one ]] || other=qa_two
 for suffix in a w; do
  account="isu-$code-$suffix"
  if sudo -u "$account" test -r "/opt/isusupro-instances/$other/releases/$GITHUB_SHA/api/dist/main.js" || sudo -u "$account" test -r "/opt/isusupro-instances/$other/releases/$GITHUB_SHA/web/server.js"; then echo 'Cross-institution runtime access'; exit 1; fi
 done
done
sudo systemd-analyze verify "${units[@]/#/$d/}"
for unit in "${units[@]}"; do
 sudo install -m 0644 -o root -g root "$d/$unit" "/etc/systemd/system/$unit"
 installed+=("$unit")
done
sudo systemctl daemon-reload
sudo systemctl start isusupro-qa_one-api.service isusupro-qa_two-api.service
api_ready=false
for i in $(seq 1 30); do
 if curl -fsS --max-time 2 http://127.0.0.1:29462/api/v1/health >/dev/null 2>&1 && curl -fsS --max-time 2 http://127.0.0.1:29464/api/v1/health >/dev/null 2>&1; then api_ready=true; break; fi
 sleep 1
done
$api_ready || { echo 'Systemd API fixture readiness failed'; exit 1; }
echo 'Both dedicated systemd APIs ready'
# Check that other runtime accounts cannot read the delivered systemd
# credentials, in addition to the root-only original source files.
for code in qa_one qa_two; do
 other=qa_one; [[ $code != qa_one ]] || other=qa_two
 delivered="/run/credentials/isusupro-$code-api.service"
 for account in "isu-$code-w" "isu-$other-a" "isu-$other-w"; do
  if sudo -u "$account" test -r "$delivered/db-url" || sudo -u "$account" test -r "$delivered/jwt-secret"; then echo 'Cross-service delivered credential access'; exit 1; fi
 done
done
sudo systemctl start isusupro-qa_one-web.service isusupro-qa_two-web.service
ready=false
for i in $(seq 1 40); do
 if curl -fsS --max-time 2 http://127.0.0.1:29461/api/nest/health >/dev/null 2>&1 && curl -fsS --max-time 2 http://127.0.0.1:29463/api/nest/health >/dev/null 2>&1; then ready=true; break; fi
 sleep 1
done
$ready || { echo 'Systemd fixture readiness failed'; exit 1; }
for unit in "${units[@]}"; do
 systemctl is-active --quiet "$unit"
 [[ $(systemctl show "$unit" --property=NoNewPrivileges --value) == yes ]]
 [[ $(systemctl show "$unit" --property=ProtectSystem --value) == strict ]]
 pid=$(systemctl show "$unit" --property=MainPID --value)
 [[ $pid =~ ^[1-9][0-9]*$ ]]
 [[ $(ps -p "$pid" -o user:32= | xargs) == "$(systemctl show "$unit" --property=User --value)" ]]
done
for port in 29461 29462 29463 29464; do
 [[ $(ss -H -ltn "sport = :$port" | awk '{print $4}') == "127.0.0.1:$port" ]]
done
node "$root/scripts/test-tenant-session-isolation.cjs" --systemd-web
echo 'PASS actual systemd-managed packaged runtimes, restricted OS accounts, private credentials, loopback listeners and tenant isolation'
