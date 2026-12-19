# Engine 01 database decisions (E1-DB-0xx)

Nodes E1-DB-001..014 were PROPOSED on 2026-12-19 by the database design session; E1-DB-021 was added in the architecture freeze; E1-DB-022 and E1-DB-023 were added by the [final review](../architecture/engine-01-database-final-review.md), which also reworded E1-DB-011 and restated E1-DB-004's version split inside E1-DB-021 without changing either decision. The [independent review](../architecture/engine-01-database-review.md) the same day superseded three of them and added E1-DB-015..020. The owner approved E1-DB-001–003, 005–007, 009–012 and 015–023 on 2026-12-19 (Divyam Anand), E1-DB-019 for its guarantees only. Superseded nodes 004, 008, 013 and 014 are kept unchanged as history. Policy references cite the owner-approved 1.1 policy at `325adcb` (D01–D19, OD01–OD24, mirrored as [E1-EQ nodes](engine-01-equivalence.md)). Context: [HLD](../architecture/engine-01-database-hld.md), [LLD](../architecture/engine-01-database-lld.md).

### E1-DB-001 — Stable question entry with immutable revisions

| Field | Content |
| --- | --- |
| Problem | An answer correction or content edit must not destroy the version that an existing assessment used, but the question must keep one identity. |
| Decision | `question_entry` holds the stable id, bank, status and current-revision pointer. `question_revision` rows are append-only, numbered densely per entry with `UNIQUE (entry_id, revision_no)`, and linked by `parent_revision_id`. |
| Why | Same pattern in Moodle (`question_bank_entries` / `question_versions`), Open edX (`PublishableEntity` / `PublishableEntityVersion`) and MediaWiki (`page` / `revision`). Moodle had to add its unique version index years later to repair races. |
| Alternatives rejected | Update in place with an audit log (history becomes a reconstruction); copy-per-edit without a stable entry (references break); computing "latest" from `MAX(revision_no)` (unchecked, slower). |
| Depends on | Charter capability 1; 1.1 D01. Refined by E1-DB-023 |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner), final database review (PR #7) |

### E1-DB-002 — Entries belong to one bank; the bank is not part of content identity

| Field | Content |
| --- | --- |
| Problem | Banks scope ownership and uniqueness, but equal content in two banks must still be recognizable as equal. |
| Decision | `question_entry.bank_id` is set once and never updated. Uniqueness is scoped to the bank; fingerprints never include the bank. |
| Why | 1.1 D03 and D14 row 6: the bank is a persistence scope, and cross-bank equal content stays separate. |
| Alternatives rejected | Bank inside the fingerprint (loses cross-bank recognition); global uniqueness (forbids legitimate separate owners); movable entries (invalidate registry and authorization). |
| Depends on | 1.1 D03, D14 (row 6), OD03 |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner), final database review (PR #7) |

### E1-DB-003 — Dedicated current-identity registry for scoped uniqueness

| Field | Content |
| --- | --- |
| Problem | Exactly one authoritative entry per prompt per bank, enforced under concurrency, while historical revisions keep their old fingerprints. |
| Decision | `question_identity_registry` with PK `(bank_id, representation_version, prompt_fingerprint)` (column named by E1-DB-021; was `policy_version`), one row per entry per policy, composite FKs tying it to the entry's current revision and that revision's computed fingerprint. The key is the prompt fingerprint, never the content fingerprint. |
| Why | Plain non-deferrable unique key: a valid `ON CONFLICT` arbiter, no predicate-matching traps. History never competes. Keying on content would admit answer conflicts as separate entries. |
| Alternatives rejected | Partial unique index `WHERE is_current` on identity rows (mutable flag on immutable rows); fingerprint columns on the entry (one column set per policy); exclusion or deferrable constraint (cannot be an arbiter); SERIALIZABLE check-then-insert; advisory locks. |
| Depends on | E1-DB-001, E1-DB-021 (was E1-DB-004), E1-DB-005; 1.1 D08, D14; charter Engine 01 exit gate. Refined by E1-DB-023 (the correction path updates only `revision_id`) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner), final database review (PR #7) |

### E1-DB-004 — Separate revision, content-schema and identity-policy versions

| Field | Content |
| --- | --- |
| Problem | Content edits, payload schema changes and fingerprint-rule changes happen independently, and the charter forbids conflating them. |
| Decision | `revision_no` per entry; `content_schema_version` per revision; `identity_policy` rows with `policy_version` pinning `representation_version`, canonicalization and hash algorithm. Identities and registry rows carry `policy_version`. At most one policy is `ADMITTING`. |
| Why | Charter "keep content revision, schema, identity-policy and later model versions distinct"; 1.1 D08 "no silent cross-version comparison". |
| Alternatives rejected | A single version number; storing only `representation_version` (hash or serialization changes would be invisible). Whether the registry key uses `policy_version` instead of D08's `representation_version` is open question U1. |
| Depends on | 1.1 D08, OD09 |
| Status | SUPERSEDED by E1-DB-021, 2026-12-19 |
| Owner | pending review |

### E1-DB-005 — SHA-256 `bytea` fingerprints plus stored canonical text

| Field | Content |
| --- | --- |
| Problem | Fingerprint matches must be verifiable (1.1 D08) and reproducible after review. |
| Decision | 32-byte `bytea` with a length CHECK; canonical prompt and solution stored as exact `text`. A fingerprint match with different canonical text is a collision and yields `REVIEW`. |
| Why | `jsonb` reorders keys and drops duplicates, so it cannot be re-hashed reproducibly. `bytea` is half the size of hex. The algorithm itself is pending 1.1A / 1.7. |
| Alternatives rejected | Hex text (larger, case ambiguity); no canonical storage (collisions unverifiable); hashing JSONB output. |
| Depends on | E1-DB-021 (was E1-DB-004); 1.1A, OD19 |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner), final database review (PR #7) |

### E1-DB-006 — Unknown solution means NULL solution and content fingerprints

| Field | Content |
| --- | --- |
| Problem | Two missing answers must not compare as equal (fixture QE-010). |
| Decision | `solution_canonical`, `solution_fingerprint` and `content_fingerprint` are NULL together, enforced by CHECK. No sentinel hash for "unknown". |
| Why | 1.1 D02: missing is unknown, never equal to a known answer. |
| Alternatives rejected | Hashing a null sentinel (makes all unknowns equal). |
| Depends on | 1.1 D02, D15, OD12, OD15 |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner), final database review (PR #7) |

### E1-DB-007 — Hybrid relational and validated JSONB storage

| Field | Content |
| --- | --- |
| Problem | Question payloads are heterogeneous; keys, lifecycle and uniqueness need database guarantees. |
| Decision | Relational columns for identity, scope, lifecycle, provenance kind and versions; JSONB for prompt, solution, explanation, metadata and provenance details, validated by Zod per `content_schema_version`. |
| Why | Charter: "relational scopes/lifecycle/constraints and validated JSONB for heterogeneous content". |
| Alternatives rejected | Fully relational (tables per question type); JSONB-first (no FKs or uniqueness, unreviewed drift). |
| Depends on | Charter architecture |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner), final database review (PR #7) |

### E1-DB-008 — READ COMMITTED, the unique index as arbiter, per-entry row lock

| Field | Content |
| --- | --- |
| Problem | Concurrent admissions and edits must yield exactly one authoritative row and a dense revision history. |
| Decision | Keep READ COMMITTED. Admission uses `INSERT … ON CONFLICT (bank_id, policy_version, prompt_fingerprint) DO NOTHING RETURNING`, with the loser reading the winner. Edits lock the entry `FOR UPDATE` and check the expected `revision_no`. Registry updates that can collide run in a savepoint. Writers take a shared transaction-level advisory lock as a policy gate; cut-over takes it exclusively (`FOR SHARE` on the policy row would need an `UPDATE` grant the application must not have). |
| Why | The unique index already serializes the race; Open edX uses its unique key the same way. Avoids SERIALIZABLE retry loops. |
| Alternatives rejected | SERIALIZABLE; advisory locks for uniqueness (the policy gate is their only use); target-less `ON CONFLICT DO NOTHING` (swallows unrelated unique violations). |
| Depends on | E1-DB-003; 00.1.3 isolation decision |
| Status | SUPERSEDED by E1-DB-017, 2026-12-19 |
| Owner | pending review |

### E1-DB-009 — Immutability through table privileges, not triggers

| Field | Content |
| --- | --- |
| Problem | Revisions and identities must never be changed or deleted by the application. |
| Decision | The migration revokes the 00.1.8 default grants and gives `qe_app` only `SELECT, INSERT` on revisions and identities, plus column-level `UPDATE` on entry lifecycle and pointer and on the registry fingerprint and revision. |
| Why | Uses the existing `qe_owner` / `qe_app` split; enforced by PostgreSQL; visible in schema review. `qe_app` exists only on staging, so the grants run in a block guarded by `pg_roles`; tests create the role first, and a staging check confirms the grants applied. |
| Alternatives rejected | `BEFORE UPDATE/DELETE` triggers (procedural code to maintain, bypassable by the owner anyway); convention only. |
| Depends on | 00.1.8 roles |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner), final database review (PR #7) |

### E1-DB-010 — Archived entries keep their registry row; lifecycle lives on the entry

| Field | Content |
| --- | --- |
| Problem | An archived match must not allow another authoritative row and should offer restore. |
| Decision | Archive and restore change only `question_entry.status` and `archived_at`. The registry row stays. |
| Why | 1.1 D09 and D14 rows 9–10. Restore can then never collide (verified, harness L01). |
| Alternatives rejected | Partial unique index on active entries only (allows a second authoritative row); status duplicated in the registry (two sources of truth). |
| Depends on | E1-DB-003; 1.1 D09, D14, OD04. Refined by E1-DB-016 |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner), final database review (PR #7) |

### E1-DB-011 — 1.1 classification rules stay in the service layer, not in constraints

| Field | Content |
| --- | --- |
| Problem | The 1.1 rules (approved 2026-12-19) will change with later representation versions (1.3 math, 1.9 upgrades), so the schema must not freeze them. (Wording revised by the final review, 2026-12-19: the original problem said the labels were PROPOSED; the decision is unchanged.) |
| Decision | Only the charter's exit gate (one authoritative registration per prompt in scope) is a database constraint. Admitted question types (MCQ-first, OD01), option-order, selection-mode and option-validity rules (D05, D11, D18), outcome precedence (D14 rows 1–10) and restore behaviour live in domain code over the winner snapshot and order-probe matches returned by the store. |
| Why | Rule changes then touch code and tests, not table shape. |
| Alternatives rejected | Encoding D05/D14 in CHECKs or triggers. |
| Depends on | 1.1 D05, D09, D11, D14, D18; OD01, OD04, OD05, OD14 |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner), final database review (PR #7) |

### E1-DB-012 — Hand-written reviewed migrations; TypeORM entities for mapping only

| Field | Content |
| --- | --- |
| Problem | Several required constraints cannot be expressed by TypeORM decorators. |
| Decision | Migrations are hand-written SQL classes listed in `src/database/migrations/index.ts`. Entities map columns only; composite and deferred FKs exist only in migrations. A test checks the catalogue of constraints. |
| Why | 00.1.3 already forbids `synchronize`; generated DDL would drop or mangle deferrable composite FKs and partial indexes. |
| Alternatives rejected | `migration:generate` output; `synchronize`. |
| Depends on | 00.1.3 |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner), final database review (PR #7) |

### E1-DB-013 — Cross-bank reuse by reference to a revision, or by copy with provenance

| Field | Content |
| --- | --- |
| Problem | Questions are reused by assessments and sometimes taken into another bank's ownership. |
| Decision | Future consumers reference `question_revision.id` (pinned) or `question_entry.id` (follow current). Taking a question into another bank creates a new entry whose first revision has `source_kind = 'COPIED'` and `copied_from_revision_id`. |
| Why | Moodle `question_references`, Open edX pinned or unpinned rows and ADR 0011 (no copy-on-write). |
| Alternatives rejected | Shared revisions across banks (breaks bank ownership); copy-on-write. |
| Depends on | E1-DB-001, E1-DB-002 |
| Status | SUPERSEDED by E1-DB-018, 2026-12-19 |
| Owner | pending review |

### E1-DB-014 — Identity-policy upgrades build a parallel registry before cut-over

| Field | Content |
| --- | --- |
| Problem | A new canonicalization can make two previously distinct entries equal. |
| Decision | New policy goes `PROPOSED → BACKFILLING` (writers dual-write; backfill in batches with `ON CONFLICT DO NOTHING`; collisions reported) → `ADMITTING` in one cut-over transaction once every entry has a row and collisions are resolved by owner decision. The same cut-over transaction deletes the old policy's registry rows, because writers stop maintaining them and they would otherwise block edits through the current-revision FK. Old identities stay. During backfill, a content change that collides under the new policy is rejected as `REVIEW`, and backfill batches lock their entries. |
| Why | No silent merges, no failed migration, no silent cross-version comparison (1.1 D08, fixture QE-057). |
| Alternatives rejected | Recomputing fingerprints in place (destroys history); big-bang migration that fails on the first collision. |
| Depends on | E1-DB-003, E1-DB-004 |
| Status | SUPERSEDED by E1-DB-019, 2026-12-19 |
| Owner | pending review |

### E1-DB-015 — Non-unique order probe routes undecidable MCQ order to REVIEW

| Field | Content |
| --- | --- |
| Problem | Policy §6 row 4 sends an unspecified-order permutation (QE-055) and contradictory order declarations (QE-072) to REVIEW. Their prompt fingerprints differ by design, so an exact-key lookup cannot find the stored record, and the candidate was silently CREATED (review F-01, harness R01). |
| Decision | `revision_identity.order_probe` (nullable, 32 bytes) holds, for MCQs, the hash of the canonical prompt with options sorted and `optionOrder` removed. A non-unique partial index `(representation_version, order_probe)` supports an advisory pre-admission lookup restricted to current entries in the bank. The domain returns REVIEW for a match with a different prompt fingerprint unless both sides declare MEANINGFUL. The probe is never unique and never an arbiter. |
| Why | Still a function of one record, so it adds no similarity and cannot break transitivity. It is three index lookups (harness R02). Missing a probe match under a race creates two entries, a missed review rather than a false merge, which the 1.1 policy accepts. |
| Alternatives rejected | Unique probe (would forbid legitimate MEANINGFUL permutations); scanning the bank's MCQs (unbounded); reject UNSPECIFIED order at admission (changes the proposed policy; kept as owner option U14). |
| Depends on | E1-DB-003, E1-DB-011; 1.1 D05, D14 (row 4), OD05, OD11, OD01 (all approved 2026-12-19; U14 closed). OD06's lint needs no probe: QE-069's prompts share a fingerprint |
| Accepted limitation | Recorded with the approval: the probe is advisory, so concurrent order-probe matches can miss manual review (both entries are CREATED, harness X08). They can never cause an incorrect deterministic merge, because only the exact registry key arbitrates. |
| Status | APPROVED 2026-12-19 with the accepted limitation recorded |
| Owner | Divyam Anand (product owner), final database review (PR #7) |

### E1-DB-016 — Archived entries are read-only until restored

| Field | Content |
| --- | --- |
| Problem | The design did not say whether an archived entry can be edited, and the schema allows it (review F-06, harness L02). An edit could change a hidden question's prompt, or move another editor's change into an archived key. |
| Decision | Answer corrections and content changes require `status = 'ACTIVE'`, checked under the entry lock. Otherwise the result is `ENTRY_ARCHIVED`; restore first. Service rule, test DB-B16. |
| Why | Keeps archive a pure visibility state with one transition out (restore), consistent with OFFER_RESTORE being the only path back. |
| Alternatives rejected | Allow edits while archived (surprising, and edits to hidden content escape review); a CHECK or trigger (status lives on the entry, the edit on the revision; cross-table). |
| Depends on | E1-DB-010; 1.1 D09, OD04 |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner), final database review (PR #7) |

### E1-DB-017 — Single-policy 1.8 store: READ COMMITTED, arbiter, entry lock alone

| Field | Content |
| --- | --- |
| Problem | E1-DB-008 put the online policy-upgrade machinery (advisory gate on every write, dual writes, second-policy branches) into every 1.8 write path, before any second policy exists (review F-05). It also kept a redundant create-path savepoint (F-08) and did not warn against locking the entry inside a join (F-09). |
| Decision | 1.8 runs with exactly one ADMITTING policy and no policy gate. READ COMMITTED; admission arbitrated by `INSERT … ON CONFLICT (bank_id, representation_version, prompt_fingerprint) DO NOTHING RETURNING`, with no savepoint; edits lock `question_entry` by id alone, then read the current revision and check the expected `revision_no`; the content-change registry `UPDATE` runs in a savepoint; a losing admission that finds no winner retries once, then returns `BUSY`. `representation_version` (E1-DB-021) stays in every key. |
| Why | Verified on PostgreSQL 18.7: harness C01–C08, A01–A03, G01–G03. Halves the write paths 1.8's TDD must cover without closing the 1.9 upgrade. |
| Alternatives rejected | Keep E1-DB-008 as is (correct, harness G04 and R04, but premature); SERIALIZABLE; advisory locks for uniqueness; target-less `ON CONFLICT`. |
| Depends on | E1-DB-003; 00.1.3 isolation decision |
| Supersedes | E1-DB-008 |
| Refined by | E1-DB-022 (explicit READ COMMITTED; 40P01 and 40001 retried once) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner), final database review (PR #7) |

### E1-DB-018 — Reuse by reference to a revision; cross-bank copy deferred

| Field | Content |
| --- | --- |
| Problem | E1-DB-013 added `source_kind = 'COPIED'` and a `copied_from_revision_id` foreign key for a cross-bank copy feature that no Engine 01 milestone builds (review F-11). A cross-bank FK would also tie one owner's data lifetime to another's. |
| Decision | Future consumers reference `question_revision.id` (pinned) or `question_entry.id` (follow current). The copy column, value and index are removed from the 1.8 schema. A copy feature, when approved, adds them by migration and decides then whether the link is a foreign key or provenance data. |
| Why | No speculative schema. The reference model, the part future engines need, costs nothing now. |
| Alternatives rejected | Keep the column now (unused, and fixes a cross-owner coupling before the tenant model exists); shared revisions across banks (breaks bank ownership). |
| Depends on | E1-DB-001, E1-DB-002 |
| Supersedes | E1-DB-013 |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner), final database review (PR #7) |

### E1-DB-019 — Policy upgrades report collisions and invalid records; no archive resolution

| Field | Content |
| --- | --- |
| Problem | E1-DB-014's procedure offered "archive one" to resolve a collision, which does not free the key (review F-02, harness R03). It hashed records that the new representation makes invalid (F-03, policy row 2). And it fixed an online procedure before 1.9 has requirements (F-05). |
| Decision | Any upgrade builds the new policy's registry beside the old one, never in place. It reports `KEY_COLLISION` and `INVALID_UNDER_NEW_POLICY` (a current revision re-validated under the new representation) and gives neither a row. Cut-over happens only when the report is empty, re-checked inside the cut-over transaction, which also deletes the old policy's registry rows (harness R04). Owner resolutions: edit an entry, keep the old policy, or merge (U5). Archive is not a resolution. Resolutions are ordinary edits, made while the application is writable (an archived side is restored first, E1-DB-016). Online (dual writes, advisory gate) versus offline is owner decision U13. Offline is recommended for the first upgrade: dry-run report and resolve while writable, then freeze writes only for the final backfill and cut-over. |
| Why | No silent merges, no failed migration, no silent cross-version comparison (1.1 D08, QE-057), and every report entry has a resolution that actually clears it. |
| Alternatives rejected | Recompute in place (destroys history); big-bang migration failing on the first collision; archive as resolution (does not free the key). |
| Depends on | E1-DB-003, E1-DB-021 (was E1-DB-004), E1-DB-010; 1.1 D08, D14 (row 2), D18; U5, U6, U13 |
| Supersedes | E1-DB-014 |
| Approval scope | The guarantees above are approved. The upgrade operating procedure (offline or online) stays deferred to U13 at milestone 1.9. |
| Status | APPROVED 2026-12-19 (guarantees only; operating procedure deferred to U13, 1.9) |
| Owner | Divyam Anand (product owner), final database review (PR #7) |

### E1-DB-020 — Authorized bank scope on every port; bank key unique per owner

| Field | Content |
| --- | --- |
| Problem | Repository ports took a bank id or a revision id with no authorized scope, so a revision id from another bank would resolve. `bank_key` was globally unique, leaking bank names across owners (review F-07). |
| Decision | Every read and write port takes a `BankScope` (authorized bank ids, resolved before the call) and joins to `question_entry.bank_id`; a bank outside the scope behaves as missing. `question_bank_key_uq` is `UNIQUE (owner_ref, bank_key)`. No row-level security in Engine 01; RLS keyed through `question_bank` is the future multi-tenant path. |
| Why | Charter: authorization before retrieval and scoped access. Verified: harness S16, S17. |
| Alternatives rejected | Unscoped ports with checks in callers (one missed check leaks content); RLS now (no authorization model yet, U9); a tenant column on every table (speculative). |
| Depends on | E1-DB-002; U9 |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner), final database review (PR #7) |

### E1-DB-021 — One representation version per identity recipe; D08's registry key

| Field | Content |
| --- | --- |
| Problem | Approved 1.1 D08 (E1-EQ-008) names the uniqueness key `(bank_id, representation_version, prompt_fingerprint)`. E1-DB-004 keyed on a separate `policy_version` and left the difference as open question U1. The 1.1 record field `representationVersion` had no column (freeze conflicts C2, C3). |
| Decision | `identity_policy` is keyed by `representation_version`. Any change to normalization rules, canonical serialization or hash algorithm creates a new `representation_version`. `revision_identity` and `question_identity_registry` carry `representation_version` instead of `policy_version`, so the registry key is D08's key exactly. A 1.1 record's `representationVersion` is the version that computed its identity; a candidate declaring a different version than the admitting one is REVIEW (row 3, OD09). Carried over from E1-DB-004 (restated by the final review, unchanged): three independent versions remain, `revision_no` per entry, `content_schema_version` per revision (selects the Zod payload schema) and `representation_version` per identity. At most one `identity_policy` row is `ADMITTING`. |
| Why | Conforms to an approved decision instead of asking to amend it, and removes one of four version numbers. Bumping on any recipe change keeps D08's "never compare across versions silently" true even for a hash change. Verified: harness 44/44 after the rename, D01 confirms the LLD and the tested SQL match. |
| Alternatives rejected | Keep `policy_version` and amend D08 (changes an approved decision for no behavioural gain); keep both columns with `UNIQUE (representation_version)` (two isomorphic identifiers). |
| Depends on | E1-EQ-008 (D08), E1-EQ-028 (OD09), E1-DB-003 |
| Supersedes | E1-DB-004 |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner), final database review (PR #7) |

### E1-DB-022 — Adapter transaction contract: explicit READ COMMITTED; deadlock and serialization failures retried once, then BUSY

| Field | Content |
| --- | --- |
| Problem | E1-DB-017 relies on READ COMMITTED but only inherits it from the database default, and its error mapping treats everything except two named 23505s and 57014 as a defect. Under REPEATABLE READ a losing admission raises 40001 instead of returning no row (final review N-02, harness X12). Two editors swapping prompts can deadlock, and PostgreSQL aborts one with 40P01 (N-01, harness X07 forces it; the harness does not measure how often it happens). Both would surface as 500s for legal concurrent requests. |
| Decision | Every `QuestionIdentityStore` transaction requests `READ COMMITTED` explicitly. On SQLSTATE `40P01` or `40001` the adapter retries the whole transaction once, then returns `BUSY`. `57014` (statement timeout) stays an immediate `BUSY`, as in E1-DB-017: a retry after a 2 s lock wait would likely wait again and hold a pool connection twice as long. Named 23505s keep their E1-DB-017 meaning; any other error stays a defect. |
| Why | Makes the isolation the design depends on part of the code, not an environment default. A swap deadlock cannot be prevented by lock ordering, because each editor must move its own row into a key the other still holds; a retry resolves it, since the survivor's outcome (MATCHED) is already correct. |
| Alternatives rejected | SERIALIZABLE everywhere (retry loops on every write, E1-DB-017); pre-locking the target key with an advisory lock (reintroduces advisory locks for uniqueness); mapping 40P01 to `MATCHED` (the victim's key owner is not yet known). |
| Depends on | E1-DB-017; 00.1.3 isolation decision |
| Refines | E1-DB-017 |
| Approval conditions | (1) One bounded retry budget covers the complete operation: E1-DB-017's lost-winner retry and the 40P01/40001 retries share it (default: at most one retry, two attempts in total). (2) Every retry runs in a fresh transaction and re-reads the state it needs (entry status, current revision, winner); nothing from the failed attempt is reused. (3) A retry repeats no external side effect: none may happen inside or between attempts, and any later one (event, notification) happens once, after the final outcome. Tests: DB-C12, DB-C13, DB-C18. |
| Status | APPROVED 2026-12-19 with conditions |
| Owner | Divyam Anand (product owner), final database review (PR #7) |

### E1-DB-023 — Revision-chain invariants: pointer only moves forward, corrections cannot move the key

| Field | Content |
| --- | --- |
| Problem | The schema accepts a current pointer moved back to an older revision and a revision whose parent is not the previous current one (final review N-03, harness X09, X11). After a backward move, every edit computes `revision_no = current + 1`, collides with an existing number and reports `STALE_REVISION` forever. LLD §9 also listed "ANSWER_CORRECTED keeps the prompt" as a service-only rule. |
| Decision | The adapter sets `current_revision_id` only to the revision it inserted in the same transaction, with `parent_revision_id` = the previous current revision. A revert is a new revision that copies old content. The answer-correction path updates only the registry's `revision_id`, never `prompt_fingerprint`, so `question_identity_registry_identity_fk` rejects a changed prompt at once (harness X10). Invariant query DB-I01 (current = highest `revision_no`; parent of `n` is `n − 1`; one registry row per entry for the admitting version; registry fingerprint = current identity) runs after every 1.8 behaviour and concurrency test and in the 1.9 cut-over runbook. |
| Why | Turns one service rule into a database guard at no cost and makes the remaining two observable. A declarative "pointer is the maximum" needs a trigger or a denormalized column, which E1-DB-009 and E1-DB-011 avoid. |
| Alternatives rejected | Trigger enforcing monotonic pointers (procedural code the design avoids, and `qe_owner` bypasses it); computing the next number from `MAX(revision_no)` (hides the corrupt pointer instead of exposing it); revoking `UPDATE (current_revision_id)` (every edit needs it). |
| Depends on | E1-DB-001, E1-DB-003, E1-DB-009 |
| Refines | E1-DB-001, E1-DB-003 |
| Approval conditions | DB-I01 is mandatory: it runs after every 1.8 behaviour and concurrency test and in the 1.9 cut-over runbook, and a non-empty result fails the suite. Negative regression tests DB-B20 and DB-B21 prove that no adapter operation can move the current revision backwards or create a forked revision history. |
| Status | APPROVED 2026-12-19 with conditions |
| Owner | Divyam Anand (product owner), final database review (PR #7) |

### E1-DB-024 — No persisted duplicate or conflict reports in 1.8 (U3)

| Field | Content |
| --- | --- |
| Problem | HLD U3: should duplicate, conflict and review outcomes be stored for a review queue? |
| Decision | 1.8 adds no report table. Admission and edit outcomes are returned to the caller only. A review queue, if needed, is a later append-only table added by its own decision. |
| Why | No review workflow exists yet; a table now would fix its shape before its requirements. |
| Alternatives rejected | A report table in 1.8 (speculative schema). |
| Depends on | E1-DB-011, E1-DB-017 |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner), final database review (PR #7) |

### E1-DB-025 — `owner_ref` stays opaque; banks created by an operator or a seed (U9)

| Field | Content |
| --- | --- |
| Problem | HLD U9: what `question_bank.owner_ref` refers to, and who creates banks, before an authorization model exists. |
| Decision | `owner_ref` is opaque text. Banks are created by an operator or a seed script; 1.8 adds no bank-management API. `owner_ref` becomes a real reference when the authorization model exists. |
| Why | Keeps E1-DB-020's scope model without inventing tenancy. |
| Alternatives rejected | A tenant table now (speculative); global banks without an owner (blocks E1-DB-020's per-owner keys). |
| Depends on | E1-DB-002, E1-DB-020 |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner), final database review (PR #7) |
