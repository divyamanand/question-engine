# Phase 00.1 — Final handoff

| Field | Value |
| --- | --- |
| Project | Question Intelligence Engine |
| Phase | 00.1 — Backend Foundation |
| Status | **RELEASED as v0.0.1**: release closure (PR #5) merged as 014ab14 on 2026-12-19, deployed to staging by CI and tagged `v0.0.1` with the owner's approval |
| Branch | `main` (implemented on `feat/00-1-backend-foundation`; closure on `feat/00-1-release-closure`) |
| Baseline SHA | 23e1700d5e6f0acf99ba947cad230c5c9dfef282 |
| Merge commit | 0cfa4fd04ed7bae7461c0202a96c70f987e93dce, merged 2026-12-17T18:42:29Z |
| Latest verified code SHA | fb19671 on `feat/00-1-release-closure`; on `main`, 0cfa4fd04ed7bae7461c0202a96c70f987e93dce |
| Release candidate | The merge commit of `feat/00-1-release-closure` into `main`, once CI and the Staging job pass on it ([release notes](release-notes-v0.0.1.md)). Approved by the owner on 2026-12-19 in place of 0cfa4fd |
| Pull requests | [#1](https://github.com/divyamanand/question-engine/pull/1), merged; [#5](https://github.com/divyamanand/question-engine/pull/5) release closure, merged as 014ab14 ([run 50458419339](https://github.com/divyamanand/question-engine/actions/runs/50458419339) passed, staging included). PR CI on 7684a00: [run 50456289475](https://github.com/divyamanand/question-engine/actions/runs/50456289475), three jobs passed |

## Release state

| Gate | State |
| --- | --- |
| Implementation | Complete |
| CI | Passed on 7318280 and on the merge commit 0cfa4fd |
| Independent review | ACCEPT on 0de7268. The deployment workflow and revision header added after it were reviewed separately during closure: ACCEPT_WITH_CHANGES, nothing blocking ([findings](00.1.9-release-review.md#closure-review-of-the-deployment-workflow)) |
| Staging | [Live](https://question-engine-staging.onrender.com/health/ready), serving 014ab14 (smoke-staging 2026-12-19T07:14:54Z: live 200, ready 200); deployed automatically by CI |
| Merge | Done; the first automatic deployment passed |
| Release closure | zod 4.6.7 (d43db83, cfe9f50) and deploy gating (e1eff42, fb19671); every local gate passed; independent review ACCEPT after re-review of the fixes in cfe9f50 and fb19671 ([review](00.1.9-release-review.md#review-of-the-release-closure)). Merging it migrates (no migrations exist) and redeploys staging |
| Tag v0.0.1 | Created on 014ab14 after its CI and Staging job passed (owner-approved 2026-12-19) |

## Milestones

| Milestone | State | Record |
| --- | --- | --- |
| 00.1.1 Initialization | Complete before this work | [record](00.1.1-backend-initialization.md) |
| 00.1.2 Configuration | Complete before this work | [record](00.1.2-environment-configuration.md) |
| 00.1.3 PostgreSQL | Complete | [record](00.1.3-database.md), e4b26c2 |
| 00.1.4 Health | Complete | [record](00.1.4-health-endpoints.md), e4e7b9d |
| 00.1.5 Tests | Complete | [record and T01–T15 matrix](00.1.5-automated-testing.md), cd147af |
| 00.1.6 Containers | Complete | [record](00.1.6-containerization.md), b7cdae4 |
| 00.1.7 CI | Complete | [record](00.1.7-continuous-integration.md), cd147af |
| 00.1.8 Staging | Complete | [record](00.1.8-staging.md), 6cf687d |
| 00.1.9 Review | Complete | [record](00.1.9-release-review.md), 0de7268 |

Architecture and dependency decisions, including rejected alternatives, are in the milestone records.

## Environment

macOS 26.5.2 arm64, Node 24.22.2, npm 11.19.1, Docker 29.5.2 on Colima, Compose 5.5.1, PostgreSQL 18.7. CI: Ubuntu 24.04 amd64.

## Evidence

| Item | Result |
| --- | --- |
| Baseline before changes | 145 tests passed |
| RED 00.1.3 | Five suites failed: configuration and database modules missing |
| RED 00.1.4 | Six HTTP cases returned 404; then the partition case failed against the first implementation |
| RED 00.1.6 | Smoke script failed: no Compose configuration |
| RED review fixes | Four configuration cases, three process cases and one unhandled driver error |
| GREEN | `npm test`, exit 0, 241 tests: 120 fixtures, 82 unit, 16 integration, 23 e2e |
| Fresh clone of 0de7268 | Every gate and both smoke scripts exit 0 |
| CI on 0de7268 | [Run 50061458827](https://github.com/divyamanand/question-engine/actions/runs/50061458827), three jobs passed |
| CI on 7318280 | [Run 50066368668](https://github.com/divyamanand/question-engine/actions/runs/50066368668), passed |
| First CI run | [Run 50058905226](https://github.com/divyamanand/question-engine/actions/runs/50058905226) on 6cf687d |
| Fixtures | Byte-identical to the baseline |
| Image | Built on arm64 and amd64, uid 1000. Local arm64 ID `sha256:c78a064b1c23…`; not published |
| Migrations | Show, run and revert tested on disposable databases. No domain migrations exist |

RED runs are recorded in the documents rather than as failing commits.

Release closure:

| Item | Result |
| --- | --- |
| CI on 0cfa4fd (merge) | [Run 50129262122](https://github.com/divyamanand/question-engine/actions/runs/50129262122): static checks and tests, production-only install, Docker and Compose, and Staging (migrate, deploy, verify) all passed |
| Staging, 2026-12-19 05:10 UTC | `scripts/smoke-staging.sh` with the merge SHA: `X-Revision` matched 0cfa4fd; live and ready returned 200 in 0.13 s and 0.14 s; ready body `{"status":"ok","database":"up"}` |
| Closure, local on 0cfa4fd | Format, lint, typecheck and build passed; `npm test` exit 0 with 241 tests (120/82/16/23); `smoke-production.sh` and `smoke-compose.sh` passed (Testcontainers pointed at Colima as in the README); `pairs.json` unchanged since 23e1700 (sha256 `51d84ee8…`) |
| zod 4.6.7 | Adopted in d43db83 with `.prefault` and the two-argument `z.record`, approved by the owner. On fb19671 with Node 24.22.2 and npm 11.19.1: format, lint, typecheck, build; `npm test` 241 passed (120/82/16/23); both smoke scripts passed; `pairs.json` unchanged; `npm audit` 0 vulnerabilities. See the [dependency audit](00.1.9-release-review.md#dependency-audit) |
| Deploy gating | `scripts/check-release.sh` accepted 0cfa4fd and refused 7318280 and 2dd7a84 (not first-parent), 251913b (no CI) and malformed SHAs. actionlint and shellcheck clean |

## Security and limitations

- The health endpoints are public and unauthenticated. Nothing else is exposed.
- `npm audit` reports no vulnerabilities since the zod 4.6.7 upgrade.
- After a network partition, ordinary queries can meet dead pooled connections until a readiness check evicts them, one per check.
- Other accepted limitations are listed in the release review.
- Cost: none; both cloud resources are on free plans. Memon was not touched.

## Owner's actions

1. Approve merging [#5](https://github.com/divyamanand/question-engine/pull/5) with **Create a merge commit**, not squash or rebase, so the commits these records cite stay on `main`. The merge migrates and redeploys staging.
2. Once `Staging / Check the commit` and `Staging / Migrate, deploy and verify` pass on the merge commit `<MERGE_SHA>`, and `scripts/smoke-staging.sh "$STAGING_URL" <MERGE_SHA>` passes, approve the tag, with that CI run and smoke result in its message: `git tag -a v0.0.1 <MERGE_SHA> -m "v0.0.1: Backend Foundation"`, then `git push origin v0.0.1`.

`RENDER_DEPLOY_HOOK_URL` is set: the Staging job deployed with it.

Rollback: Actions → Deploy staging → Run workflow with an earlier full SHA on `main` ([runbook](00.1.8-staging.md#rollback)). It redeploys code only; the database is not rolled back. Staging deployments are limited to `main` by the environment's branch policy.

The three CI jobs are required for merging into `main`.


## Next task

Engine 01, milestone 1.1: owner review of the equivalence policy and its 97 proposed pairs (PR #2). Status of all workstreams: [integration report](../architecture/integration-freeze-report.md).
