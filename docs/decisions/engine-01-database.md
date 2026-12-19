# Engine 01 database decisions (E1-DB-0xx)

All nodes are PROPOSED on 2026-12-19 by the database design session and await master architecture review. Context: [HLD](../architecture/engine-01-database-hld.md), [LLD](../architecture/engine-01-database-lld.md).

### E1-DB-001 — Stable question entry with immutable revisions

| Field | Content |
| --- | --- |
| Problem | An answer correction or content edit must not destroy the version that an existing assessment used, but the question must keep one identity. |
| Decision | `question_entry` holds the stable id, bank, status and current-revision pointer. `question_revision` rows are append-only, numbered densely per entry with `UNIQUE (entry_id, revision_no)`, and linked by `parent_revision_id`. |
| Why | Same pattern in Moodle (`question_bank_entries` / `question_versions`), Open edX (`PublishableEntity` / `PublishableEntityVersion`) and MediaWiki (`page` / `revision`). Moodle had to add its unique version index years later to repair races. |
| Alternatives rejected | Update in place with an audit log (history becomes a reconstruction); copy-per-edit without a stable entry (references break); computing "latest" from `MAX(revision_no)` (unchecked, slower). |
| Depends on | Charter capability 1; 1.1 D01 |
| Status | PROPOSED 2026-12-19 |
| Owner | pending review |

### E1-DB-002 — Entries belong to one bank; the bank is not part of content identity

| Field | Content |
| --- | --- |
| Problem | Banks scope ownership and uniqueness, but equal content in two banks must still be recognizable as equal. |
| Decision | `question_entry.bank_id` is set once and never updated. Uniqueness is scoped to the bank; fingerprints never include the bank. |
| Why | 1.1 D03 and D07: the bank is a persistence scope, and cross-bank equal content stays separate. |
| Alternatives rejected | Bank inside the fingerprint (loses cross-bank recognition); global uniqueness (forbids legitimate separate owners); movable entries (invalidate registry and authorization). |
| Depends on | 1.1 D03, D07 |
| Status | PROPOSED 2026-12-19 |
| Owner | pending review |

### E1-DB-003 — Dedicated current-identity registry for scoped uniqueness

| Field | Content |
| --- | --- |
| Problem | Exactly one authoritative entry per prompt per bank, enforced under concurrency, while historical revisions keep their old fingerprints. |
| Decision | `question_identity_registry` with PK `(bank_id, policy_version, prompt_fingerprint)`, one row per entry per policy, composite FKs tying it to the entry's current revision and that revision's computed fingerprint. The key is the prompt fingerprint, never the content fingerprint. |
| Why | Plain non-deferrable unique key: a valid `ON CONFLICT` arbiter, no predicate-matching traps. History never competes. Keying on content would admit answer conflicts as separate entries. |
| Alternatives rejected | Partial unique index `WHERE is_current` on identity rows (mutable flag on immutable rows); fingerprint columns on the entry (one column set per policy); exclusion or deferrable constraint (cannot be an arbiter); SERIALIZABLE check-then-insert; advisory locks. |
| Depends on | E1-DB-001, E1-DB-004, E1-DB-005; 1.1 D07, D08; charter Engine 01 exit gate |
| Status | PROPOSED 2026-12-19 |
| Owner | pending review |

### E1-DB-004 — Separate revision, content-schema and identity-policy versions

| Field | Content |
| --- | --- |
| Problem | Content edits, payload schema changes and fingerprint-rule changes happen independently, and the charter forbids conflating them. |
| Decision | `revision_no` per entry; `content_schema_version` per revision; `identity_policy` rows with `policy_version` pinning `representation_version`, canonicalization and hash algorithm. Identities and registry rows carry `policy_version`. At most one policy is `ADMITTING`. |
| Why | Charter "keep content revision, schema, identity-policy and later model versions distinct"; 1.1 D08 "no silent cross-version comparison". |
| Alternatives rejected | A single version number; storing only `representation_version` (hash or serialization changes would be invisible). Whether the registry key uses `policy_version` instead of D08's `representation_version` is open question U1. |
| Depends on | 1.1 D08 |
| Status | PROPOSED 2026-12-19 |
| Owner | pending review |

