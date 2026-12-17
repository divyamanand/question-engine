#!/usr/bin/env bash
# Installs production dependencies only, in a temporary copy, and runs the compiled application.
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/lib.sh

WORK="$(mktemp -d)"
DB=''
PID=''
cleanup() {
  local code=$?
  if [ -n "$PID" ]; then kill -KILL "$PID" 2>/dev/null || true; fi
  if [ -n "$DB" ]; then docker rm -f -v "$DB" >/dev/null 2>&1 || true; fi
  rm -rf "$WORK"
  exit "$code"
}
trap cleanup EXIT
self_test "$WORK"

npm run --silent build
cp -R package.json package-lock.json dist "$WORK/"
(cd "$WORK" && npm ci --omit=dev --ignore-scripts --no-audit --no-fund --loglevel=error)
if [ -e "$WORK/node_modules/typescript" ]; then fail 'development dependency installed'; fi
pass 'production-only install'

IMAGE="$(sed -n 's/^ *image: *\(postgres:.*\)$/\1/p' docker-compose.yml)"
DB="$(docker run -d -e POSTGRES_USER=smoke -e POSTGRES_PASSWORD=SENTINEL_PASS -e POSTGRES_DB=smoke -p 127.0.0.1::5432 "$IMAGE")"
DB_PORT="$(docker port "$DB" 5432 | sed -n '1s/.*://p')"
DEADLINE=$((SECONDS + 60))
until docker exec "$DB" pg_isready -q -h 127.0.0.1 -U smoke -d smoke; do
  if [ "$SECONDS" -ge "$DEADLINE" ]; then fail 'database did not start'; fi
  sleep 0.5
done
PORT="$(free_port)"
URL="postgresql://smoke:SENTINEL_PASS@127.0.0.1:$DB_PORT/smoke"
cd "$WORK"

expect_startup_failure() { # log_name expected_message [VAR=value...]
  local log="$1.log" message="$2" code=0
  shift 2
  env -i PATH="$PATH" "$@" node dist/main.js >"$log" 2>&1 || code=$?
  assert_equal 1 "$code" "exit code for $log"
  assert_present "$message" "$log"
  assert_absent 'SENTINEL|successfully started' "$log"
}
expect_startup_failure missing 'Invalid environment configuration: PORT, DATABASE_URL, DB_SSL_MODE' NODE_ENV=production
expect_startup_failure invalid 'Invalid environment configuration: NODE_ENV, PORT, DATABASE_URL, DB_SSL_MODE' \
  NODE_ENV=SENTINEL_MODE PORT=SENTINEL_PORT DATABASE_URL=SENTINEL_URL DB_SSL_MODE=SENTINEL_TLS
expect_startup_failure credentials 'Database connection failed (28P01)' \
  NODE_ENV=production PORT="$PORT" DB_SSL_MODE=disable \
  DATABASE_URL="postgresql://smoke:SENTINEL_WRONG@127.0.0.1:$DB_PORT/smoke"
pass 'startup failures exit 1 without leaking values'

env -i PATH="$PATH" NODE_ENV=production PORT="$PORT" DB_SSL_MODE=disable DATABASE_URL="$URL" \
  node dist/main.js >running.log 2>&1 &
PID=$!
wait_for_status "http://127.0.0.1:$PORT/health/ready" 200 20
assert_response "http://127.0.0.1:$PORT/health/live" 200 "$LIVE"
assert_response "http://127.0.0.1:$PORT/health/ready" 200 "$READY"
kill -TERM "$PID"
CODE=0
wait "$PID" || CODE=$?
PID=''
assert_equal 0 "$CODE" 'exit code after SIGTERM'
assert_absent 'SENTINEL' running.log
pass 'compiled application serves and shuts down with production dependencies'
