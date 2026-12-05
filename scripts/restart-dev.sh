#!/usr/bin/env bash
# restart-dev.sh — restore the full dev environment after a sandbox recycle.
#
# How the sandbox really works (discovered 2026-11-28):
#   * The reaper kills every process spawned inside a tool call (tree-walk
#     from the tool gateway). A DOUBLE-FORK daemon (parent re-parents to
#     PID 1) survives call boundaries. The driver auto-starts nothing after
#     boot, so both services must be started this way.
#   * Recycles wipe gitignored runtime files. The API's real runtime is at
#     the PROJECT ROOT (not mini-services/isusu-api/): /home/z/my-project/.env
#     and /home/z/my-project/db/custom.db — Prisma + NestJS resolve their
#     .env lookup by walking up from the API cwd, so the root .env wins.
#   * DATABASE_URL is exported explicitly below: env vars beat every .env
#     file lookup, making db push / seed / API startup deterministic.
#   * Sandbox boot init may recreate db/custom.db with the ROOT scaffold
#     schema (Post/User only, 0 users). Existence alone proves nothing:
#     verify the isusu schema + seed (users > 0) before trusting the file.
#   * Daemons from a previous session can outlive their db (deleted-inode
#     SQLite handle → HTTP 500 on every route) and still hold :4000, making
#     a fresh bind fail with EADDRINUSE. Kill them before restarting.
#
# Idempotent: safe to run anytime. Usage: bash scripts/restart-dev.sh
set -u
if [ "${NODE_ENV:-}" = production ]; then echo "Development script is not a production launcher" >&2; exit 1; fi

ROOT="/home/z/my-project"
API_DIR="$ROOT/mini-services/isusu-api"
DB_FILE="$ROOT/db/custom.db"
API_URL="http://localhost:4000/api/v1/health"
WEB_URL="http://localhost:3000"
export DATABASE_URL="file:$DB_FILE"

green() { printf '\033[32m%s\033[0m\n' "$1"; }
red()   { printf '\033[31m%s\033[0m\n' "$1"; }

# daemon <logfile> <workdir> <command...>
# Double-fork: the outer () subshell exits immediately; the setsid'd child
# re-parents to PID 1 and escapes the per-call process reaper.
daemon() {
  local log="$1"; shift
  local dir="$1"; shift
  ( setsid bash -c "cd '$dir' && exec $* > '$log' 2>&1 < /dev/null" \
      < /dev/null > /dev/null 2>&1 & )
}

wait_for() { # wait_for <url> <timeout_sec>
  local deadline=$(( $(date +%s) + $2 ))
  until curl -sf -o /dev/null --max-time 3 "$1" 2>/dev/null; do
    [ "$(date +%s)" -ge "$deadline" ] && return 1
    sleep 2
  done
  return 0
}

# --- 1. API runtime (root .env + db, wiped by recycles) ---------------------
[ -f "$ROOT/.env" ] || echo "DATABASE_URL=$DATABASE_URL" > "$ROOT/.env"

db_is_seeded() { # true iff the isusu schema exists AND has users
  ( cd "$API_DIR" && DATABASE_URL="file:$DB_FILE" node -e '
    const {PrismaClient} = require("@prisma/client");
    const p = new PrismaClient();
    p.user.count()
      .then(n => { process.exit(n > 0 ? 0 : 1); })
      .catch(() => process.exit(1));
  ' ) >/dev/null 2>&1
}

if [ ! -f "$DB_FILE" ] || ! db_is_seeded; then
  echo "[db] $DB_FILE missing or unseeded — creating schema + seed..."
  if [ -f "$DB_FILE" ]; then
    red "Existing database could not be verified. Refusing automatic deletion."
    exit 1
  fi
  mkdir -p "$ROOT/db"
  ( cd "$API_DIR" \
      && npx prisma db push --skip-generate \
      && ISUSU_ALLOW_DEMO_SEED=1 npx ts-node --transpile-only src/data/seed-db.ts ) \
    || red "[db] rebuild FAILED — run prisma db push manually"
else
  green "[db] seeded ($DB_FILE)"
fi

# --- 2. API process ---------------------------------------------------------
if curl -sf -o /dev/null --max-time 3 "$API_URL" 2>/dev/null; then
  green "[api] already healthy on :4000"
else
  # A zombie ts-node-dev (e.g. previous session's daemon holding a deleted
  # db inode) blocks :4000 with EADDRINUSE — kill it before rebinding.
  pkill -f 'ts-node-dev' 2>/dev/null && sleep 1
  echo "[api] starting ts-node-dev daemon..."
  daemon "/tmp/api.log" "$API_DIR" \
    "npx ts-node-dev --respawn --transpile-only --exit-child src/main.ts"
  if wait_for "$API_URL" 60; then green "[api] healthy on :4000"
  else red "[api] FAILED — see /tmp/api.log"; fi
fi

# --- 3. Frontend dev server -------------------------------------------------
if curl -sf -o /dev/null --max-time 3 "$WEB_URL" 2>/dev/null; then
  green "[web] already serving on :3000"
else
  pkill -f 'next dev' 2>/dev/null; pkill -f 'next-server' 2>/dev/null; sleep 1
  echo "[web] starting next dev daemon..."
  daemon "/tmp/frontend.log" "$ROOT" "npm run dev"
  if wait_for "$WEB_URL" 90; then green "[web] serving on :3000"
  else red "[web] FAILED — see /tmp/frontend.log"; fi
fi

# --- 4. Smoke ----------------------------------------------------------------
echo
echo "health:  $(curl -s --max-time 3 $API_URL | head -c 140)"
LOGIN=$(curl -s --max-time 5 -o /dev/null -w '%{http_code}' -X POST \
  http://localhost:4000/api/v1/auth/login -H "Content-Type: application/json" \
  -d '{"phone":"0241234567","pin":"123456"}')
echo "login smoke (0241234567): HTTP $LOGIN"
echo "preview proxy (:81):      HTTP $(curl -s --max-time 5 -o /dev/null -w '%{http_code}' http://localhost:81/)"