### E1-DB-005 — SHA-256 `bytea` fingerprints plus stored canonical text

| Field | Content |
| --- | --- |
| Problem | Fingerprint matches must be verifiable (1.1 D08) and reproducible after review. |
| Decision | 32-byte `bytea` with a length CHECK; canonical prompt and solution stored as exact `text`. A fingerprint match with different canonical text is a collision and yields `REVIEW`. |
| Why | `jsonb` reorders keys and drops duplicates, so it cannot be re-hashed reproducibly. `bytea` is half the size of hex. The algorithm itself is pending 1.1A / 1.7. |
| Alternatives rejected | Hex text (larger, case ambiguity); no canonical storage (collisions unverifiable); hashing JSONB output. |
| Depends on | E1-DB-004; 1.1A |
| Status | PROPOSED 2026-12-19 |
| Owner | pending review |

### E1-DB-006 — Unknown solution means NULL solution and content fingerprints

| Field | Content |
| --- | --- |
| Problem | Two missing answers must not compare as equal (fixture QE-010). |
| Decision | `solution_canonical`, `solution_fingerprint` and `content_fingerprint` are NULL together, enforced by CHECK. No sentinel hash for "unknown". |
| Why | 1.1 D02: missing is unknown, never equal to a known answer. |
| Alternatives rejected | Hashing a null sentinel (makes all unknowns equal). |
| Depends on | 1.1 D02 |
| Status | PROPOSED 2026-12-19 |
| Owner | pending review |

### E1-DB-007 — Hybrid relational and validated JSONB storage

| Field | Content |
| --- | --- |
| Problem | Question payloads are heterogeneous; keys, lifecycle and uniqueness need database guarantees. |
| Decision | Relational columns for identity, scope, lifecycle, provenance kind and versions; JSONB for prompt, solution, explanation, metadata and provenance details, validated by Zod per `content_schema_version`. |
| Why | Charter: "relational scopes/lifecycle/constraints and validated JSONB for heterogeneous content". |
| Alternatives rejected | Fully relational (tables per question type); JSONB-first (no FKs or uniqueness, unreviewed drift). |
| Depends on | Charter architecture |
| Status | PROPOSED 2026-12-19 |
| Owner | pending review |

### E1-DB-008 — READ COMMITTED, the unique index as arbiter, per-entry row lock

| Field | Content |
| --- | --- |
| Problem | Concurrent admissions and edits must yield exactly one authoritative row and a dense revision history. |
| Decision | Keep READ COMMITTED. Admission uses `INSERT … ON CONFLICT (bank_id, policy_version, prompt_fingerprint) DO NOTHING RETURNING`, with the loser reading the winner. Edits lock the entry `FOR UPDATE` and check the expected `revision_no`. Registry updates that can collide run in a savepoint. Writers take a shared transaction-level advisory lock as a policy gate; cut-over takes it exclusively (`FOR SHARE` on the policy row would need an `UPDATE` grant the application must not have). |
| Why | The unique index already serializes the race; Open edX uses its unique key the same way. Avoids SERIALIZABLE retry loops. |
| Alternatives rejected | SERIALIZABLE; advisory locks for uniqueness (the policy gate is their only use); target-less `ON CONFLICT DO NOTHING` (swallows unrelated unique violations). |
| Depends on | E1-DB-003; 00.1.3 isolation decision |
| Status | PROPOSED 2026-12-19 |
| Owner | pending review |

### E1-DB-009 — Immutability through table privileges, not triggers

| Field | Content |
| --- | --- |
| Problem | Revisions and identities must never be changed or deleted by the application. |
| Decision | The migration revokes the 00.1.8 default grants and gives `qe_app` only `SELECT, INSERT` on revisions and identities, plus column-level `UPDATE` on entry lifecycle and pointer and on the registry fingerprint and revision. |
| Why | Uses the existing `qe_owner` / `qe_app` split; enforced by PostgreSQL; visible in schema review. `qe_app` exists only on staging, so the grants run in a block guarded by `pg_roles`; tests create the role first, and a staging check confirms the grants applied. |
| Alternatives rejected | `BEFORE UPDATE/DELETE` triggers (procedural code to maintain, bypassable by the owner anyway); convention only. |
| Depends on | 00.1.8 roles |
| Status | PROPOSED 2026-12-19 |
| Owner | pending review |

