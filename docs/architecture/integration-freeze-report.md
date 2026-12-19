# Architecture freeze — final report

Date: 2026-12-19. Branch: `integration/architecture-freeze` (PR #3), based on `main` at `014ab14` (tag `v0.0.1`). Supersedes the earlier "integrated and green, not frozen" report at `9988ddf`.

**Verdict: frozen for 1.1 and 1.1A, and Engine 01 is ready to start milestone 1.2.**

| Area | State |
| --- | --- |
| Equivalence policy and dataset | Owner-approved (D01–D19, OD01–OD24, 97 pairs) and frozen |
| Feasibility research | Reconciled and reproduced on the approved dataset |
| Database design | Reconciled with every approved ruling and re-verified (44/44). Its E1-DB nodes stay PROPOSED until the owner reviews them, which blocks 1.8 (persistence) but not 1.2–1.7 |
| Cross-workstream contradictions | All 20 (C1–C20) resolved, plus the two new items N1 and N2 |

## 1. Workstream heads (verified 2026-12-19 with `gh pr view` and `git ls-remote`)

| Workstream | PR | Head | State |
| --- | --- | --- | --- |
| Phase 00.1 release closure | #5 | `01b05d262589d47a6d3046db0201b9412111f169` | **Merged** to `main` as `014ab144d53ea44707ad0e477f5ed058004f0acc` (owner-approved, DG-006); tagged `v0.0.1` |
| 1.1 Equivalence policy | #2 | `325adcb5cc1c02f26cfc52fe99459b5502f7b595` | Owner-approved 2026-12-19 by Divyam Anand |
| 1.1A Open-source feasibility | #6 | `3733010a687175a677cfb572abedc40128a52923` | Re-run on the approved dataset; selections ruled by OD17–OD24 |
| Engine 01 database design | — | `31a0f09` (`design/01-question-database`, no PR) | Folded in at `78500fc` |
| Engine 01 database review | #4 | `654982c65760796dadba8f394be787c977cdef66` | Folded in; reconciled here |

## 2. How the constituent PRs are reconciled

Every head reaches `main` exactly once. Nothing is cherry-picked, rebased or squashed, so commit SHAs cited in the documents stay valid.

| PR | Route to `main` | After PR #3 merges |
| --- | --- | --- |
| #5 | Merged on its own (merge commit `014ab14`), then merged into this branch as `main` (DG-006) | Already closed as merged |
| #2 | Its head `325adcb` is merged into this branch | GitHub marks #2 merged automatically, because its head becomes part of `main`. Do **not** merge #2 separately |
| #6 | Its head `3733010` is merged into this branch | Same as #2 |
| #4 | Its head `654982c` is merged into this branch; its base is the design branch, not `main` | Close #4 with a link to #3 (owner choice, 2026-12-19) |
| Design branch | `31a0f09` merged into this branch | Branch can be deleted |

Conditions: merge PR #3 with **Create a merge commit**. If any constituent head moves before then, merge the new head into this branch again; never merge that PR directly.

## 3. Merge sequence on this branch (DG-003, revised by DG-005 and DG-006)

| Step | Merged | Commit | Result |
| --- | --- | --- | --- |
| 1–4 | Earlier heads (closure `9e788d8`, 1.1A `fe00f87`, 1.1 `bf6e16d`, design `31a0f09`) and integration docs | `99a683b` … `9988ddf` | Clean |
| 5 | `main` with PR #5 (`014ab14`) | `3ff81ab` | Clean (`fixture.schema.ts`, `final-handoff.md` auto-merged) |
| 6 | 1.1A, PR #6 (`3733010`) | `780ff63` | Clean |
| 7 | 1.1, PR #2 (`325adcb`) | `e097c44` | Clean |
| 8 | Database review, PR #4 (`654982c`) | `c0aff91` | Clean (`docs/decisions/README.md` auto-merged) |
| 9 | Freeze reconciliation (this report, DB reconciliation, Decision Graph) | the commit after `c0aff91` | — |

Checks after the merges:

| Check | Result |
| --- | --- |
| `pairs.json` sha256 | `10a199a948d96411ea7992f553fae0b3f69224dff8c65b64cc465b1a1ceb26ab`, identical to PR #2's frozen dataset |
| Approval provenance | 97/97 pairs `reviewStatus: APPROVED` with `approval {approvedBy: "Divyam Anand", approvedAt: "2026-12-19"}` |
| `git diff 325adcb -- fixtures/` | Only the two-argument `z.record` line from PR #5 (zod 4) |
| `git diff 014ab14 -- src package.json package-lock.json .github scripts` | Empty: PR #3 changes no runtime code, dependency or workflow relative to `main` |

## 4. Regression evidence (local, at step 9)

macOS arm64, Node 24.22.2, npm 11, Docker 29.5.2 on Colima (Testcontainers pointed at Colima as in the README), PostgreSQL 18.7 pinned by digest.

| Gate | Result |
| --- | --- |
| `npm ci`, `format:check`, `lint`, `typecheck`, `build` | PASS |
| `test:fixtures` | PASS, 228 (adds the frozen-dataset lock test from PR #2) |
| `test:unit` | PASS, 82 |
| `test:integration` (Testcontainers) | PASS, 16 |
| `test:e2e` | PASS, 23 |
| `scripts/smoke-production.sh` | PASS (4 checks) |
| `scripts/smoke-compose.sh` (disposable Compose project) | PASS (8 checks, including the Docker image, migration command and container recreation) |
| `npm audit --omit=dev` | 0 vulnerabilities |
| Database-design harness (`docs/architecture/engine-01-database-verification/`) | **44/44 PASS**, after the D08 key change; D01 confirms the LLD SQL and the tested SQL match |
| 1.1A experiments A–E, C2, perf on dataset `6de7432` (sha `10a199a9…`), in a scratch results directory | Exit 0. Every result file identical to `results/dataset-6de7432/` except timing fields |
| CI on PR #3 | See the PR: the three required jobs; Staging is skipped for pull requests |

The first local run of `test:integration` and `test:e2e` failed with `Could not find a working container runtime strategy`. This was the documented Colima setup, not a regression: with `DOCKER_HOST` and `TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE` set as in the README, both pass.

## 5. Deployment

| Item | Evidence |
| --- | --- |
| PR #5 merge, CI on `main` | [Run 50458419339](https://github.com/divyamanand/question-engine/actions/runs/50458419339): static checks and tests, production-only dependencies, Docker image and Compose, Staging / Check the commit, Staging / Migrate, deploy and verify — all success |
| Staging after PR #5 | `scripts/smoke-staging.sh` at 2026-12-19T07:14:54Z: `X-Revision` = `014ab144d53ea44707ad0e477f5ed058004f0acc`, live 200, ready 200 |
| Tag | `v0.0.1` (annotated) on `014ab14`, pushed with the owner's approval |
| Closure findings 1–2 (DG-004) | Closed by PR #5's preflight job (first-parent commit of `main` with passing checks) |
| Effect of merging PR #3 | CI on `main` runs `migration:run` on staging (no migrations exist: a no-op) and redeploys identical runtime code. This is a database write step and needs the owner's explicit consent at merge time |

## 6. Cross-workstream contradictions

| ID | Contradiction | Resolution | Where |
| --- | --- | --- | --- |
| C1 | Policy §6 row 4 unreachable through the exact-key registry | Non-unique order probe (E1-DB-015); OD05 and OD11 ruled REVIEW and keep | PR #4; harness R01, R02 |
| C2 | `representationVersion` per record vs server-side policy | The record field is `identity_policy.representation_version`; a different declared version is REVIEW (row 3, OD09) | E1-DB-021; HLD §7.1; LLD §5.2 |
| C3 | Key `representation_version` (D08) vs `policy_version` | The key is D08's exactly; any recipe change bumps `representation_version` | E1-DB-021 supersedes E1-DB-004; harness 44/44 |
| C4 | Unresolved math as REVIEW in the DB docs | OD16: DISTINCT under `c_1`; DB docs aligned | HLD A10; LLD §5.2 |
| C5 | Solution identity "key only" | OD15: key plus assessable rubric | HLD A3; LLD §2.2 |
| C6 | 1.1A text rule trims undeclared text | OD02 and reconciliation I-1; re-run: D12 27/27 | 1.1A report §2.3 |
| C7 | OD13 option contradicting DG-001 | OD13 ruled "mirror"; E1-EQ-001..043 added | `docs/decisions/engine-01-equivalence.md` |
| C8 | DB precedence cites D07; row 2 missing | Re-mapped to D14 rows 1–10, with stored-winner re-validation | LLD §5.2, §5.4 |
| C9 | Hash-collision REVIEW has no §6 row | Marked as D08's collision-verification guard, not a policy row | LLD §5.2 |
| C10 | U2 restore-with-correction | Closed: cannot arise under row 9; the real case is a key fill (OD12), an explicit answer correction | HLD U2; LLD §5.5 |
| C11 | Stale zod reachability claim | Updated in the release review; fixture-schema change approved | PR #5 (`00.1.9-release-review.md`) |
| C12 | Zod payload validation vs the zod 3 advisory | zod 4.6.7 is on `main`; 1.4 validates on zod 4 | PR #5 |
| C13 | 1.1A cited `c16a61d` | The report cites `bf6e16d` and `6de7432`; no `c16a61d` reference remains outside this history note | PR #6 |
| C14 | DB-B15 treated fixtures as contracts | Reworded: tests use the 1.4 contract; fixtures are illustrative | LLD §8.2 |
| C15 | SHA-256 hard-coded while pending | OD19 ruled SHA-256 at 1.7; a new algorithm would be a new representation version plus a migration | E1-EQ-038; LLD §2 |
| C16 | Handoff listed only the tag as pending | Released and tagged; handoff updated | `final-handoff.md`, release notes |
| C17 | 1.1A `D-n` vs policy `Dnn` IDs | Research items renamed R-1..R-9 and mapped onto ODs | Reconciliation I-6 |
| C18 | DB prompt identity omitted `selectionMode`, `bodyKind` | Listed as prompt fields | LLD §2.2 |
| C19 | Stale counts (59 pairs, D01–D10) | Updated to 97 pairs, D01–D19, OD01–OD24 | HLD, LLD |
| C20 | `{}` solution enforced only by Zod | Recorded: Zod rejects it; rules stay out of CHECKs (E1-DB-011) | LLD §2.2 |
| N1 | OD06 positional-reference lint (new row-4 trigger) not in the DB design | Domain rule over an exact-key match (QE-069). Whether it also applies to a lone candidate is owner clarification U15, due with the 1.4 lint list | LLD §5.2; HLD U15 |
| N2 | DB key diverged from approved D08 | As C3 | E1-DB-021 |

## 7. Decision Graph

| Block | Change | Status |
| --- | --- | --- |
| `DG-0xx` | DG-006 added (closure merges separately); DG-003 marked "step 1 revised by DG-006" | DG-001..006 APPROVED |
| `E1-EQ-0xx` | New block per OD13: E1-EQ-001..019 mirror D01..D19, E1-EQ-020..043 mirror OD01..OD24. The ADR stays authoritative | All APPROVED 2026-12-19 (Divyam Anand) |
| `E1-DB-0xx` | E1-DB-021 added, superseding E1-DB-004; E1-DB-003, 015 and 017 renamed the key column in place | All PROPOSED; 004, 008, 013, 014 SUPERSEDED |

Only decisions the owner explicitly approved are marked APPROVED.

## 8. Owner approvals still required

| # | Approval | Blocks |
| --- | --- | --- |
| 1 | Merge PR #3 with a merge commit, with explicit consent to the staging `migration:run` (no-op) and redeploy it triggers | Milestone 1.2 start |
| 2 | Review E1-DB-001..021 (database design, review findings F-01..F-11, freeze reconciliation) | Milestone 1.8 only |
| 3 | U15: does the OD06 lint apply to a lone candidate with no stored match? Recommended: only with a match | 1.4 contract |
| 4 | OD18: project license | Before 1.7 (first runtime dependency) |
| 5 | U13: first identity-policy upgrade offline or online (recommended offline) | 1.9 |
| 6 | Close PR #4 after PR #3 merges (already chosen) | Housekeeping |

## 9. Milestone 1.2 starting commit

**Proposed:** the merge commit of PR #3 into `main`. Its first parent is `014ab14` (`v0.0.1`). Its second parent is the head of `integration/architecture-freeze` named in PR #3, and that head is the provisional base until the merge.

1.2 (text normalization) needs, and the starting commit contains:

| Input | Where |
| --- | --- |
| The approved policy, T1–T3 and the frozen dataset (sha `10a199a9…26ab`) | `docs/engine-01/`, `fixtures/engine-01/1.1/` |
| OD17: `bodyKind` required on new stems; undeclared text gets T1 + T2 only | E1-EQ-036 |
| OD19: native NFC and `isWellFormed`; `fast-check` 5.0.1 and `@fast-check/vitest` 0.6.2 as exact-pinned dev dependencies, added in 1.2 | E1-EQ-038 |
| OD24: ILL_FORMED_TEXT, checked before T1 | E1-EQ-043 |
| Runtime baseline: zod 4.6.7, Node 24, staging on `v0.0.1` | `main` |

1.2 does not need the E1-DB approval. No normalization, fingerprinting, domain entity or migration exists in this branch.
