# Engine 01 — Question identity database: low-level design

Status: PROPOSED for master architecture review, 2026-12-19. Branch `design/01-question-database`, base `0cfa4fd`. This document specifies; it implements nothing. No table, entity or migration exists, and nothing here may be applied to any database before 1.8 is approved. The high-level design, research and trade-offs are in [engine-01-database-hld.md](engine-01-database-hld.md). Decisions are nodes `E1-DB-0xx` in [the Decision Graph](../decisions/engine-01-database.md).

References such as `1.1 D07` cite the 1.1 policy and fixtures as of commit `0cfa4fd`. A revision of 1.1 is in progress; renumbered or changed rules must be re-mapped here before approval.

Tags used below:

| Tag | Meaning |
| --- | --- |
| `[1.1 Dnn]` | Rests on a PROPOSED rule of the 1.1 equivalence policy. All 59 fixture labels are still PROPOSED. |
| `[1.1A]` | Rests on the pending library feasibility study (canonicalization, hashing, math). |
| `[OPEN Un]` | An unresolved question listed in HLD §12. |

## 1. Logical ER diagram

```mermaid
erDiagram
  question_bank ||--o{ question_entry : owns
  question_entry ||--|{ question_revision : "has history"
  question_entry ||--|| question_revision : "current_revision_id (deferred FK)"
  question_revision ||--o{ question_revision : "parent_revision_id"
  question_revision |o--o{ question_revision : "copied_from_revision_id"
  question_revision ||--o{ revision_identity : "identity per policy"
  identity_policy ||--o{ revision_identity : computes
  identity_policy ||--o{ question_identity_registry : scopes
  question_entry ||--o{ question_identity_registry : "one row per policy"
  revision_identity ||--o| question_identity_registry : "current fingerprint"

  question_bank {
    uuid id PK
    text bank_key UK
    text owner_ref
  }
  question_entry {
    uuid id PK
    uuid bank_id FK
    text status
    uuid current_revision_id FK
    timestamptz archived_at
  }
  question_revision {
    uuid id PK
    uuid entry_id FK
    int revision_no
    text change_kind
    text question_type
    smallint content_schema_version
    jsonb prompt
    jsonb solution
    jsonb explanation
    jsonb metadata
    text source_kind
    jsonb provenance
  }
  identity_policy {
    smallint policy_version PK
    smallint representation_version
    text canonicalization
    text hash_algorithm
    text state
  }
  revision_identity {
    uuid revision_id PK
    smallint policy_version PK
    text prompt_canonical
    bytea prompt_fingerprint
    text solution_canonical
    bytea solution_fingerprint
    bytea content_fingerprint
  }
  question_identity_registry {
    uuid bank_id PK
    smallint policy_version PK
    bytea prompt_fingerprint PK
    uuid entry_id FK
    uuid revision_id FK
  }
```

The six tables and why each exists:

| Table | Mutability | Purpose |
| --- | --- | --- |
| `question_bank` | Title only | Persistence and authorization scope (E1-DB-002) |
| `question_entry` | Lifecycle and current pointer only | Stable logical question, the thing users and future engines refer to (E1-DB-001) |
| `question_revision` | Append-only | Immutable content, solution and provenance snapshot (E1-DB-001) |
| `identity_policy` | Operator-managed state | Which representation, canonicalization and hash produced a fingerprint (E1-DB-004) |
| `revision_identity` | Append-only | Canonical forms and fingerprints of one revision under one policy (E1-DB-005) |
| `question_identity_registry` | Updated on content change | The only place deterministic uniqueness is enforced: one current authoritative entry per prompt, per bank, per policy (E1-DB-003) |

## 2. Proposed table definitions

This is reviewed PostgreSQL 18 text for the 1.8 migration author, not a migration. Names follow `snake_case`; constraint names are explicit so error mapping can rely on them.