### E1-DB-010 — Archived entries keep their registry row; lifecycle lives on the entry

| Field | Content |
| --- | --- |
| Problem | An archived match must not allow another authoritative row and should offer restore. |
| Decision | Archive and restore change only `question_entry.status` and `archived_at`. The registry row stays. |
| Why | 1.1 D07 and D09. Restore can then never collide. |
| Alternatives rejected | Partial unique index on active entries only (allows a second authoritative row); status duplicated in the registry (two sources of truth). |
| Depends on | E1-DB-003; 1.1 D07, D09 (provisional) |
| Status | PROPOSED 2026-12-19 |
| Owner | pending review |

### E1-DB-011 — Disputed 1.1 rules stay in the service layer, not in constraints

| Field | Content |
| --- | --- |
| Problem | All 1.1 labels are PROPOSED; schema must not freeze disputed rules. |
| Decision | Only the charter's exit gate (one authoritative registration per prompt in scope) is a database constraint. Admitted question types (MCQ-first), option-order and duplicate-option rules (D05), outcome precedence (D07) and restore behaviour live in domain code over the winner snapshot returned by the store. |
| Why | Rule changes then touch code and tests, not table shape. |
| Alternatives rejected | Encoding D05/D07 in CHECKs or triggers. |
| Depends on | 1.1 D05, D07, D09 |
| Status | PROPOSED 2026-12-19 |
| Owner | pending review |

### E1-DB-012 — Hand-written reviewed migrations; TypeORM entities for mapping only

| Field | Content |
| --- | --- |
| Problem | Several required constraints cannot be expressed by TypeORM decorators. |
| Decision | Migrations are hand-written SQL classes listed in `src/database/migrations/index.ts`. Entities map columns only; composite and deferred FKs exist only in migrations. A test checks the catalogue of constraints. |
| Why | 00.1.3 already forbids `synchronize`; generated DDL would drop or mangle deferrable composite FKs and partial indexes. |
| Alternatives rejected | `migration:generate` output; `synchronize`. |
| Depends on | 00.1.3 |
| Status | PROPOSED 2026-12-19 |
| Owner | pending review |

### E1-DB-013 — Cross-bank reuse by reference to a revision, or by copy with provenance

| Field | Content |
| --- | --- |
| Problem | Questions are reused by assessments and sometimes taken into another bank's ownership. |
| Decision | Future consumers reference `question_revision.id` (pinned) or `question_entry.id` (follow current). Taking a question into another bank creates a new entry whose first revision has `source_kind = 'COPIED'` and `copied_from_revision_id`. |
| Why | Moodle `question_references`, Open edX pinned or unpinned rows and ADR 0011 (no copy-on-write). |
| Alternatives rejected | Shared revisions across banks (breaks bank ownership); copy-on-write. |
| Depends on | E1-DB-001, E1-DB-002 |
| Status | PROPOSED 2026-12-19 |
| Owner | pending review |

### E1-DB-014 — Identity-policy upgrades build a parallel registry before cut-over

| Field | Content |
| --- | --- |
| Problem | A new canonicalization can make two previously distinct entries equal. |
| Decision | New policy goes `PROPOSED → BACKFILLING` (writers dual-write; backfill in batches with `ON CONFLICT DO NOTHING`; collisions reported) → `ADMITTING` in one cut-over transaction once every entry has a row and collisions are resolved by owner decision. The same cut-over transaction deletes the old policy's registry rows, because writers stop maintaining them and they would otherwise block edits through the current-revision FK. Old identities stay. During backfill, a content change that collides under the new policy is rejected as `REVIEW`, and backfill batches lock their entries. |
| Why | No silent merges, no failed migration, no silent cross-version comparison (1.1 D08, fixture QE-057). |
| Alternatives rejected | Recomputing fingerprints in place (destroys history); big-bang migration that fails on the first collision. |
| Depends on | E1-DB-003, E1-DB-004 |
| Status | PROPOSED 2026-12-19 |
| Owner | pending review |
