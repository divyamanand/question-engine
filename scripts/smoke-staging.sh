#!/usr/bin/env bash
# Verifies a deployed HTTPS service. Usage: scripts/smoke-staging.sh https://host
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/lib.sh

BASE="${1:-}"
BASE="${BASE%/}"
case "$BASE" in
  https://localhost* | https://127.* | https://\[*) fail 'staging must be a deployed host' ;;
  https://?*) ;;
  *) fail 'usage: scripts/smoke-staging.sh https://host' ;;
esac

date -u +'checked at %Y-%m-%dT%H:%M:%SZ'
# A free instance can take about a minute to wake.
wait_for_status "$BASE/health/live" 200 120
wait_for_status "$BASE/health/ready" 200 30
assert_response "$BASE/health/live" 200 "$LIVE"
assert_response "$BASE/health/ready" 200 "$READY"
for path in live ready; do
  curl -sS -o /dev/null --max-time 10 -w "$path %{http_code} %{time_total}s\n" "$BASE/health/$path"
done
pass "$BASE satisfies the health contracts"