```sql
-- Prerequisite checked by the migration: the database encoding is UTF8 (canonical text is compared byte for byte).

CREATE TABLE question_bank (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  bank_key    text        NOT NULL,
  title       text        NOT NULL,
  owner_ref   text        NOT NULL,                     -- opaque scope owner; authorization model is [OPEN U9]
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT question_bank_key_uq     UNIQUE (bank_key),
  CONSTRAINT question_bank_key_format CHECK (bank_key ~ '^[a-z0-9][a-z0-9._-]{0,99}$')
);

CREATE TABLE identity_policy (
  policy_version         smallint    PRIMARY KEY CHECK (policy_version > 0),
  representation_version smallint    NOT NULL CHECK (representation_version > 0),   -- [1.1 D08]
  canonicalization       text        NOT NULL,          -- e.g. 'qe-canonical-json-1' [1.1A]
  hash_algorithm         text        NOT NULL CHECK (hash_algorithm IN ('sha256')),
  state                  text        NOT NULL CHECK (state IN ('PROPOSED','BACKFILLING','ADMITTING','RETIRED')),
  description            text        NOT NULL,
  created_at             timestamptz NOT NULL DEFAULT now(),
  state_changed_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT identity_policy_tuple_uq UNIQUE (representation_version, canonicalization, hash_algorithm)
);
-- Exactly zero or one policy admits new questions.
CREATE UNIQUE INDEX identity_policy_single_admitting_uq ON identity_policy ((true)) WHERE state = 'ADMITTING';

CREATE TABLE question_entry (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  bank_id             uuid        NOT NULL REFERENCES question_bank (id) ON DELETE RESTRICT,
  status              text        NOT NULL CHECK (status IN ('ACTIVE','ARCHIVED')),
  current_revision_id uuid        NOT NULL,
  created_at          timestamptz NOT NULL DEFAULT now(),
  updated_at          timestamptz NOT NULL DEFAULT now(),
  archived_at         timestamptz,
  CONSTRAINT question_entry_archived_ck CHECK ((status = 'ARCHIVED') = (archived_at IS NOT NULL)),
  CONSTRAINT question_entry_bank_uq     UNIQUE (id, bank_id),              -- target of registry FK
  CONSTRAINT question_entry_current_uq  UNIQUE (id, current_revision_id)   -- target of registry FK
);
CREATE INDEX question_entry_bank_status_ix ON question_entry (bank_id, status);

CREATE TABLE question_revision (
  id                      uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id                uuid        NOT NULL REFERENCES question_entry (id) ON DELETE RESTRICT,
  revision_no             integer     NOT NULL CHECK (revision_no >= 1),
  parent_revision_id      uuid,
  change_kind             text        NOT NULL CHECK (change_kind IN ('CREATED','CONTENT_CHANGED','ANSWER_CORRECTED')),
  question_type           text        NOT NULL CHECK (question_type ~ '^[A-Z][A-Z0-9_]{0,39}$'), -- admitted types: Zod [1.1 MCQ-first]
  content_schema_version  smallint    NOT NULL CHECK (content_schema_version > 0),
  prompt                  jsonb       NOT NULL CHECK (jsonb_typeof(prompt) = 'object'),
  solution                jsonb                CHECK (solution IS NULL OR jsonb_typeof(solution) = 'object'),
  explanation             jsonb                CHECK (explanation IS NULL OR jsonb_typeof(explanation) = 'object'),
  metadata                jsonb       NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(metadata) = 'object'),
  source_kind             text        NOT NULL CHECK (source_kind IN ('AUTHORED','IMPORTED','COPIED')),
  source_ref              text,
  copied_from_revision_id uuid        REFERENCES question_revision (id) ON DELETE RESTRICT,
  provenance              jsonb       NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(provenance) = 'object'),
  change_reason           text,
  created_by              text        NOT NULL,
  created_at              timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT question_revision_no_uq      UNIQUE (entry_id, revision_no),
  CONSTRAINT question_revision_entry_uq   UNIQUE (entry_id, id),
  CONSTRAINT question_revision_parent_fk  FOREIGN KEY (entry_id, parent_revision_id)
                                          REFERENCES question_revision (entry_id, id) ON DELETE RESTRICT,
  CONSTRAINT question_revision_root_ck    CHECK ((revision_no = 1) = (parent_revision_id IS NULL)),
  CONSTRAINT question_revision_created_ck CHECK ((revision_no = 1) = (change_kind = 'CREATED')),
  CONSTRAINT question_revision_copy_ck    CHECK ((source_kind = 'COPIED') = (copied_from_revision_id IS NOT NULL)),
  CONSTRAINT question_revision_reason_ck  CHECK (change_kind = 'CREATED' OR change_reason IS NOT NULL)
);
CREATE INDEX question_revision_copied_from_ix ON question_revision (copied_from_revision_id)
  WHERE copied_from_revision_id IS NOT NULL;

-- Closes the entry -> current revision cycle. Checked at commit, so an entry and its first revision
-- can be inserted first, pointing at the revision id it is about to insert (revision.entry_id -> entry is immediate).
ALTER TABLE question_entry
  ADD CONSTRAINT question_entry_current_fk FOREIGN KEY (id, current_revision_id)
  REFERENCES question_revision (entry_id, id) DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE revision_identity (
  revision_id          uuid        NOT NULL REFERENCES question_revision (id) ON DELETE RESTRICT,
  policy_version       smallint    NOT NULL REFERENCES identity_policy (policy_version) ON DELETE RESTRICT,
  prompt_canonical     text        NOT NULL,
  prompt_fingerprint   bytea       NOT NULL CHECK (octet_length(prompt_fingerprint) = 32),
  solution_canonical   text,
  solution_fingerprint bytea                CHECK (octet_length(solution_fingerprint) = 32),
  content_fingerprint  bytea                CHECK (octet_length(content_fingerprint) = 32),
  computed_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT revision_identity_pk PRIMARY KEY (revision_id, policy_version),
  CONSTRAINT revision_identity_fp_uq UNIQUE (revision_id, policy_version, prompt_fingerprint),
  -- Unknown solution: all three absent together (E1-DB-006, [1.1 D02]).
  CONSTRAINT revision_identity_solution_ck CHECK (
    (solution_canonical IS NULL) = (solution_fingerprint IS NULL)
    AND (solution_fingerprint IS NULL) = (content_fingerprint IS NULL))
);

CREATE TABLE question_identity_registry (
  bank_id            uuid        NOT NULL,
  policy_version     smallint    NOT NULL REFERENCES identity_policy (policy_version) ON DELETE RESTRICT,
  prompt_fingerprint bytea       NOT NULL,
  entry_id           uuid        NOT NULL,
  revision_id        uuid        NOT NULL,
  registered_at      timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT question_identity_registry_pk       PRIMARY KEY (bank_id, policy_version, prompt_fingerprint),
  CONSTRAINT question_identity_registry_entry_uq UNIQUE (entry_id, policy_version),
  CONSTRAINT question_identity_registry_bank_fk  FOREIGN KEY (entry_id, bank_id)
             REFERENCES question_entry (id, bank_id) ON DELETE RESTRICT,
  -- The registry can only name the entry's current revision. Deferred: a content change moves the
  -- entry pointer and the registry row in the same transaction.
  CONSTRAINT question_identity_registry_current_fk FOREIGN KEY (entry_id, revision_id)
             REFERENCES question_entry (id, current_revision_id) DEFERRABLE INITIALLY DEFERRED,
  -- The fingerprint must be the one computed for that revision under that policy.
  CONSTRAINT question_identity_registry_identity_fk FOREIGN KEY (revision_id, policy_version, prompt_fingerprint)
             REFERENCES revision_identity (revision_id, policy_version, prompt_fingerprint) ON DELETE RESTRICT
);
```

