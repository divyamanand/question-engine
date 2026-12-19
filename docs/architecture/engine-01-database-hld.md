# Engine 01 — Question identity database: high-level design

Status: **APPROVED** by the product owner (Divyam Anand), 2026-12-19, through the [final review](engine-01-database-final-review.md#10-owner-ruling); previously PROPOSED for master architecture review, 2026-12-19; revised by the [independent review](engine-01-database-review.md) the same day (findings F-01..F-11, 44/44 disposable-database checks) and by the [final review](engine-01-database-final-review.md) (N-01..N-08, 61/61 checks). Branch `design/01-question-database`, base `0cfa4fd`. Documentation only: no entity, migration, endpoint or database change exists or is authorized by this document (DG-002). Table definitions, sequences, TypeORM mapping and the test plan are in [engine-01-database-lld.md](engine-01-database-lld.md). Every decision below is a node in the Decision Graph, [docs/decisions/engine-01-database.md](../decisions/engine-01-database.md).

References such as `1.1 D14` cite the **owner-approved** 1.1 equivalence policy, its ADR (D01–D19) and rulings OD01–OD24 at commit `325adcb` (PR #2, approved 2026-12-19 by Divyam Anand). "Row n" is a row of the policy §6 admission table. The 1.1 decisions are mirrored as `E1-EQ-0xx` nodes in [the Decision Graph](../decisions/engine-01-equivalence.md).

Inputs read: [product charter](../product-charter.md), the approved [1.1 equivalence policy](../engine-01/1.1-equivalence-policy.md), its [reconciliation with 1.1A](../engine-01/1.1-reconciliation.md) and 97 approved fixture pairs (`325adcb`, dataset sha256 `10a199a9…26ab`), the [1.1A feasibility report](../research/engine-01-open-source-feasibility.md) (`3733010`), [00.1.3 database](../phase-00/00.1.3-database.md), [00.1.8 staging roles](../phase-00/00.1.8-staging.md), `src/database/*`.

## 1. Goal and scope

Design the smallest PostgreSQL model that:

- gives every question a stable identity that never changes, even when its content or answer does;
- keeps every revision immutable, so an assessment that used revision 3 can always show revision 3;
- enforces "one authoritative question per deterministic prompt identity per bank" in the database, under concurrency, without letting history or archived questions break that rule;
- records which identity policy produced every fingerprint, so the policy can change without silent cross-version comparison;
- leaves clean seams for Engines 02–07 without creating their tables.

Out of scope: semantic similarity, embeddings, curriculum, generation, assessments, learners, authorization model, HTTP API, and any physical schema.

## 2. Assumptions that depend on pending work

The 1.1 policy, all 97 pairs, D01–D19 and OD01–OD24 were approved by the owner on 2026-12-19, each by its ★ option. The assumptions below now rest on those rulings; the E1-DB nodes built on them are still PROPOSED. The design keeps rule changes in service code, not table structure, except where noted. Mapping of every ruling: [review, §5](engine-01-database-review.md#5-database-decisions-and-the-approved-11-rulings).

| ID | Assumption | Depends on | If it changes |
| --- | --- | --- | --- |
| A1 | MCQ (SINGLE/MULTIPLE) is the only admitted `question_type` at first | 1.1 OD01 | Zod schemas only; the column has a format check, not a type list |
| A2 | Prompt identity covers type, body, `selectionMode`, options, `optionOrder`, assessment constraints, stimulus and tree structure; excludes the answer | 1.1 D01, D11 | Canonicalization code only |
| A3 | Solution identity is the answer key plus any assessable rubric (scoring rule, accepted answers); explanations are excluded; missing solution is unknown | 1.1 D02, D15, OD07, OD15 | Canonicalization code; "key only" (OD15) would just drop rubric fields from the projection |
| A4 | Bank is scope, never content identity; equal prompts in another bank are created silently | 1.1 D03, D14 row 6, OD03 | An OD03 "report" ruling adds a cross-bank index and report path, behind authorization (U4) |
| A5 | Option IDs, order, selection mode, option-validity rules and the positional-reference lint are domain validation; MULTIPLE has no selection bounds | 1.1 D05, D11, D18, OD06, OD14, OD22 | Domain code only |
| A6 | Admission precedence is policy §6 rows 1–10: candidate invalid → stored-only invalid → version mismatch → undecidable order → distinct → other bank → conflict → incomplete → restore offer → duplicate | 1.1 D14, OD04 | Domain classifier only (E1-DB-011). Row 4 needs the order probe (E1-DB-015) |
| A7 | An archived match blocks a new authoritative row, and an archived entry is read-only until restored | 1.1 D09, OD04 | If reversed, archive would delete the registry row: a `DELETE` grant plus a migration of existing rows |
| A8 | Representation version starts at 1; no silent cross-version comparison; a mismatch is REVIEW. The registry key is D08's `(bank_id, representation_version, prompt_fingerprint)` | 1.1 D08, OD09 | E1-DB-021 |
| A9 | Canonical form is RFC 8785 JSON text hashed with SHA-256 | 1.1A D-7, 1.7 | New `identity_policy` row; tables unchanged |
| A10 | Math syntax is not canonicalized in v1: different notations are DISTINCT | 1.1 D04, OD16, OD21 | New representation version at 1.3 |
| A11 | Authorization happens before any repository call, and every port takes the authorized bank scope | Charter, E1-DB-020 | `owner_ref` becomes a real FK when the model exists (U9) |
| A12 | Text rules (`bodyKind` required on new stems, NBSP/ZWSP kept, ill-formed UTF-16 rejected as ILL_FORMED_TEXT) affect validation and canonicalization only | 1.1 D12, OD02, OD08, OD17, OD24 | Domain code only |

## 3. What established systems do

Two read-only research passes read primary sources: schemas, source code and specifications. Rows marked UNVERIFIED were not confirmed in a primary source.

| Concern | Moodle 4.x / 5.x | Open edX Learning Core | QTI 3.0 | MediaWiki / Git | Adopted here |
| --- | --- | --- | --- | --- | --- |
| Stable identity | `question_bank_entries.id`; `idnumber` unique per category | `PublishableEntity` (int PK, immutable `uuid`, mutable `entity_ref`) | Item `identifier`, locally unique only | `page_id` survives edits and renames | `question_entry.id` (uuid); external IDs go in provenance, never as identity |
| Revision | Each save inserts `question` + `question_versions` row | Append-only `PublishableEntityVersion`, "created once and never updated" | **No revision model**; `correctResponse` lives inside the item | Append-only `revision` with `rev_parent_id`; Git commits with parents | Append-only `question_revision` with `parent_revision_id` |
| Revision number race | Duplicate version numbers occurred; fixed years later with `nextversion` and a unique index plus a repair step (MDL-86798, MDL-85640) | `UNIQUE (entity, version_num)` used deliberately to turn edit races into errors | — | — | `UNIQUE (entry_id, revision_no)` from day one, plus a row lock |
| Current pointer | None stored; "latest" computed with `MAX(version)` at query time | Separate 1:1 `Draft` and `Published` tables | — | `page_latest` FK to current revision | `question_entry.current_revision_id`, FK-checked |
| Historical reference | `question_attempts.questionid` points at the exact version | Version rows protected by `RESTRICT`; container rows pin a version or NULL for latest | `assessmentItemRef` by identifier and href | Revisions retained; suppression hides, never deletes | Future engines reference `question_revision.id`; nothing deletes revisions |
| Delete / archive | Hide if in use, else hard delete | Pointer set to NULL | — | `rev_deleted` flags | Status on the entry; rows never deleted |
| Bank scope | Category → context; 5.x `mod_qbank` (detail UNVERIFIED) | `LearningPackage` | Exchange package only | Namespace | `question_bank`; uniqueness scoped to bank |
| Reuse elsewhere | `question_references` with NULL = always latest, or a pinned version | Pinned or unpinned rows; ADR 0011 rejects copy-on-write and copies with provenance links | Same item referenced many times | — | Reference a revision (pinned) or entry (follow current); cross-bank copy deferred until a milestone needs it (E1-DB-018) |
| Content hashing | None; `stamp` is random | BLAKE2b for media dedup only, per package; algorithm must not change in place | — | `content_sha1`; Git hashes type and size with content | SHA-256 of canonical text, with the policy recorded next to every hash |
| Content-based uniqueness | None | None | None | None | **New**: the identity registry (§7). No studied system enforces deterministic content uniqueness, so this part has no precedent to copy |

Sources: Moodle `lib/db/install.xml`, `question/classes/versions.php`, `mod/quiz/classes/question/bank/qbank_helper.php`, `lib/questionlib.php` (github.com/moodle/moodle, branches `MOODLE_405_STABLE` and `main`); Open edX `openedx/openedx-core` `src/openedx_content/applets/*` and ADR 0011; QTI 3.0 ASI information model and implementation guide (imsglobal.org); MediaWiki `page`, `revision`, `slots`, `content` table manuals; Git Internals, Git Objects; PostgreSQL 18 `INSERT`, `CREATE TABLE`, partial indexes and transaction isolation pages. TAO's revision storage and Open edX learner-state binding are UNVERIFIED.

Lessons that changed the design:

1. Unique revision numbers must exist from the first migration (Moodle's late fix).
2. A stored, constraint-checked current pointer beats computing "latest" (Open edX, MediaWiki).
3. A hash function must never change in place (Open edX `Media`, MediaWiki dropping `rev_sha1`): record the policy next to every fingerprint.
4. PostgreSQL cannot use a deferrable unique constraint or an exclusion constraint as an `ON CONFLICT` arbiter, and partial unique indexes need their predicate repeated exactly in every upsert. A plain unique key on a dedicated table avoids both traps.

## 4. Conceptual model

```mermaid
erDiagram
  BANK ||--o{ QUESTION_ENTRY : "scopes and owns"
  QUESTION_ENTRY ||--|{ REVISION : "immutable history"
  QUESTION_ENTRY ||--|| REVISION : "current"
  REVISION ||--o{ IDENTITY : "fingerprints per policy"
  IDENTITY_POLICY ||--o{ IDENTITY : "how computed"
  QUESTION_ENTRY ||--o{ CURRENT_IDENTITY : "authoritative claim per policy"
  IDENTITY ||--o| CURRENT_IDENTITY : "the claimed fingerprint"
```

Three kinds of identity are kept apart, as the charter requires:

| Identity | Changes when | Example use |
| --- | --- | --- |
| Record identity: `question_entry.id` | Never | "Question X", links from other engines |
| Revision identity: `question_revision.id`, `revision_no` | Every content or answer change | "The exact version shown in assessment A" |
| Deterministic identity: prompt, solution and content fingerprints under policy *p* | Content changes, or a new policy | Duplicate and conflict detection |

## 5. Question bank boundaries (topic 1, E1-DB-002, E1-DB-018, E1-DB-020)

A bank is a persistence and authorization scope: who may see and change a set of questions, and within which set "the same question twice" is forbidden. It is not part of what a question *is*: identical content in two banks has identical fingerprints (1.1 D03), so moving or copying a question never changes its fingerprints.

| Rule | Reason |
| --- | --- |
| An entry belongs to exactly one bank, for life (`bank_id` not updatable) | A moving entry would invalidate the registry and every authorization decision made about it |
| Uniqueness is per bank | Different owners may legitimately hold the same question (1.1 D14 row 6, `SEPARATE_BANK`) |
| Fingerprints exclude the bank | Equal content can be recognized across banks later, under authorization (U4) |
| Reuse within the system is by reference to an entry or a revision, not by copy | One source of truth; corrections are visible to followers |
| Reuse into another bank's ownership is a copy with provenance, **built only when a milestone needs it** (E1-DB-018) | Open edX ADR 0011: no copy-on-write. No Engine 01 milestone copies questions, and a cross-bank foreign key would tie one owner's data lifetime to another's |
| A bank key is unique per owner, not globally | Bank names do not leak across owners, and the key survives a future tenant model (E1-DB-020) |
| Every read and match takes the caller's authorized bank scope; a bank outside it looks missing | Charter: authorization before retrieval. Row-level security keyed through `question_bank` is the future multi-tenant path, not built now |

## 6. Stable question identity and revisions (topics 2–3, E1-DB-001)

`question_entry` is the stable logical question: id, bank, lifecycle status and a pointer to its current revision. Nothing about content lives on it. `question_revision` is an immutable snapshot of everything assessable plus how it came to be:

| Group | Stored as | Identity-relevant |
| --- | --- | --- |
| Prompt (type, body, options, option-order declaration, stimulus, assessment constraints) | `question_type` column + `prompt` JSONB | Yes, prompt fingerprint |
| Solution (answer key and any assessable rubric, 1.1 D15) | `solution` JSONB, NULL = unknown | Yes, solution fingerprint |
| Explanation, if non-assessable | `explanation` JSONB | No (1.1 D02) |
| Descriptive metadata (topic, labels, external difficulty tags) | `metadata` JSONB | No (1.1 D03) |
| Payload schema | `content_schema_version` | No; it selects the Zod schema |
| Provenance | `source_kind`, `source_ref` columns + `provenance` JSONB | No |
| Revision metadata | `revision_no`, `parent_revision_id`, `change_kind`, `change_reason`, `created_by`, `created_at` | No |

An answer correction is a new revision with `change_kind = 'ANSWER_CORRECTED'`, the same prompt fingerprint and a new solution fingerprint. The old revision, and everything that refers to it, is unchanged. Immutability is enforced by table privileges for the application role (E1-DB-009), not by convention.

## 7. Deterministic identities and current uniqueness (topics 4–5)

### 7.1 Stored identities (E1-DB-021, E1-DB-005, E1-DB-006)

`revision_identity` holds, per revision and per identity policy: the canonical prompt text and its fingerprint, an order-insensitive *order probe* for MCQs (E1-DB-015), the canonical solution text and its fingerprint, and the content fingerprint. Canonical text is stored so a fingerprint match can be verified byte for byte (1.1 D08 collision verification) and so fingerprints can be reproduced after a review.

Three version numbers, each answering a different question:

| Version | Answers | Changes when |
| --- | --- | --- |
| `revision_no` | Which edit of this question? | Every content or answer change |
| `content_schema_version` | Which payload shape is this JSON? | The prompt/solution JSON schema evolves |
| `identity_policy.representation_version` | Which complete recipe (normalization rules, canonical serialization, hash) produced this fingerprint? This is the version D08 keys on, and the version a 1.1 record declares as `representationVersion` | Any of those changes (E1-DB-021) |

Unknown solutions have NULL solution and content fingerprints, enforced together by a CHECK, so two unknown answers can never compare as equal (fixture QE-010).

### 7.2 Where uniqueness is enforced

Uniqueness is on the prompt fingerprint, never on the content fingerprint: keyed on content, two entries with the same prompt and different answers would both be admitted, which is exactly the answer conflict the system must report.

| Option | How | Verdict |
| --- | --- | --- |
| **A. Dedicated registry** `question_identity_registry (bank_id, representation_version, prompt_fingerprint)` PK → `entry_id`, `revision_id` | One row per entry per policy for its current revision; updated when content changes | **Chosen (E1-DB-003)** |
| B. Partial unique index on `revision_identity` `WHERE is_current` | Flag the current identity row | Rejected: needs a mutable flag on otherwise immutable rows; two rows must flip in one transaction; every `ON CONFLICT` must repeat the predicate exactly |
| C. Fingerprint columns on `question_entry` with a unique index | Denormalize current fingerprint into the entry | Rejected: one column set per policy; dual policies during upgrades need schema changes |
| D. Exclusion constraint or deferrable unique | Generalized uniqueness | Rejected: neither can be an `ON CONFLICT` arbiter; no benefit for equality |
| E. Application check under SERIALIZABLE | Look, then insert | Rejected: not declarative; retries on 40001; still needs a unique index to be safe |
| F. Advisory lock on hash of (bank, fingerprint) | Serialize in the application | Rejected: duplicates the index, invisible to schema review, easy to bypass |

How the registry meets the requirements:

| Requirement | Mechanism |
| --- | --- |
| Historical revisions must not violate current uniqueness | Only the registry is unique; `revision_identity` is unconstrained across revisions |
| Archived entries | Their registry rows stay (E1-DB-010), so an equal prompt meets the archived entry and gets `OFFER_RESTORE`, and restore can never collide |
| Answer conflicts | Same prompt key → existing row wins; the domain compares solution fingerprints and returns `ANSWER_CONFLICT` |
| Concurrent duplicate admission | `INSERT … ON CONFLICT (bank_id, representation_version, prompt_fingerprint) DO NOTHING`; the second transaction waits for the first and then sees its row |
| Registry cannot drift from content | Composite FKs force the registry row to name the entry's current revision and that revision's computed fingerprint |
| Representation versions coexist | `representation_version` is part of the key, so v1 and v2 registries can both exist during an upgrade |
| Undecidable order (policy row 4) is noticed | A non-unique order probe finds current MCQs with the same options in another order or under another order declaration; the domain returns REVIEW. It is advisory and never an arbiter (E1-DB-015) |

## 8. Storage trade-offs (topic 6, E1-DB-007)

| Concern | Fully relational | JSONB-first | **Hybrid (chosen)** |
| --- | --- | --- | --- |
| Validation | DB types and FKs per field; every question type needs tables | Application only | Relational keys, lifecycle and identity; Zod-validated JSONB payload with `content_schema_version`; DB checks only that it is an object |
| Uniqueness and FKs | Natural | Impossible inside JSON without generated columns | On relational columns, where it matters |
| Indexing | B-tree per column | GIN; weak for exact keys | B-tree on keys; no JSONB index needed in Engine 01 |
| Query performance | Joins across option/stimulus tables for one question | One row read | Two primary-key reads for a current question |
| Migrations | DDL for every payload change | None in DB, but old rows can silently mismatch | DDL only for keys and lifecycle; payload changes are a new schema version with explicit readers |
| Extensibility | New type = new tables | Unbounded, unreviewed | New type = Zod schema + CHECK list entry |
| Canonical identity | Must reassemble | `jsonb` loses key order and duplicates, so it cannot be hashed reproducibly | Canonical forms stored as exact `text` |

## 9. Transaction boundaries (topic 7)

All write paths run at READ COMMITTED (00.1.3), requested explicitly by the adapter (E1-DB-022), and do validation, canonicalization and hashing before `BEGIN`. 1.8 builds a single-policy store (E1-DB-017); the second-policy paths are 1.9. Details and sequence diagrams: LLD §5. Every behaviour in this table was checked against PostgreSQL 18.7 ([harness](engine-01-database-verification/README.md)).

| Operation | Atomic unit | Concurrency control | Writes |
| --- | --- | --- | --- |
| Create | Entry + revision 1 + identity + registry row | Advisory exact-key and order-probe reads first; then the registry PK via `ON CONFLICT DO NOTHING`; the loser reads the winner and rolls back | 4 rows or none |
| Detect duplicate | Single read | None; advisory only | None |
| Report answer conflict | Same read; classifier compares solution fingerprints | None | None (persisting reports is U3) |
| Correct answer | New revision + identity + entry pointer + registry revision | Entry `FOR UPDATE` (alone, not in a join) + ACTIVE + expected `revision_no` | 2 inserts, 2 updates |
| Change content | As above, registry fingerprint also moves | Plus a savepoint around the registry update; a collision rejects the whole change | Same, or none |
| Archive / restore | Entry status only | Entry `FOR UPDATE` | 1 update |
| Policy upgrade (1.9) | Backfill and report, then one cut-over transaction | Offline in a write freeze, or online with an advisory policy gate (U13) | Parallel registry; collision and invalid-record report; no merge |

Future assessment references (Engine 06) will point at `question_revision.id`, so no transaction here ever needs to touch them.

## 10. Future extension boundaries (topic 8)

None of these tables is created in Engine 01. Each future engine attaches by foreign key to an existing immutable or stable key, so the core does not change shape.

| Capability | Engine | Attaches to | Reason |
| --- | --- | --- | --- |
| Semantic relationships between questions | 02 | Pairs of `question_revision.id`, with method and policy version | A relationship judged on one wording may not hold after an edit |
| Embeddings (pgvector, same PostgreSQL) | 02 | `question_revision.id` + model version | Vectors are derived from exact content; recompute per revision |
| Curriculum mappings | 03 | `question_entry.id`, with the revision that was reviewed | Mapping follows the question; evidence pins the revision |
| Question families / templates | 04 | `question_entry.id` membership; generated revisions via `source_kind` | A family groups logical questions, not versions |
| Quality reviews and publication gates | 05 | `question_revision.id` | A review approves exact content |
| Assessment items | 06 | `question_revision.id` (pinned), or `question_entry.id` (follow current) as Moodle and Open edX do | Historical integrity |
| Learner attempts | 07 | `question_revision.id`, `ON DELETE RESTRICT` | An answer is meaningful only against the exact version |

Charter limits stay in force: no MongoDB, no separate vector database, no new infrastructure before the milestone that needs it.

## 11. TypeORM compatibility (topic 9)

TypeORM 1.1.4 maps every table, but several constraints must be hand-written SQL in the migration: deferrable composite FKs, FKs to non-primary unique keys, a partial unique index on a constant, JSONB and length CHECKs, column-level grants, `ON CONFLICT` with an explicit target, row locks and savepoints. Entities stay persistence models; the domain owns its types; repository ports return the winning row and leave classification to the domain. Full mapping and contracts: LLD §6. Migration order: LLD §7.

## 12. Unresolved questions

| ID | Question | Proposed default | Blocks |
| --- | --- | --- | --- |
| U1 | ~~Key on `policy_version` instead of D08's `representation_version`?~~ | Closed: the key is D08's; any recipe change bumps `representation_version` (E1-DB-021) | — |
| U2 | ~~Restore with correction~~ cannot arise: OFFER_RESTORE requires SAME solutions (row 9). The real case is a key fill after INCOMPLETE (OD12) | Key fill is an explicit answer-correction revision (LLD §5.5), never part of admission | 1.8 API |
| U3 | Persist duplicate and conflict reports for a review queue? | **Confirmed 2026-12-19 (E1-DB-024):** no table in 1.8; return results only | Review workflow design |
| U4 | Is cross-bank equal-prompt discovery (`SEPARATE_BANK`) reported, and to whom? | Not reported until authorization exists | Authorization model |
| U5 | Merging two entries after an edit or policy collision | Out of scope; reject and report | Policy upgrades with collisions |
| U6 | Who resolves policy-upgrade collisions, and with which options? | Owner decision per collision before cut-over | First policy v2 |
| U7 | Which role runs backfill and cut-over: `qe_owner` or a dedicated maintenance role? | `qe_owner`, as an operator command | 1.9 |
| U8 | Size limits for prompt, solution and canonical text | Zod limits; a coarse DB CHECK once measured | 1.4 |
| U9 | Bank ownership and authorization: what is `owner_ref`, who creates banks? | **Confirmed 2026-12-19 (E1-DB-025):** opaque text; banks created by an operator or a seed until an authorization model exists | Any multi-tenant use |
| U10 | Do drafts (Engine 04 output) occupy the registry? | No; drafts are a later status that skips the registry | Engine 04 |
| U11 | Canonical serialization and hash (RFC 8785 + SHA-256 proposed) | As proposed | 1.1A, 1.7 |
| U12 | Content-fingerprint construction (domain separation) | Hash of tagged prompt and solution fingerprints | 1.7 |
| U13 | First identity-policy upgrade: offline in a write freeze, or online with dual writes and a policy gate? | Offline for the first upgrade. **Deferred to 1.9 by the owner, 2026-12-19** | 1.9 |
| U14 | ~~Keep the order probe?~~ | Closed: OD05 (REVIEW) and OD11 (keep) require it | — |
| U15 | OD06 lint on a lone candidate with no stored match: REVIEW at admission, or only when an exact match exists (QE-069)? | Only with a match: row 4 is a pair condition and QE-069 is the only fixture | 1.4 contract (lint list) |

## 13. Decisions

| ID | Decision | Status |
| --- | --- | --- |
| E1-DB-001 | Stable question entry with immutable revisions | APPROVED 2026-12-19 |
| E1-DB-002 | Entries belong to one bank; the bank is not part of content identity | APPROVED 2026-12-19 |
| E1-DB-003 | Dedicated current-identity registry for scoped uniqueness | APPROVED 2026-12-19 |
| E1-DB-004 | Separate revision, content-schema and identity-policy versions | SUPERSEDED by E1-DB-021 |
| E1-DB-005 | SHA-256 `bytea` fingerprints plus stored canonical text | APPROVED 2026-12-19 |
| E1-DB-006 | Unknown solution means NULL solution and content fingerprints | APPROVED 2026-12-19 |
| E1-DB-007 | Hybrid relational and validated JSONB storage | APPROVED 2026-12-19 |
| E1-DB-008 | READ COMMITTED, the unique index as arbiter, per-entry row lock | SUPERSEDED by E1-DB-017 |
| E1-DB-009 | Immutability through table privileges, not triggers | APPROVED 2026-12-19 |
| E1-DB-010 | Archived entries keep their registry row; lifecycle lives on the entry | APPROVED 2026-12-19 |
| E1-DB-011 | 1.1 classification rules stay in the service layer, not in constraints | APPROVED 2026-12-19 |
| E1-DB-012 | Hand-written reviewed migrations; TypeORM entities for mapping only | APPROVED 2026-12-19 |
| E1-DB-013 | Cross-bank reuse by reference to a revision, or by copy with provenance | SUPERSEDED by E1-DB-018 |
| E1-DB-014 | Identity-policy upgrades build a parallel registry before cut-over | SUPERSEDED by E1-DB-019 |
| E1-DB-015 | Non-unique order probe routes undecidable MCQ order to REVIEW | APPROVED 2026-12-19 |
| E1-DB-016 | Archived entries are read-only until restored | APPROVED 2026-12-19 |
| E1-DB-017 | Single-policy 1.8 store: READ COMMITTED, arbiter, entry lock alone | APPROVED 2026-12-19 |
| E1-DB-018 | Reuse by reference to a revision; cross-bank copy deferred | APPROVED 2026-12-19 |
| E1-DB-019 | Policy upgrades report collisions and invalid records; no archive resolution | APPROVED 2026-12-19 (guarantees) |
| E1-DB-020 | Authorized bank scope on every port; bank key unique per owner | APPROVED 2026-12-19 |
| E1-DB-021 | One representation version per identity recipe; D08's registry key | APPROVED 2026-12-19 |
| E1-DB-022 | Adapter transaction contract: explicit READ COMMITTED; deadlock and serialization failures retried once, then BUSY | APPROVED 2026-12-19 |
| E1-DB-023 | Revision-chain invariants: pointer only moves forward, corrections cannot move the key | APPROVED 2026-12-19 |
| E1-DB-024 | No persisted duplicate or conflict reports in 1.8 (U3) | APPROVED 2026-12-19 |
| E1-DB-025 | `owner_ref` stays opaque; banks created by an operator or a seed (U9) | APPROVED 2026-12-19 |
