#!/usr/bin/env bash
# Checks that a commit may be deployed: a first-parent commit of the branch head whose required CI checks passed.
# Usage: GITHUB_REPOSITORY=owner/repo scripts/check-release.sh full_commit_sha branch_head_sha
# Needs gh with checks:read on the repository.
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/lib.sh

SHA="${1:-}"
HEAD="${2:-}"
if ! [[ "$SHA" =~ ^[0-9a-f]{40}$ ]]; then fail 'use a full 40-character SHA'; fi
if ! [[ "$HEAD" =~ ^[0-9a-f]{40}$ ]]; then fail 'give the full SHA of the branch head'; fi
if [ -z "${GITHUB_REPOSITORY:-}" ]; then fail 'GITHUB_REPOSITORY is not set'; fi

# Commits inside merged branches carry green checks from pull requests but never ran CI on main.
# grep -q would close the pipe early and pipefail would turn the match into a failure.
if ! git rev-list --first-parent "$HEAD" | grep -Fx "$SHA" >/dev/null; then
  fail "$SHA is not a first-parent commit of $HEAD"
fi

# Keep in step with the required status checks of main; 15368 is GitHub Actions.
# Every latest run under the name must have succeeded, so a later push suite cannot hide a failed one.
for check in 'Static checks and tests' 'Production-only dependencies' 'Docker image and Compose'; do
  conclusion="$(gh api -X GET "repos/$GITHUB_REPOSITORY/commits/$SHA/check-runs" \
    -f check_name="$check" -f filter=latest -f app_id=15368 \
    --jq '[.check_runs[].conclusion] | if length == 0 then "missing" elif all(. == "success") then "success" else map(. // "pending") | join(",") end')"
  assert_equal success "$conclusion" "check '$check' on $SHA"
done
pass "$SHA may be deployed"