### 2.1 What the constraints guarantee, and what they deliberately do not

| Invariant | Enforced by | Layer |
| --- | --- | --- |
| One authoritative entry per (bank, policy, prompt fingerprint), active or archived | `question_identity_registry_pk` | Database |
| One registry row per entry per policy | `question_identity_registry_entry_uq` | Database |
| Registry row is in the entry's own bank | `question_identity_registry_bank_fk` | Database |
| Registry row names the entry's current revision | `question_identity_registry_current_fk` (deferred) | Database |
| Registry fingerprint is the computed one, not a copy that can drift | `question_identity_registry_identity_fk` | Database |
| Historical revisions never compete for uniqueness | Uniqueness exists only on the registry; `revision_identity` has no cross-revision unique index | Database |
| Revision numbers are dense, unique and start at 1 with a parent chain | `question_revision_no_uq`, `_root_ck`, `_parent_fk`; numbering is `current.revision_no + 1` under the entry row lock | Database + service |
| Revisions and identities are never changed or deleted | Privileges (§4) | Database |
| Unknown solution is never equal to anything | `revision_identity_solution_ck` | Database |
| At most one admitting policy | `identity_policy_single_admitting_uq` | Database |
| Every entry has a registry row for the admitting policy | Invariant query in tests and in the upgrade runbook; not declarative (§9) | Service + test |
| `ANSWER_CORRECTED` keeps the prompt fingerprint | Service check before insert | Service |
| Duplicate / conflict / incomplete / restore precedence `[1.1 D07]` | Domain classifier over the winner snapshot | Service (E1-DB-011) |
| Option-order and duplicate-option rules `[1.1 D05]` | Zod and domain validation before the transaction | Service (E1-DB-011) |
| Payload shape per `question_type` and `content_schema_version` | Zod schemas; the DB only checks JSON object type | Service (E1-DB-007) |

### 2.2 Column notes

| Column | Note |
| --- | --- |
| `question_revision.prompt` | Assessable prompt per `[1.1 D01]`: type-specific body, options, option-order declaration, stimulus and assessment constraints. Shape is versioned by `content_schema_version`. |
| `question_revision.solution` | Answer key only `[1.1 open: answer-key-only identity]`; NULL means unknown, never "no answer". |
| `question_revision.explanation` | Non-assessable explanation, excluded from identity `[1.1 D02]`. If 1.1 decides an explanation or rubric is assessable, it moves into `prompt` or `solution` under a new `content_schema_version`. |
| `question_revision.metadata` | Topic, display labels, external difficulty tags. Excluded from identity `[1.1 D03]`. A difficulty *constraint* that changes the task belongs in `prompt`. |
| `question_revision.provenance` | Validated JSON: importer name and version, source file and position, original external IDs, licence note. `source_kind` and `source_ref` are columns because they are filtered on. Generated content (Engine 04) will add a `source_kind` value by migration. |
| `question_revision.created_by` | Opaque actor reference until authorization exists `[OPEN U9]`. |
| `revision_identity.*_canonical` | Exact canonical text that was hashed, stored as `text` rather than `jsonb` because `jsonb` reorders keys and drops duplicates and whitespace, so a hash of its output would not reproduce. Used for collision verification `[1.1 D08]` and for reproducing fingerprints after an algorithm review. |
| `revision_identity.content_fingerprint` | Hash of the prompt and solution fingerprints with domain separation; the exact construction is a 1.7 decision `[1.1A]`. Never part of a unique index: keying on content would admit two entries with equal prompts and different answers, which is the answer conflict `[1.1 D02]` must catch. |
| `bytea` fingerprints | 32 raw bytes, half the size of hex text, with a fixed-length check. Hex encoding happens at the API boundary. |

## 3. Indexes and query paths

| Query | Path | Notes |
| --- | --- | --- |
| Admission arbiter and duplicate lookup | `question_identity_registry_pk` | One index probe; `bank_id` first because every lookup is bank-scoped |
| Registry row of an entry | `question_identity_registry_entry_uq` | Content change and archive |
| Current revision of an entry | `question_entry` PK, then `question_revision` PK | Two primary-key lookups |
| Revision history | `question_revision_no_uq` | Ordered by `revision_no` |
| Entries in a bank by status | `question_entry_bank_status_ix` | Listing; paginate by `(created_at, id)` when needed |
| FK checks on revision deletes | `question_revision_copied_from_ix` and the unique indexes | Deletes are not granted; indexes keep owner-run maintenance fast |
| Cross-bank equal prompt (`SEPARATE_BANK`) | None in Engine 01 | Needs authorization rules first `[OPEN U4]`; would add `(policy_version, prompt_fingerprint)` |

