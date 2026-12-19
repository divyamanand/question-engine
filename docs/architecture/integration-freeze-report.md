# Architecture freeze — integration report

Date: 2026-12-19. Branch: `integration/architecture-freeze`, based on `main` at `0cfa4fd`.

**Verdict: integrated and green, not frozen.** The four workstreams merge without conflicts and every local gate passes. The architecture cannot be frozen yet: no 1.1 label and no E1-DB decision is approved, and two cross-workstream contradictions (C1, C2) must be resolved first. The starting commit for milestone 1.2 does not exist yet; it will be the `main` merge commit that contains the owner-approved 1.1 labels.

## 1. Workstreams

| Workstream | Branch | Head (verified with `git ls-remote`) | Files | Approval state |
| --- | --- | --- | --- | --- |
| Phase 00.1 closure | `feat/00-1-release-closure` | `9e788d8` | 4 docs | Phase merged and on staging. Pending: zod 3 acceptance, deploy-workflow deferral, v0.0.1 tag |
| 1.1 Equivalence policy | `feat/01-1-equivalence-policy` (PR #2, draft) | `bf6e16d` | 4 docs, 4 fixture files | 97 pairs: 89 PROPOSED, 8 DISPUTED, 0 APPROVED. OD01–OD16, D01–D19 unruled |
| 1.1A Open-source feasibility | `research/01-1a-open-source-feasibility` | `fe00f87` | report, `research/engine-01-1a/` | Recommendations only; no dependency adopted |
| Engine 01 database design | `design/01-question-database` | `31a0f09` | HLD, LLD, Decision Graph | DG-001, DG-002 APPROVED; E1-DB-001..014 PROPOSED |

The local branch `feat/01-1-equivalence-policy` (`c16a61d`) and `backup/mixed-1.1-db-design` are superseded and were not used.

## 2. Merge sequence (DG-003, approved 2026-12-19)

| Order | Branch | Result |
| --- | --- | --- |
| 1 | `feat/00-1-release-closure` | clean |
| 2 | `research/01-1a-open-source-feasibility` | clean |
| 3 | `feat/01-1-equivalence-policy` | clean |
| 4 | `design/01-question-database` | clean |
| 5 | Integration commit (this report, charter status, DG-003, handoff) | — |

No two branches touch the same file. The database design lands before 1.1 decisions are mirrored into the Decision Graph (OD13).

## 3. Regression on the combined state (local)

Node 24.22.2, Docker 29.5.2 on Colima, at the merge of all four branches.

| Gate | Result |
| --- | --- |
| `npm ci`, `format:check`, `lint`, `typecheck`, `build` | PASS |
| `test:fixtures` | PASS, 227 (main: 120) |
| `test:unit` | PASS, 82 |
| `test:integration` (Testcontainers PostgreSQL) | PASS, 16 |
| `test:e2e` | PASS, 23 |
| `scripts/smoke-production.sh`, `scripts/smoke-compose.sh` | PASS |
| 1.1A `vitest` (property tests) | PASS, 7 |
| 1.1A experiments A–D | Refuse to run, as designed: pinned to the 59-pair `pairs.json` (`51d84ee8…`); combined is `82b13765…`. Re-run after the 1.1 labels are frozen with `FIXTURES_SHA256=<hash>`. Not run in place, because they overwrite `results/*.json` |
| `git diff --check` | PASS except the vendored Apache LICENSE in `research/engine-01-1a/vectors/rfc8785/`, kept byte-identical to upstream (CRLF) |

CI on pull request #3 at `4f146a2` ([run 50455508976](https://github.com/divyamanand/question-engine/actions/runs/50455508976)): static checks and tests, production-only dependencies, Docker image and Compose all passed; Staging skipped, as designed for pull requests.

Staging baseline before merge, 2026-12-19T06:41:40Z: `scripts/smoke-staging.sh` confirmed `X-Revision` 0cfa4fd; live 200, ready 200, `{"status":"ok","database":"up"}`.

## 4. Deployment readiness

| Item | State |
| --- | --- |
| Runtime code changed | None. `src/` is identical to `main`; changes are docs, fixtures, fixture tests and an isolated research workspace |
| Migrations added | None |
| Production build and image | Build passes; production and Compose smokes pass |
| Staging effect of a merge | CI on `main` calls `deploy-staging.yml`, which runs `migration:run` against the staging database, then deploys. Expected no-op, but it is a database write step and needs the owner's explicit consent |
| Open closure findings 1–2 (manual deploy can skip CI; ancestry check not first-parent) | Not blocking this merge (DG-004); close before the next runtime-code merge |
| Owner rulings, 2026-12-19 | One integration pull request (DG-003); draft pull request allowed; consent given to the staging `migration:run` triggered by the approved merge. The merge itself still needs approval |

## 5. Cross-workstream conflicts

From an independent read-only audit; C1 and C2 re-checked against the source.

### Blocking for the freeze

| ID | Conflict | Evidence | Proposed resolution |
| --- | --- | --- | --- |
| C1 | Policy §6 row 4 (unspecified-order permutation, contradictory order declarations → REVIEW; QE-055, QE-072) cannot be produced by the DB design. Order is prompt content, so the fingerprints differ, the exact registry probe finds nothing and returns `CREATED` | policy §6 row 4; LLD §5.2 lists no such REVIEW source | Owner chooses: an order-insensitive review lookup in the DB design (a table change, needing an exception to E1-DB-011), or rule row 4 advisory and annotate QE-055/QE-072 |
| C2 | `representationVersion` is a per-record input in 1.1 (row 3, QE-050, QE-057, OD09); in the DB it exists only on `identity_policy`, chosen by the server | `fixture.schema.ts:7`; LLD lines 58, 111 | Map the 1.1 field to a DB column (`content_schema_version` or policy version) in policy §1 and HLD §7.1, and restate row 3 accordingly |

### Resolve before the owner rules

| ID | Conflict | Proposed resolution |
| --- | --- | --- |
| C3 | Uniqueness key: D08 uses `representation_version`, E1-DB-003 uses `policy_version` (bank scoping agrees) | One DG node for HLD U1 that D08 and E1-DB-004 both reference |
| C4 | DB docs (HLD A10, LLD §5.2) treat unresolved math as REVIEW; OD16 ★, QE-079 and 1.1A D-4 say DISTINCT under `c_1` | Align the DB docs with the OD16 ruling |
| C5 | DB docs assume solution identity is the key only; D15 and OD15 ★ add the assessable rubric | Update HLD A3 and the LLD after OD15/OD07 |
| C6 | 1.1A text result (21/21) applies prose whitespace rules to bodies with no declared kind, and trims around LF; that is OD02's non-recommended option and not in T3 | Caveat in the 1.1A report; NFC recommendation stands |
| C7 | OD13 offers "keep the ADR here only", which contradicts APPROVED DG-001; OD13 calls the design branch unmerged | Drop or rephrase the option after merge |

### Gaps and stale references (non-blocking)

| ID | Item |
| --- | --- |
| C8 | DB precedence cites 1.1 D07 as of 0cfa4fd; re-map to D14 and add row 2 (stored record now invalid → REVIEW, not a Zod throw on read) |
| C9 | Hash collision → REVIEW in the DB design has no row in policy §6 |
| C10 | LLD U2 "restore with correction" cannot arise from OFFER_RESTORE; the real case is key fill on INCOMPLETE (OD12) |
| C11 | Release review's zod reachability claim ("no `z.array`") is stale: the 1.1 fixture schema now uses `z.array` (test-only; risk unchanged). The fixture-schema change needs the owner's approval, per the release review |
| C12 | DB design and 1.1A plan Zod validation of request payloads, which is the release review's trigger for zod 4 or array limits; neither schedules it. Make it a 1.4 precondition |
| C13 | 1.1A cites `c16a61d`, which is not in the merged history |
| C14 | DB test DB-B15 treats fixture records as domain contracts; the policy calls them illustrative |
| C15 | E1-DB-005 hard-codes SHA-256 in DDL while saying the algorithm is pending 1.1A/1.7 |
| C16 | Phase 00.1 handoff lists only the tag as an owner action; zod acceptance and workflow deferral are also pending |
| C17 | 1.1A D-n IDs overlap 1.1 Dnn by name and partly by content (D-3 vs D11, D-9 vs QE-042) |
| C18 | DB prompt-identity lists omit `selectionMode` (D11) and `bodyKind` (D12) |
| C19 | Stale counts ("59 pairs", "D01–D10") in HLD and LLD |
| C20 | Empty solution `{}` is enforced by Zod only, not by the LLD CHECK; unrecorded |

No document marks a proposed item APPROVED. Only DG-001 and DG-002 are approved.

## 6. Owner actions, in order

1. Approve or change DG-003 (one integration pull request, in the order above).
2. Allow a pull request from `integration/architecture-freeze` to `main`, so the three required CI jobs run (CI on a pull request does not touch staging).
3. Decide whether closure findings 1–2 block this merge.
4. Give explicit consent to the staging `migration:run` that a merge to `main` triggers. Then approve the merge.
5. Rule on 1.1 (OD01–OD16, D01–D19, the 8 disputed pairs, the fixture-schema change), resolving C1 and C2 at the same time.
6. Review E1-DB-001..014 and the 1.1A recommendations against those rulings.
7. Freeze the approved labels. The `main` commit that contains them is the 1.2 starting commit.

## 7. After merge

Merge with a merge commit (not squash or rebase), so the four branch heads stay reachable from `main`. Post-merge evidence is recorded on pull request #3 rather than in a further commit to `main`, which would trigger another staging migration run.

| Item | Value |
| --- | --- |
| `main` merge commit | pending |
| CI run on `main` | pending |
| Staging `X-Revision` and `/health/ready` | pending |
| Milestone 1.2 starting commit | pending the 1.1 freeze |
