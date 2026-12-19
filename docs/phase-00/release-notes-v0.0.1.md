# v0.0.1 — Backend Foundation (Phase 00.1)

Release: `v0.0.1`, tagged 2026-12-19 on `014ab144d53ea44707ad0e477f5ed058004f0acc`, the merge commit of `feat/00-1-release-closure` (PR #5) into `main`, after CI and the Staging job passed on it. It contains [PR #1](https://github.com/divyamanand/question-engine/pull/1) (merged as 0cfa4fd) and the release closure.

## What it contains

| Area | Change |
| --- | --- |
| Service | NestJS 12 on Node 24, started from validated environment configuration (zod 4.6.7); it exits before listening if configuration is invalid |
| Database | PostgreSQL through TypeORM, with explicit migrations (none yet) and bounded connection, query and readiness timeouts |
| Health | `GET /health/live` and `GET /health/ready` (database round trip); public, unauthenticated, `Cache-Control: no-store` |
| Revision | `X-Revision` response header from Render's `RENDER_GIT_COMMIT`, when set |
| Lifecycle | Graceful shutdown on SIGTERM and SIGINT; sockets still open after 3 s are closed |
| Container | Multi-stage Docker image, non-root uid 1000; Compose for local PostgreSQL |
| CI | Static checks, four test projects on real PostgreSQL, production-only install, Docker and Compose smoke tests |
| Staging | Render free web service and serverless PostgreSQL; CI migrates, deploys and verifies every commit on `main`. A manual deploy or rollback accepts only a first-parent commit of `main` whose three required checks passed |
| Fixtures | Engine 01 annotation dataset: 59 proposed pairs, unchanged |

## Verification

| Item | Evidence |
| --- | --- |
| CI on the candidate | [run 50458419339](https://github.com/divyamanand/question-engine/actions/runs/50458419339): static checks and tests, production-only dependencies, Docker image and Compose, Staging / Check the commit, Staging / Migrate, deploy and verify: all success |
| Staging | `scripts/smoke-staging.sh` at 2026-12-19T07:14:54Z: `X-Revision` = 014ab144d53ea44707ad0e477f5ed058004f0acc; `/health/live` 200, `/health/ready` 200 |
| Previous deployment | 0cfa4fd: [Run 50129262122](https://github.com/divyamanand/question-engine/actions/runs/50129262122), four jobs passed; staging served it with both health checks at 200 |
| Local | See the [final handoff](final-handoff.md#evidence) |

## Known limitations

- Health endpoints are public. No other routes exist.
- After a network partition, dead pooled connections are evicted one per readiness check.
- Rolling back staging redeploys code only; the database schema is not rolled back.
- Further accepted limitations are in the [release review](00.1.9-release-review.md#re-review).

## Not included

Question Identity, Engine 01 runtime behaviour and any production environment.