No GIN index on JSONB is proposed: Engine 01 never searches inside payloads. Full-text, trigram and vector indexes are Engine 02 decisions.

## 4. Privileges (immutability)

00.1.8 grants `qe_app` `SELECT, INSERT, UPDATE, DELETE` on every table by default privileges. The 1.8 migration must narrow that per table (E1-DB-009). `qe_app` exists on staging only; local Compose and the test containers do not create it, so the grants run in a guarded block, and the integration tests create `qe_app` before migrating so DB-S14 and DB-S15 exercise them. A CI check on staging (`has_table_privilege`) confirms the block did not silently skip.

```sql
-- Inside: DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'qe_app') THEN ... END IF; END $$;
REVOKE ALL ON question_bank, identity_policy, question_entry, question_revision,
              revision_identity, question_identity_registry FROM qe_app;

GRANT SELECT                           ON identity_policy   TO qe_app;
GRANT SELECT, INSERT                   ON question_bank     TO qe_app;   -- bank management API is [OPEN U9]
GRANT UPDATE (title)                   ON question_bank     TO qe_app;
GRANT SELECT, INSERT                   ON question_entry    TO qe_app;
GRANT UPDATE (status, archived_at, current_revision_id, updated_at) ON question_entry TO qe_app;
GRANT SELECT, INSERT                   ON question_revision TO qe_app;
GRANT SELECT, INSERT                   ON revision_identity TO qe_app;
GRANT SELECT, INSERT                   ON question_identity_registry TO qe_app;
GRANT UPDATE (prompt_fingerprint, revision_id, updated_at) ON question_identity_registry TO qe_app;
```

`bank_id` on an entry and in the registry is therefore never updatable by the application, and no application path can delete history. Policy state changes and retired-registry cleanup run as an operator command under `qe_owner` `[OPEN U7]`. Note that a column-level `UPDATE` grant still lets a statement reference other columns in its `WHERE` clause, which these paths need.

## 5. Transactions and concurrency

### 5.1 Isolation and locking rules (E1-DB-008)

| Rule | Reason |
| --- | --- |
| READ COMMITTED, as set in 00.1.3 | The registry's unique index serializes competing admissions without SERIALIZABLE retry loops |
| Validation, canonicalization and hashing happen before `BEGIN` | Keeps transactions short under the 2 s `statement_timeout`; pure domain code needs no connection |
| Admission inserts the registry row with `INSERT … ON CONFLICT (bank_id, policy_version, prompt_fingerprint) DO NOTHING RETURNING entry_id` | An explicit conflict target. A target-less `DO NOTHING` (TypeORM `orIgnore()`) would also swallow `question_identity_registry_entry_uq` and hide bugs |
| Changes to an existing entry take `SELECT … FROM question_entry WHERE id = $1 FOR UPDATE` and compare an expected `revision_no` | One writer per entry; a stale editor gets `STALE_REVISION` instead of silently branching history |
| A content change that alters the prompt runs its registry `UPDATE` inside a savepoint | `ON CONFLICT` does not apply to `UPDATE`, and an unhandled 23505 aborts the whole transaction |
| Every write transaction starts with `pg_advisory_xact_lock_shared(<policy gate key>)`, then reads the policy states | Policy cut-over takes the same key exclusively, so it waits for in-flight writers and new writers wait for it. `SELECT … FOR SHARE` on `identity_policy` would need an `UPDATE` grant that `qe_app` must not have |
| No other advisory locks | The unique index is the lock for uniqueness; advisory keys there would duplicate it and be invisible to constraint review |
| Error mapping by constraint name | `23505` on `question_identity_registry_pk` → prompt collision; `23505` on `question_revision_no_uq` → stale revision; anything else is a defect |

A transaction waiting on another's uncommitted registry key is bounded by `DB_QUERY_TIMEOUT_MS` (default 2 s). The admission path must map `57014` (query cancelled) to a retryable `BUSY` result rather than a 500.

### 5.2 Outcomes

| Outcome | Writes | Produced by |
| --- | --- | --- |
| `CREATED` | Entry, revision 1, identity, registry row | Create |
| `DUPLICATE`, `ANSWER_CONFLICT`, `INCOMPLETE`, `OFFER_RESTORE` | None | Classifier over the winner, `[1.1 D07]` precedence |
| `REVIEW` | None | Hash collision with different canonical text; incompatible representation `[1.1 D08]`; unresolved math `[1.1A]` |
| `REJECT_INVALID` | None | Validation before the transaction |
| `REVISED` | New revision, identity, moved pointer and registry row | Content change or answer correction |
| `STALE_REVISION`, `BUSY` | None | Concurrency |

Detected duplicates and conflicts are returned, not stored. Whether reports must be persisted for a review queue is `[OPEN U3]`; if they are, they need their own append-only table, added by decision rather than now.

### 5.3 Create a question

