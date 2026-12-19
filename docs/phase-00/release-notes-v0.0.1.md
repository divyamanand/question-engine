# v0.0.1 — Backend Foundation (Phase 00.1)

Release candidate: `0cfa4fd04ed7bae7461c0202a96c70f987e93dce`, the merge of [PR #1](https://github.com/divyamanand/question-engine/pull/1) into `main`.

## What it contains

| Area | Change |
| --- | --- |
| Service | NestJS 12 on Node 24, started from validated environment configuration; it exits before listening if configuration is invalid |
| Database | PostgreSQL through TypeORM, with explicit migrations (none yet) and bounded connection, query and readiness timeouts |
| Health | `GET /health/live` and `GET /health/ready` (database round trip); public, unauthenticated, `Cache-Control: no-store` |
| Revision | `X-Revision` response header from Render's `RENDER_GIT_COMMIT`, when set |
| Lifecycle | Graceful shutdown on SIGTERM and SIGINT; sockets still open after 3 s are closed |
| Container | Multi-stage Docker image, non-root uid 1000; Compose for local PostgreSQL |
| CI | Static checks, four test projects on real PostgreSQL, production-only install, Docker and Compose smoke tests |
| Staging | Render free web service and serverless PostgreSQL; CI migrates, deploys and verifies every commit on `main` |
| Fixtures | Engine 01 annotation dataset: 59 proposed pairs, unchanged |

## Verification

| Item | Evidence |
| --- | --- |
| CI on the candidate | [Run 50129262122](https://github.com/divyamanand/question-engine/actions/runs/50129262122): four jobs passed, including the Staging job |
| Staging | `X-Revision: 0cfa4fd…`, `/health/live` and `/health/ready` return 200 |
| Local | See the [final handoff](final-handoff.md#evidence) |

## Known limitations

- `npm audit`: one high finding in zod 3.25.76 (GHSA-mrhx-c7xc-m3w5). Not reachable; mitigation and upgrade trigger in the [release review](00.1.9-release-review.md#dependency-audit).
- Health endpoints are public. No other routes exist.
- After a network partition, dead pooled connections are evicted one per readiness check.
- Rolling back staging redeploys code only; the database schema is not rolled back.
- Further accepted limitations are in the [release review](00.1.9-release-review.md#re-review).

## Not included

Question Identity, Engine 01 runtime behaviour and any production environment.
