#!/usr/bin/env bash
# Builds and exercises the Compose stack in an isolated, disposable project.
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/lib.sh

if docker compose version >/dev/null 2>&1; then COMPOSE=(docker compose); else COMPOSE=(docker-compose); fi
export COMPOSE_PROJECT_NAME="qe-smoke-$$"
export QE_APP_PORT QE_DB_PORT
QE_APP_PORT="$(free_port)"
QE_DB_PORT="$(free_port)"
BASE="http://127.0.0.1:$QE_APP_PORT"
WORK="$(mktemp -d)"

compose() { "${COMPOSE[@]}" --progress quiet "$@"; }
sql() { compose exec -T db psql -U qe_local -d question_engine -v ON_ERROR_STOP=1 -tAc "$1"; }

cleanup() {
  local code=$?
  if [ "$code" -ne 0 ]; then compose logs --no-color --tail 50 app >&2 || true; fi
  compose down --volumes --rmi local --timeout 10 >/dev/null 2>&1 || true
  rm -rf "$WORK"
  exit "$code"
}
trap cleanup EXIT

self_test "$WORK"
compose config --quiet
compose build
compose up -d --wait --wait-timeout 120
APP="$(compose ps -q app)"
echo "image: $(docker inspect -f '{{.Image}}' "$APP") $(docker image inspect -f '{{.Os}}/{{.Architecture}} {{.Size}} bytes' "$(docker inspect -f '{{.Image}}' "$APP")")"

assert_response "$BASE/health/live" 200 "$LIVE"
assert_response "$BASE/health/ready" 200 "$READY"
pass 'stack starts with exact health contracts'

assert_equal 1000 "$(compose exec -T app id -u)" 'container user'
assert_equal production "$(compose exec -T app printenv NODE_ENV)" 'NODE_ENV'
compose exec -T app sh -c 'ls -a /app /app/node_modules' >"$WORK/files"
assert_present dist "$WORK/files"
assert_absent '^(\.env.*|\.git|src|test|fixtures|typescript|vitest|testcontainers)$' "$WORK/files"
pass 'non-root image contains only runtime files'

migrate() { compose exec -T app node node_modules/typeorm/cli.js migration:run -d dist/database/data-source.js; }
migrate >/dev/null
migrate >"$WORK/migration"
assert_present 'No migrations are pending' "$WORK/migration"
pass 'migration command runs inside the production image'

compose stop db
assert_response "$BASE/health/live" 200 "$LIVE"
assert_response "$BASE/health/ready" 503 "$NOT_READY"
compose start db
wait_for_status "$BASE/health/ready" 200 30
assert_equal "$APP" "$(compose ps -q app)" 'application container identity'
assert_equal 0 "$(docker inspect -f '{{.RestartCount}}' "$APP")" 'application restart count'
pass 'outage reported and recovered by the same container'

sql 'CREATE TABLE smoke_marker AS SELECT 42 AS value' >/dev/null
STARTED=$SECONDS
compose stop app
assert_equal 0 "$(docker inspect -f '{{.State.ExitCode}}' "$APP")" 'exit code after SIGTERM'
if [ $((SECONDS - STARTED)) -gt 8 ]; then fail 'graceful stop exceeded 8s'; fi
pass 'SIGTERM produces a clean exit'

compose logs --no-color app >"$WORK/log"
assert_present 'Listening on port 3000' "$WORK/log"
assert_absent 'qe_local|postgres(ql)?://|ECONNREFUSED' "$WORK/log"
pass 'application log contains no credentials or driver errors'

compose down
compose up -d --wait --wait-timeout 120
assert_equal 42 "$(sql 'SELECT value FROM smoke_marker')" 'persisted marker'
sql 'DROP TABLE smoke_marker' >/dev/null
assert_response "$BASE/health/ready" 200 "$READY"
pass 'data survives container recreation'