```mermaid
sequenceDiagram
  autonumber
  participant S as AdmissionService
  participant D as Domain (pure)
  participant DB as PostgreSQL
  S->>D: validate (Zod + 1.1 rules), canonicalize, fingerprint under admitting policy
  D-->>S: CandidateIdentity or REJECT_INVALID
  S->>DB: BEGIN (READ COMMITTED)
  S->>DB: pg_advisory_xact_lock_shared(gate), SELECT policies WHERE state IN ('ADMITTING','BACKFILLING')
  S->>DB: SELECT registry ⋈ entry ⋈ revision_identity WHERE (bank, policy, prompt_fp)
  alt winner already committed (fast path)
    S->>DB: ROLLBACK
    S->>D: classify(candidate, winnerSnapshot)
  else no winner visible
    S->>DB: SAVEPOINT admit
    S->>DB: INSERT question_entry (status ACTIVE, current_revision_id = new id)
    S->>DB: INSERT question_revision (revision_no 1, CREATED)
    S->>DB: INSERT revision_identity
    S->>DB: INSERT registry ... ON CONFLICT (bank_id, policy_version, prompt_fingerprint) DO NOTHING RETURNING entry_id
    Note over DB: if another transaction holds the same key uncommitted, this waits for it
    alt row returned
      S->>DB: COMMIT (deferred FKs checked here)
      S-->>S: CREATED
    else nothing returned (lost the race)
      S->>DB: ROLLBACK TO SAVEPOINT admit, then ROLLBACK
      S->>DB: read winner snapshot (new statement sees the committed winner)
      S->>D: classify(candidate, winnerSnapshot)
    end
  end
  D-->>S: DUPLICATE | ANSWER_CONFLICT | INCOMPLETE | OFFER_RESTORE | REVIEW
```

Classification compares canonical text before trusting a fingerprint match: equal fingerprints with different `prompt_canonical` is a hash collision and returns `REVIEW`, never `DUPLICATE` `[1.1 D08]`.

### 5.4 Detect a duplicate, or report an answer conflict

Read-only, no transaction needed: one registry probe joined to the entry (status) and to the winner's `revision_identity` (canonical forms and solution fingerprint). The classifier then applies `[1.1 D07]`:

| Winner state | Candidate vs winner solution | Outcome `[1.1 D07]` |
| --- | --- | --- |
| Any | Both known, different | `ANSWER_CONFLICT` (wins over everything below) |
| Any | Either unknown | `INCOMPLETE` |
| `ARCHIVED` | Both known, equal | `OFFER_RESTORE` |
| `ACTIVE` | Both known, equal | `DUPLICATE` |

A preview result is advisory. Only the admission transaction's `ON CONFLICT` is authoritative, because another transaction can commit between the preview and the write.

### 5.5 Correct an answer

```mermaid
sequenceDiagram
  autonumber
  participant S as RevisionService
  participant DB as PostgreSQL
  S->>DB: BEGIN, shared policy gate, read policy states
  S->>DB: SELECT entry FOR UPDATE, check expected revision_no
  S->>S: recompute identity, require prompt_fingerprint unchanged, else reject as CONTENT_CHANGED
  S->>DB: INSERT question_revision (n+1, ANSWER_CORRECTED, parent = current, change_reason)
  S->>DB: INSERT revision_identity for every ADMITTING or BACKFILLING policy
  S->>DB: UPDATE question_entry SET current_revision_id, updated_at
  S->>DB: UPDATE registry SET revision_id, updated_at WHERE entry_id AND policy_version
  S->>DB: COMMIT
```

The old revision row is untouched. Anything that recorded its `id` (a future assessment item or attempt) still resolves to the exact prompt and key that was used. Whether existing assessments should follow the correction is an assessment decision (Engine 06), made through their own reference mode (HLD §9), not by rewriting history.

### 5.6 Change question content

As §5.5, with two differences: `change_kind = 'CONTENT_CHANGED'`, and the registry update can collide.

```mermaid
sequenceDiagram
  autonumber
  participant S as RevisionService
  participant DB as PostgreSQL
  S->>DB: BEGIN, shared policy gate, entry FOR UPDATE, check expected revision_no
  S->>DB: INSERT revision n+1 and its revision_identity rows
  S->>DB: UPDATE question_entry SET current_revision_id
  S->>DB: SAVEPOINT move
  S->>DB: UPDATE registry SET prompt_fingerprint = new, revision_id = new WHERE entry_id, ADMITTING policy
  opt a BACKFILLING policy exists
    S->>DB: same UPDATE for it if the entry has a row, else INSERT ... ON CONFLICT (pk) DO NOTHING
  end
  alt 23505 on question_identity_registry_pk (either policy)
    S->>DB: ROLLBACK TO SAVEPOINT move, ROLLBACK
    S->>DB: read the entry that owns the new fingerprint
    S-->>S: classify → DUPLICATE / ANSWER_CONFLICT / INCOMPLETE / OFFER_RESTORE (no revision written)
  else updated
    S->>DB: COMMIT
    S-->>S: REVISED
  end
```

A collision under the BACKFILLING policy alone also rejects the change, with outcome `REVIEW`. It cannot be logged and ignored: the entry's old row for that policy would still name the previous revision, and the deferred current-revision FK would fail at commit; `qe_app` has no `DELETE` to drop it. Such an edit is exactly the kind of collision the owner must resolve before cut-over anyway. If the entry had no row for that policy (it collided during backfill), the insert simply leaves it in the collision report.

Rejecting the whole change on collision is the proposed default: the editor learns that the edited question now equals another entry. Merging two entries is out of scope `[OPEN U5]`.

