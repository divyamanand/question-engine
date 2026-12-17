# shellcheck shell=bash disable=SC2034
# Shared assertions for the smoke scripts. Source this file; do not run it.

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

pass() { echo "ok: $*"; }

# `! grep` does not stop a script under `set -e`, so absence needs an explicit branch.
assert_absent() { # pattern file
  if [ ! -f "$2" ]; then fail "missing file $2"; fi
  if grep -Eq -- "$1" "$2"; then fail "forbidden text matching '$1' found in $2"; fi
}

assert_present() { # text file
  if ! grep -Fq -- "$1" "$2"; then fail "expected text '$1' missing from $2"; fi
}

assert_equal() { # expected actual description
  if [ "$1" != "$2" ]; then fail "$3: expected '$1', got '$2'"; fi
}

assert_response() { # url expected_status expected_body
  local actual
  actual="$(curl -sS --max-time 3 -w '\n%{http_code}' "$1")" || fail "no response from $1 within 3s"
  assert_equal "$3
$2" "$actual" "GET $1"
}

wait_for_status() { # url expected_status timeout_seconds
  local deadline=$((SECONDS + $3)) status=''
  while [ "$SECONDS" -lt "$deadline" ]; do
    status="$(curl -s -o /dev/null --max-time 3 -w '%{http_code}' "$1" || true)"
    if [ "$status" = "$2" ]; then return 0; fi
    sleep 0.5
  done
  fail "$1 did not return $2 within $3s (last status: $status)"
}

free_port() {
  node -e 'const s=require("node:net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})'
}

# Proves the negative check can fail before any result depends on it.
self_test() { # scratch_directory
  echo 'known SENTINEL value' >"$1/self-test"
  if (assert_absent SENTINEL "$1/self-test") 2>/dev/null; then fail 'assert_absent accepted a known sentinel'; fi
  if (assert_absent SENTINEL "$1/no-such-file") 2>/dev/null; then fail 'assert_absent accepted a missing file'; fi
  (assert_absent OTHER "$1/self-test") || fail 'assert_absent rejected clean text'
  pass 'negative assertion detects a known sentinel'
}

LIVE='{"status":"ok"}'
READY='{"status":"ok","database":"up"}'
NOT_READY='{"status":"error","database":"down"}'
