# Governance decisions (DG-0xx)

### DG-001 — Decision Graph lives in `docs/decisions/`

| Field | Content |
| --- | --- |
| Problem | The project had no Decision Graph. Decisions were spread across milestone records, so a reviewer could not find or trace them. |
| Decision | `docs/decisions/` is the Decision Graph. `README.md` defines the node format, ID blocks and index. Nodes are grouped by block, one file per block. |
| Why | Versioned with the code, reviewed in pull requests, and readable without extra tools. |
| Alternatives rejected | ADRs only inside each design document (decisions scattered, no single index); an external tracker (not versioned with the code). |
| Depends on | — |
| Status | APPROVED 2026-12-19 |
| Owner | Project owner, in the Engine 01 database design session |

### DG-002 — Engine 01 database design is documentation-only until master review

| Field | Content |
| --- | --- |
| Problem | The database model must be reviewed before 1.8 persistence is built with TDD, and 1.1 labels are still PROPOSED. |
| Decision | Branch `design/01-question-database` holds only design documents and Decision Graph nodes: no entities, migrations, endpoints or database changes. It is submitted as a documentation-only pull request for master architecture review. |
| Why | The design session brief, and the owner's approval of its plan. |
| Alternatives rejected | Implementing tables alongside the design (premature, because 1.1 and 1.1A are open). |
| Depends on | DG-001 |
| Status | APPROVED 2026-12-19 |
| Owner | Project owner |

### DG-003 — Integration sequence for the architecture freeze

| Field | Content |
| --- | --- |
| Problem | Four workstreams (00.1 closure, 1.1, 1.1A, Engine 01 database design) branch from main at 0cfa4fd and must land together before milestone 1.2. Each merge to `main` runs staging migrations and a deploy. |
| Decision | Merge in one integration pull request, in this order: `feat/00-1-release-closure` (9e788d8) → `research/01-1a-open-source-feasibility` (fe00f87) → `feat/01-1-equivalence-policy` (bf6e16d) → `design/01-question-database` (31a0f09), followed by one documentation commit. The design branch lands before the 1.1 decisions are mirrored into the graph (1.1 OD13). Merging waits for the owner's approval and explicit consent to the staging migration run. |
| Why | The branches touch disjoint files and merged without conflicts. One pull request means one CI run and one staging migrate-and-deploy instead of four. Combined state passed format, lint, typecheck, build, 348 tests and both smoke scripts locally. |
| Alternatives rejected | Four separate pull requests (four staging migration runs and deploys for documentation-only changes); holding every merge until the 1.1 rulings and conflicts C1/C2 are resolved (the combined state is green and marks nothing frozen; 1.2 still waits for approved labels). |
| Depends on | DG-001, DG-002, 1.1 OD13 |
| Status | APPROVED 2026-12-19; step 1 revised by DG-006 |
| Owner | Project owner, in the integration session |

### DG-004 — Closure-review findings 1–2 do not block the architecture-freeze merge

| Field | Content |
| --- | --- |
| Problem | The 00.1 closure review left findings 1 (a manual deploy can skip CI) and 2 (the ancestry check is not first-parent) open "before the next release". The integration merge (DG-003) is the next merge to `main`. |
| Decision | The integration merge proceeds with both findings open. They must be closed before the next merge that changes runtime code. |
| Why | The integration changes documentation, fixtures and tests only; `src/` is unchanged. Fixing the workflow now would itself trigger a staging migrate-and-deploy. |
| Alternatives rejected | Fixing the deploy workflow first (an extra staging run with no benefit to a documentation-only release). |
| Depends on | DG-003; 00.1.9 closure review findings 1–2 |
| Status | APPROVED 2026-12-19 |
| Owner | Project owner, in the integration session |

### DG-005 — Hold the integration merge until workstream heads are final