### 5.7 Archive and restore

```mermaid
sequenceDiagram
  autonumber
  participant S as LifecycleService
  participant DB as PostgreSQL
  S->>DB: BEGIN, SELECT entry FOR UPDATE
  alt archive
    S->>DB: UPDATE entry SET status='ARCHIVED', archived_at=now() WHERE status='ACTIVE'
  else restore
    S->>DB: UPDATE entry SET status='ACTIVE', archived_at=NULL WHERE status='ARCHIVED'
  end
  Note over DB: registry row is unchanged in both cases (E1-DB-010)
  S->>DB: COMMIT
```

Because the registry keeps the archived entry's row, nothing can take its prompt while it is archived, so restore can never collide. `OFFER_RESTORE` is only an offer `[1.1 D09]`: accepting it is this restore transaction, optionally followed in the same transaction by an answer correction (§5.5) when the caller's key differs `[OPEN U2]`. Restoring an archived entry that has an answer conflict with the caller (fixture QE-011) is an `ANSWER_CONFLICT`, not a restore `[1.1 D07]`.

### 5.8 Upgrade the identity policy (E1-DB-014)

```mermaid
sequenceDiagram
  autonumber
  participant O as Operator command (qe_owner)
  participant W as Writers (qe_app)
  participant DB as PostgreSQL
  O->>DB: INSERT identity_policy v2 (state PROPOSED)
  O->>DB: exclusive policy gate, then UPDATE v2 SET state='BACKFILLING'
  Note over W,DB: from now on every write also computes v2 identity and v2 registry rows (dual write), v1 still decides outcomes
  loop batches of current revisions, each its own short transaction
    O->>DB: SELECT batch entries FOR UPDATE (so no edit moves current_revision_id mid-batch)
    O->>DB: INSERT revision_identity (v2) ON CONFLICT (revision_id, policy_version) DO NOTHING
    O->>DB: INSERT registry (v2) ON CONFLICT (bank_id, policy_version, prompt_fingerprint) DO NOTHING RETURNING entry_id
    O->>O: entries with no row returned → collision report
  end
  O->>O: verify: every entry has a v2 row, collision report empty or resolved by owner decision
  O->>DB: BEGIN, pg_advisory_xact_lock(gate) waits for in-flight writers
  O->>DB: re-run invariant query for v2 inside the lock, abort if any entry lacks a v2 row
  O->>DB: UPDATE v1 SET state='RETIRED', UPDATE v2 SET state='ADMITTING'
  O->>DB: DELETE registry rows of v1, COMMIT
```

The old policy's registry rows are deleted in the cut-over transaction, not later: the registry FK to the entry's current revision would otherwise block the next edit of every entry, because writers stop maintaining retired-policy rows. Old `revision_identity` rows stay.

Two entries that were distinct under v1 can be equal under v2 (a wider canonicalization). The backfill reports them; it never merges, deletes or fails the migration. Cut-over is blocked until every collision is resolved by an owner decision (archive one, edit one, or keep v1) `[OPEN U6]`. During backfill, a new admission whose v2 key is taken still gets its v1 outcome; its missing v2 row goes into the report. A content change that collides under v2 is rejected as `REVIEW` (§5.6). Historical revisions get v2 identities only if a reader needs them; nothing requires it.

## 6. TypeORM mapping

| Concern | Proposal |
| --- | --- |
| Entities | One `EntitySchema` or decorated class per table in an infrastructure folder (`src/question-bank/persistence/` proposed). Entities are persistence models only; domain types are separate and mapped in the adapter. Register them in `createDataSourceOptions().entities`. |
| Composite keys | `@PrimaryColumn` on each part for `revision_identity` and the registry. |
| Composite and deferred FKs | Declare them only in the migration, in reviewed SQL. Map relations as plain ID columns and load by explicit query, so TypeORM never emits or "fixes" FK DDL. |
| `bytea` | `type: 'bytea'`, TypeScript `Buffer`. Compare with `Buffer.equals`. |
| `jsonb` | `type: 'jsonb'`; parse through Zod on read in the adapter, never trust stored shape blindly. |
| `smallint` / `integer` / `timestamptz` | Explicit column types; `timestamptz` read as `Date`. |
| Migrations | Hand-written classes in `src/database/migrations/`, listed in `index.ts` as 00.1.3 requires. No `synchronize`, no `migration:generate` output committed without review (E1-DB-012). |
| Raw SQL needed | Partial unique index on `(true)`; deferrable composite FKs; FK to a non-PK unique key; CHECKs using `jsonb_typeof` and `octet_length`; column-level `GRANT`/`REVOKE`; `INSERT … ON CONFLICT (cols) DO NOTHING RETURNING`; `SELECT … FOR UPDATE`; `pg_advisory_xact_lock[_shared]` for the policy gate; savepoints. |
| Transactions | Each adapter method that changes data opens `dataSource.transaction(async (manager) => …)` and uses only `manager`. Savepoints through `manager.query('SAVEPOINT …')` or TypeORM's nested `transaction`, chosen in 1.8 after a test proves which TypeORM 1.1.4 emits. |
| Error mapping | Read `driverError.code` and `driverError.constraint` from `QueryFailedError`; map by the constraint names in §2. |
| Schema drift check | An integration test compares `information_schema` / `pg_constraint` against an expected list, because entities do not describe every constraint. |

### 6.1 Repository contracts (domain ports)

These are the shapes the 1.8 tests target. Names are proposals.

```ts
type Fingerprint = Uint8Array; // 32 bytes

interface CandidateIdentity {
  policyVersion: number;
  promptCanonical: string;
  promptFingerprint: Fingerprint;
  solution: { canonical: string; fingerprint: Fingerprint; contentFingerprint: Fingerprint } | null;
}

interface IdentityMatch {
  entryId: string;
  entryStatus: 'ACTIVE' | 'ARCHIVED';
  revisionId: string;
  revisionNo: number;
  identity: CandidateIdentity;
}

type AdmissionResult =
  | { kind: 'CREATED'; entryId: string; revisionId: string }
  | { kind: 'MATCHED'; match: IdentityMatch } // classified by the domain into DUPLICATE, ANSWER_CONFLICT, ...
  | { kind: 'BUSY' };

type RevisionResult =
  | { kind: 'REVISED'; revisionId: string; revisionNo: number }
  | { kind: 'MATCHED'; match: IdentityMatch }
  | { kind: 'STALE_REVISION'; currentRevisionNo: number }
  | { kind: 'NOT_FOUND' }
  | { kind: 'BUSY' };

interface QuestionIdentityStore {
  findMatch(bankId: string, policyVersion: number, promptFingerprint: Fingerprint): Promise<IdentityMatch | null>;
  admit(command: NewQuestion, identities: CandidateIdentity[]): Promise<AdmissionResult>;
  appendRevision(command: RevisionCommand, identities: CandidateIdentity[]): Promise<RevisionResult>;
  setStatus(entryId: string, from: 'ACTIVE' | 'ARCHIVED', to: 'ACTIVE' | 'ARCHIVED'): Promise<'OK' | 'NOT_FOUND' | 'WRONG_STATE'>;
  admittingPolicy(): Promise<IdentityPolicy>;
}

interface QuestionReadStore {
  getEntry(entryId: string): Promise<EntryView | null>;
  getRevision(revisionId: string): Promise<RevisionView | null>;
  listRevisions(entryId: string): Promise<RevisionSummary[]>;
}
```

Every `QuestionIdentityStore` method is one atomic transaction owned by the adapter. Classification stays in the domain: the store returns the winner, never a verdict, so `[1.1 D07]` can change without touching persistence (E1-DB-011).

## 7. Migration plan for 1.8

| Step | Content | Reversible |
| --- | --- | --- |
| 1 | Encoding check; `question_bank`, `identity_policy` with v1 row in state `ADMITTING` (values from 1.7) | `down` drops both |
| 2 | `question_entry`, `question_revision`, deferred cycle FK | `down` drops in reverse order |
| 3 | `revision_identity`, `question_identity_registry` | `down` drops both |
| 4 | Privileges (§4) | `down` restores the 00.1.8 default grants |

All four can be one migration class; they are listed separately for review. Run with `qe_owner` per 00.1.8. `down` is for development and tests only; once real questions exist, rollback is forward-fix (00.1.3 policy).

## 8. Integration and concurrency test plan

All tests run against real PostgreSQL 18.7 through Testcontainers (00.1.5 pattern), with the migration applied and both `qe_owner` and `qe_app` roles created, and the application code connected as `qe_app`. No mocks of the database. IDs are proposals for the 1.8 plan.

### 8.1 Schema and constraint tests

| ID | Case | Expectation |
| --- | --- | --- |
| DB-S01 | Migration up, down, up on an empty database | Clean; constraint list matches the expected catalogue |
| DB-S02 | Two registry rows with the same (bank, policy, fingerprint), different entries | 23505 on `question_identity_registry_pk` |
| DB-S03 | Same fingerprint in two banks | Both accepted `[1.1 D07 SEPARATE_BANK]` |
| DB-S04 | Same fingerprint under policies 1 and 2 | Both accepted |
| DB-S05 | Registry `revision_id` that is not the entry's current revision, at commit | 23503 on `question_identity_registry_current_fk` |
| DB-S06 | Registry fingerprint different from the revision's computed one | 23503 on `question_identity_registry_identity_fk` |
| DB-S07 | Registry `bank_id` differs from the entry's bank | 23503 on `question_identity_registry_bank_fk` |
| DB-S08 | Entry whose current revision belongs to another entry | 23503 at commit |
| DB-S09 | Duplicate `revision_no`; revision 2 without parent; revision 1 with parent | Each rejected by its named constraint |
| DB-S10 | Solution fingerprint without content fingerprint, and the reverse | `revision_identity_solution_ck` |
| DB-S11 | Fingerprint of 31 or 33 bytes | Length check |
| DB-S12 | Two policies in `ADMITTING` | `identity_policy_single_admitting_uq` |
| DB-S13 | `prompt` as a JSON array; `ARCHIVED` without `archived_at` | Rejected |
| DB-S14 | As `qe_app`: `UPDATE` / `DELETE` on `question_revision` and `revision_identity`; update `question_entry.bank_id` | 42501 permission denied |
| DB-S15 | As `qe_app`: `DELETE` on registry, entry, bank | 42501 |

### 8.2 Behaviour tests through the adapter