| Field | Content |
| --- | --- |
| Problem | After pull request #3 was built, `research/01-1a-open-source-feasibility` moved to 375718c and `review/01-question-database` (654982c) appeared. 1.1A cites OD24, which the pushed 1.1 branch does not contain. |
| Decision | Pull request #3 is not merged yet. When the 1.1, 1.1A and database-review sessions have pushed their final heads, fold them in using the DG-003 order, with the database review after the design branch. Re-run the gates and CI, then ask the owner for merge approval. |
| Why | Merging now would need follow-up pull requests, and each one triggers another staging migration run. Both new heads already fold in without conflicts. |
| Alternatives rejected | Fold in the two new heads now (1.1 would still be missing OD17+); merge the four verified heads as they are (the newer work would need later merges). |
| Depends on | DG-003 |
| Status | APPROVED 2026-12-19 |
| Owner | Project owner, in the integration session |

### DG-006 — Phase 00.1 release closure merges separately, before the integration pull request

| Field | Content |
| --- | --- |
| Problem | By the time the other workstreams were final, `feat/00-1-release-closure` (PR #5, `01b05d2`) carried runtime changes: zod 4.6.7 in `src/config/database.ts` and staging-deploy gating in the workflows. Inside PR #3 those would make the integration merge a runtime release, contradicting DG-004's rationale. |
| Decision | PR #5 merges to `main` on its own with a merge commit (`014ab14`), followed by its post-merge checks and the v0.0.1 tag. `integration/architecture-freeze` then merges `main` instead of the closure branch (revises step 1 of DG-003). PR #3 stays documentation, fixtures and research relative to `main`. |
| Why | One runtime release with its own evidence and tag; PR #3's diff and staging effect stay documentation-only. Owner approval on 2026-12-19 covered the merge, its staging `migration:run` and the tag. |
| Alternatives rejected | Keep the closure inside PR #3 (mixes a runtime release into the architecture freeze). |
| Depends on | DG-003, DG-004 |
| Status | APPROVED 2026-12-19 |
| Owner | Project owner, in the architecture-freeze session |

### DG-007 — Engine 01 database design approved; implementation waits for milestone 1.8

| Field | Content |
| --- | --- |
| Problem | With the E1-DB design approved, it must be clear that approval does not authorize persistence code. |
| Decision | The database design session closes with the approval of 2026-12-19 (PR #7). No production entity, migration or persistence adapter is created before milestone 1.8. Superseded E1-DB nodes stay unchanged as history. PR #7 is retargeted to `main` only after PR #3 merges and is merged only with the owner's approval. |
| Why | Owner instruction with the approval (conditions 4 and 5). |
| Alternatives rejected | Starting persistence scaffolding before 1.2–1.7 deliver the identity recipe and content contract. |
| Depends on | DG-002, E1-DB-001..025 |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### DG-008 — Milestone 1.2 starts from the architecture-freeze head before PR #3 merges

| Field | Content |
| --- | --- |
| Problem | The 1.2 brief requires branching from PR #3's merge commit on `main`, but on 2026-12-19 PR #3 was still open (`main` at `014ab14`). |
| Decision | `feat/01-2-text-normalization` branches from the verified freeze head `c1806b112afbf8d646ff283c1f39140522e4aaca`. Its draft pull request targets `integration/architecture-freeze` (stacked). After PR #3 merges, the branch is retargeted to `main`; a rebase is needed only if the freeze head moves. |
| Why | Owner ruling in the 1.2 session. The freeze head holds every 1.2 input (policy, frozen dataset, OD17/OD19/OD24), and PR #3 changes no runtime code relative to `main`. |
| Alternatives rejected | Wait for PR #3 to merge (delays 1.2); target `main` directly (the diff would include all of PR #3). |
| Depends on | DG-005, DG-006 |
| Status | APPROVED 2026-12-19. Resolved: PR #3 merged as 013c3f0; retargeted to main. Renumbered from DG-007 in the integration closure, because PR #7 merged its own DG-007 first |
| Owner | Divyam Anand (project owner), in the 1.2 session |