| ID | Case | Expectation |
| --- | --- | --- |
| DB-B01 | Create a new question | `CREATED`; one entry, revision 1, one identity, one registry row |
| DB-B02 | Create the same prompt and key again | `MATCHED` → `DUPLICATE`; row counts unchanged |
| DB-B03 | Same prompt, different known key (QE-008, QE-035, QE-036) | `ANSWER_CONFLICT`; no writes |
| DB-B04 | Same prompt, one key unknown (QE-009, QE-010, QE-037) | `INCOMPLETE`; no writes |
| DB-B05 | Same prompt and key as an archived entry (QE-007) | `OFFER_RESTORE`; no new entry |
| DB-B06 | Archived match with a conflicting key (QE-011) | `ANSWER_CONFLICT` |
| DB-B07 | Correct an answer | Revision 2 is current; revision 1 still returns its old solution byte for byte; registry fingerprint unchanged |
| DB-B08 | Correct an answer with a changed prompt | Rejected before any write |
| DB-B09 | Change content to a new unique prompt | Old fingerprint is free again; a new question with the old prompt is now `CREATED` |
| DB-B10 | Change content to another entry's prompt | `MATCHED`; no revision written; both entries unchanged |
| DB-B11 | Edit with a stale expected `revision_no` | `STALE_REVISION` |
| DB-B12 | Archive then restore | Registry row identical throughout; restore cannot collide |
| DB-B13 | Equal fingerprint, different canonical text (forced by inserting a crafted identity as `qe_owner`) | `REVIEW`, never `DUPLICATE` |
| DB-B14 | Historical revision equal to another entry's current prompt | No conflict: history does not compete |
| DB-B15 | Prompt shapes from all MCQ fixtures in `pairs.json` | Round-trip through JSONB and Zod without loss of assessable fields |

### 8.3 Concurrency tests

Each uses two separate connections (two `pg` clients, not one pool that could serialize them) and a barrier, so the race is forced rather than hoped for. Transaction A performs its write and stops before `COMMIT`; transaction B issues its write; the test confirms B is blocked by polling `pg_stat_activity` for B's backend with `wait_event_type = 'Lock'`; then A commits or rolls back.

| ID | Case | Expectation |
| --- | --- | --- |
| DB-C01 | Two admissions of the same prompt; A commits | A `CREATED`, B `MATCHED` (`DUPLICATE`); exactly one registry row and one entry |
| DB-C02 | As C01; A rolls back | B `CREATED`; exactly one entry |
| DB-C03 | Two admissions, same prompt, different keys | One `CREATED`, the other `ANSWER_CONFLICT` |
| DB-C04 | Two edits of one entry with the same expected `revision_no` | One `REVISED`, the other `STALE_REVISION`; revisions dense |
| DB-C05 | Content change into fingerprint X racing a new admission of X | Exactly one owner of X; the loser gets `MATCHED` |
| DB-C06 | Archive racing an answer correction on the same entry | Serialized by the row lock; final state consistent with commit order |
| DB-C07 | Admission racing a policy cut-over | Cut-over waits for the admission's shared gate, or the admission waits for cut-over; either way the entry has a row for the new admitting policy afterwards, or cut-over aborts |
| DB-C08 | B blocked longer than `statement_timeout` | `BUSY`; no partial rows; connection reusable |
| DB-C09 | 50 parallel admissions of the same prompt (stress, not a proof) | One entry; 49 `MATCHED` |

### 8.4 Policy upgrade tests

| ID | Case | Expectation |
| --- | --- | --- |
| DB-P01 | Backfill v2 with no new collisions | Every entry has a v2 row; v1 rows unchanged; cut-over succeeds |
| DB-P02 | Two entries distinct under v1, equal under v2 | Both stay; collision reported; cut-over refused |
| DB-P03 | Backfill run twice | Idempotent |
| DB-P04 | Admission during `BACKFILLING` | Dual identity and registry rows; v1 decides the outcome; a v2-only collision leaves no v2 row and appears in the report |
| DB-P06 | Content change during `BACKFILLING` that collides only under v2 | `REVIEW`; no revision written; commit never reaches a 23503 |
| DB-P07 | Edit racing a backfill batch on the same entry | Serialized by the entry lock; the batch identity matches the committed current revision |
| DB-P05 | Invariant query after cut-over | Zero entries without a registry row for the admitting policy |

## 9. Known limits of this design

| Limit | Consequence | Mitigation |
| --- | --- | --- |
| "Every entry has an admitting-policy registry row" is not declarative | A bug could create an entry outside the registry | Created in the same transaction; DB-P05 invariant query in tests and in the cut-over runbook |
| `ANSWER_CORRECTED` keeping the prompt is a service rule | A bug could mislabel a content change | DB-B08; the registry FK still keeps uniqueness correct, only the label would be wrong |
| Cut-over holds the exclusive policy gate while it deletes the old policy's registry rows | All writers wait, and return `BUSY` after `statement_timeout`, for that window | Run in a quiet period; the operator command raises `DB_QUERY_TIMEOUT_MS` for itself (00.1.3), not for the application |
| Waiting writers hold a pool connection | Under a burst of equal prompts, waits consume the default pool of 5 | Short transactions; `BUSY` after `statement_timeout`; measure in DB-C09 before choosing limits |
| JSONB shape is not checked by the database | A bad writer could store an invalid payload | Single adapter writes; Zod on write and read; `content_schema_version` |
| No merge of two entries | Collisions after edits or policy upgrades need a human | Explicit report; merge is `[OPEN U5]` |
