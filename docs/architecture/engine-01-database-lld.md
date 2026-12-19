# Engine 01 — Question identity database: low-level design

Status: **APPROVED** by the product owner (Divyam Anand), 2026-12-19, with the conditions recorded in E1-DB-015, E1-DB-022 and E1-DB-023 ([final review §10](engine-01-database-final-review.md#10-owner-ruling)). Nothing here is implemented before milestone 1.8 (DG-007). Previously PROPOSED for master architecture review, 2026-12-19; revised by the [independent review](engine-01-database-review.md) the same day (findings F-01..F-11) and by the [final review](engine-01-database-final-review.md) (findings N-01..N-08, E1-DB-022 and E1-DB-023; table SQL unchanged). Branch `design/01-question-database`, base `0cfa4fd`. This document specifies; it implements nothing. No table, entity or migration exists, and nothing here may be applied to any database before 1.8 is approved. The high-level design, research and trade-offs are in [engine-01-database-hld.md](engine-01-database-hld.md). Decisions are nodes `E1-DB-0xx` in [the Decision Graph](../decisions/engine-01-database.md).

References such as `1.1 D14` cite the owner-approved 1.1 equivalence policy, its ADR (D01–D19) and rulings OD01–OD24 at commit `325adcb` (PR #2, 97 approved pairs, approved 2026-12-19). Row numbers such as "row 4" are rows of the policy §6 admission table. The key column follows D08 (E1-DB-021).

Tags used below:

| Tag | Meaning |
| --- | --- |
| `[1.1 Dnn]` / `[1.1 ODnn]` | Rests on an owner-approved rule or ruling of the 1.1 policy (all 97 labels approved 2026-12-19). |
| `[1.1A]` | Rests on the pending library feasibility study (canonicalization, hashing, math). |
| `[OPEN Un]` | An unresolved question listed in HLD §12. |

## 1. Logical ER diagram

```mermaid
erDiagram
  question_bank ||--o{ question_entry : owns
  question_entry ||--|{ question_revision : "has history"
  question_entry ||--|| question_revision : "current_revision_id (deferred FK)"
  question_revision ||--o{ question_revision : "parent_revision_id"
  question_revision ||--o{ revision_identity : "identity per policy"
  identity_policy ||--o{ revision_identity : computes
  identity_policy ||--o{ question_identity_registry : scopes
  question_entry ||--o{ question_identity_registry : "one row per policy"
  revision_identity ||--o| question_identity_registry : "current fingerprint"

  question_bank {
    uuid id PK
    text owner_ref "UK (owner_ref, bank_key)"
    text bank_key "UK (owner_ref, bank_key)"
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
    smallint representation_version PK
    text canonicalization
    text hash_algorithm
    text state
  }
  revision_identity {
    uuid revision_id PK
    smallint representation_version PK
    text prompt_canonical
    bytea prompt_fingerprint
    bytea order_probe
    text solution_canonical
    bytea solution_fingerprint
    bytea content_fingerprint
  }
  question_identity_registry {
    uuid bank_id PK
    smallint representation_version PK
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
| `identity_policy` | Operator-managed state | Which representation version (normalization, canonical serialization and hash) produced a fingerprint (E1-DB-021) |
| `revision_identity` | Append-only | Canonical forms and fingerprints of one revision under one policy (E1-DB-005) |
| `question_identity_registry` | Updated on content change | The only place deterministic uniqueness is enforced: one current authoritative entry per prompt, per bank, per policy (E1-DB-003) |

## 2. Proposed table definitions

This is reviewed PostgreSQL 18 text for the 1.8 migration author, not a migration. Names follow `snake_case`; constraint names are explicit so error mapping can rely on them.

```sql
-- Prerequisite checked by the migration: the database encoding is UTF8 (canonical text is compared byte for byte).
-- Verified copy: engine-01-database-verification/schema.sql (keep the two identical).

CREATE TABLE question_bank (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_ref   text        NOT NULL,                     -- opaque scope owner; authorization model is [OPEN U9]
  bank_key    text        NOT NULL,
  title       text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT question_bank_key_uq     UNIQUE (owner_ref, bank_key),
  CONSTRAINT question_bank_key_format CHECK (bank_key ~ '^[a-z0-9][a-z0-9._-]{0,99}$')
);

CREATE TABLE identity_policy (
  representation_version smallint    PRIMARY KEY CHECK (representation_version > 0),   -- [1.1 D08]; any change to normalization, serialization or hash bumps it
  canonicalization       text        NOT NULL,          -- e.g. 'qe-canonical-json-1' [1.1A]
  hash_algorithm         text        NOT NULL CHECK (hash_algorithm IN ('sha256')),
  state                  text        NOT NULL CHECK (state IN ('PROPOSED','BACKFILLING','ADMITTING','RETIRED')),
  description            text        NOT NULL,
  created_at             timestamptz NOT NULL DEFAULT now(),
  state_changed_at       timestamptz NOT NULL DEFAULT now()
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
  question_type           text        NOT NULL CHECK (question_type ~ '^[A-Z][A-Z0-9_]{0,39}$'), -- admitted types: Zod [1.1 OD01]
  content_schema_version  smallint    NOT NULL CHECK (content_schema_version > 0),
  prompt                  jsonb       NOT NULL CHECK (jsonb_typeof(prompt) = 'object'),
  solution                jsonb                CHECK (solution IS NULL OR jsonb_typeof(solution) = 'object'),
  explanation             jsonb                CHECK (explanation IS NULL OR jsonb_typeof(explanation) = 'object'),
  metadata                jsonb       NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(metadata) = 'object'),
  source_kind             text        NOT NULL CHECK (source_kind IN ('AUTHORED','IMPORTED')),
  source_ref              text,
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
  CONSTRAINT question_revision_reason_ck  CHECK (change_kind = 'CREATED' OR change_reason IS NOT NULL)
);

-- Closes the entry -> current revision cycle. Checked at commit, so an entry and its first revision
-- can be inserted first, pointing at the revision id it is about to insert (revision.entry_id -> entry is immediate).
ALTER TABLE question_entry
  ADD CONSTRAINT question_entry_current_fk FOREIGN KEY (id, current_revision_id)
  REFERENCES question_revision (entry_id, id) DEFERRABLE INITIALLY DEFERRED;

CREATE TABLE revision_identity (
  revision_id          uuid        NOT NULL REFERENCES question_revision (id) ON DELETE RESTRICT,
  representation_version smallint    NOT NULL REFERENCES identity_policy (representation_version) ON DELETE RESTRICT,
  prompt_canonical     text        NOT NULL,
  prompt_fingerprint   bytea       NOT NULL CHECK (octet_length(prompt_fingerprint) = 32),
  order_probe          bytea                CHECK (octet_length(order_probe) = 32),
  solution_canonical   text,
  solution_fingerprint bytea                CHECK (octet_length(solution_fingerprint) = 32),
  content_fingerprint  bytea                CHECK (octet_length(content_fingerprint) = 32),
  computed_at          timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT revision_identity_pk PRIMARY KEY (revision_id, representation_version),
  CONSTRAINT revision_identity_fp_uq UNIQUE (revision_id, representation_version, prompt_fingerprint),
  -- Unknown solution: all three absent together (E1-DB-006, [1.1 D02]).
  CONSTRAINT revision_identity_solution_ck CHECK (
    (solution_canonical IS NULL) = (solution_fingerprint IS NULL)
    AND (solution_fingerprint IS NULL) = (content_fingerprint IS NULL))
);
-- Non-unique review probe for policy §6 row 4 (E1-DB-015) [1.1 D05, OD05, OD11]. Never an arbiter.
CREATE INDEX revision_identity_order_probe_ix ON revision_identity (representation_version, order_probe)
  WHERE order_probe IS NOT NULL;

CREATE TABLE question_identity_registry (
  bank_id            uuid        NOT NULL,
  representation_version smallint    NOT NULL REFERENCES identity_policy (representation_version) ON DELETE RESTRICT,
  prompt_fingerprint bytea       NOT NULL,
  entry_id           uuid        NOT NULL,
  revision_id        uuid        NOT NULL,
  registered_at      timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT question_identity_registry_pk       PRIMARY KEY (bank_id, representation_version, prompt_fingerprint),
  CONSTRAINT question_identity_registry_entry_uq UNIQUE (entry_id, representation_version),
  CONSTRAINT question_identity_registry_bank_fk  FOREIGN KEY (entry_id, bank_id)
             REFERENCES question_entry (id, bank_id) ON DELETE RESTRICT,
  -- The registry can only name the entry's current revision. Deferred: a content change moves the
  -- entry pointer and the registry row in the same transaction.
  CONSTRAINT question_identity_registry_current_fk FOREIGN KEY (entry_id, revision_id)
             REFERENCES question_entry (id, current_revision_id) DEFERRABLE INITIALLY DEFERRED,
  -- The fingerprint must be the one computed for that revision under that policy.
  CONSTRAINT question_identity_registry_identity_fk FOREIGN KEY (revision_id, representation_version, prompt_fingerprint)
             REFERENCES revision_identity (revision_id, representation_version, prompt_fingerprint) ON DELETE RESTRICT
);
```

### 2.1 What the constraints guarantee, and what they deliberately do not

| Invariant | Enforced by | Layer |
| --- | --- | --- |
| One authoritative entry per (bank, representation version, prompt fingerprint), active or archived | `question_identity_registry_pk` | Database |
| One registry row per entry per representation version | `question_identity_registry_entry_uq` | Database |
| Registry row is in the entry's own bank | `question_identity_registry_bank_fk` | Database |
| Registry row names the entry's current revision | `question_identity_registry_current_fk` (deferred) | Database |
| Registry fingerprint is the computed one, not a copy that can drift | `question_identity_registry_identity_fk` | Database |
| Historical revisions never compete for uniqueness | Uniqueness exists only on the registry; `revision_identity` has no cross-revision unique index | Database |
| Revision numbers are dense, unique and start at 1 with a parent chain | `question_revision_no_uq`, `_root_ck`, `_parent_fk`; numbering is `current.revision_no + 1` under the entry row lock | Database + service |
| Revisions and identities are never changed or deleted | Privileges (§4) | Database |
| Unknown solution is never equal to anything | `revision_identity_solution_ck` | Database |
| At most one admitting policy | `identity_policy_single_admitting_uq` | Database |
| Every entry has a registry row for the admitting policy | Invariant query in tests and in the upgrade runbook; not declarative (§9) | Service + test |
| `ANSWER_CORRECTED` keeps the prompt fingerprint | Service check before insert, and the correction path updates only the registry's `revision_id`, so `question_identity_registry_identity_fk` rejects a changed fingerprint at once (harness X10, E1-DB-023) | Service + database |
| The current revision is the entry's highest `revision_no`, and every revision's parent is the revision that was current before it | Service rule; invariant query DB-I01 in tests and runbooks. The schema alone accepts a backward pointer and a forked parent (harness X09, X11) | Service + test (E1-DB-023) |
| Admission precedence, policy §6 rows 1–10 `[1.1 D14]` | Domain classifier over the candidate, the exact-key winner and any order-probe matches | Service (E1-DB-011) |
| Undecidable order (row 4) is found, not silently created `[1.1 D05, OD05, OD11]` | `order_probe` lookup before admission; never unique | Service + index (E1-DB-015) |
| Option-order, selection-mode and option-validity rules `[1.1 D05, D11, D18]` | Zod and domain validation before the transaction | Service (E1-DB-011) |
| Only ACTIVE entries are edited | Service check under the entry lock; `ENTRY_ARCHIVED` otherwise | Service (E1-DB-016) |
| Reads and matches stay inside the caller's authorized banks | Every port takes a `BankScope` and joins to `question_entry.bank_id` | Service (E1-DB-020) |
| Payload shape per `question_type` and `content_schema_version` | Zod schemas; the DB only checks JSON object type | Service (E1-DB-007) |

### 2.2 Column notes

| Column | Note |
| --- | --- |
| `question_revision.prompt` | Assessable prompt per `[1.1 D01]`: type-specific body, options, option-order declaration, stimulus and assessment constraints. Shape is versioned by `content_schema_version`. |
| `question_revision.prompt` (fields) | Carries `selectionMode` `[1.1 D11]`, `optionOrder` `[1.1 D05]` and the text `bodyKind` `[1.1 D12]`. They are prompt identity, so they live in the prompt, not in columns. |
| `question_revision.solution` | Answer key plus any assessable rubric (scoring rule, accepted answers) `[1.1 D15, OD07, OD15]`; NULL means unknown, never "no answer". `{}` and `""` are invalid and rejected by Zod `[1.1 §5 EMPTY_SOLUTION]`. |
| `question_revision.explanation` | Free-text, non-assessable explanation, excluded from identity `[1.1 D02, D15]`. |
| `question_revision.metadata` | Topic, display labels, external difficulty tags. Excluded from identity `[1.1 D03]`. A difficulty *constraint* that changes the task belongs in `prompt`. |
| `question_revision.provenance` | Validated JSON: importer name and version, source file and position, original external IDs, licence note. `source_kind` and `source_ref` are columns because they are filtered on. Generated content (Engine 04) and cross-bank copies (E1-DB-018) will add `source_kind` values by migration when those features are approved. |
| `question_revision.created_by` | Opaque actor reference until authorization exists `[OPEN U9]`. |
| `revision_identity.*_canonical` | Exact canonical text that was hashed, stored as `text` rather than `jsonb` because `jsonb` reorders keys and drops duplicates and whitespace, so a hash of its output would not reproduce. Used for collision verification `[1.1 D08]` and for reproducing fingerprints after an algorithm review. |
| `revision_identity.order_probe` | MCQ only: the hash of the canonical prompt with options sorted and `optionOrder` removed, under the same policy. Equal probes with different prompt fingerprints mean "same options, different order or order declaration", which policy row 4 sends to REVIEW unless both sides are MEANINGFUL `[1.1 D05, OD05, OD11]`. NULL for types without options. Never unique (E1-DB-015). |
| `revision_identity.content_fingerprint` | Hash of the prompt and solution fingerprints with domain separation; the exact construction is a 1.7 decision `[1.1A]`. Never part of a unique index: keying on content would admit two entries with equal prompts and different answers, which is the answer conflict `[1.1 D02]` must catch. |
| `bytea` fingerprints | 32 raw bytes, half the size of hex text, with a fixed-length check. Hex encoding happens at the API boundary. |

## 3. Indexes and query paths

| Query | Path | Notes |
| --- | --- | --- |
| Admission arbiter and duplicate lookup | `question_identity_registry_pk` | One index probe; `bank_id` first because every lookup is bank-scoped |
| Registry row of an entry | `question_identity_registry_entry_uq` | Content change and archive |
| Current revision of an entry | `question_entry` PK, then `question_revision` PK | Two primary-key lookups |
| Revision history | `question_revision_no_uq` | Ordered by `revision_no` |
| Order probe (row 4) | `revision_identity_order_probe_ix` → `question_revision` PK → `question_identity_registry_entry_uq`, filtered to the current revision and the bank | Three index lookups (harness R02). History rows can match the index; the registry join keeps current ones only |
| Entries in a bank by status | `question_entry_bank_status_ix` | Listing; paginate by `(created_at, id)` when needed |
| Cross-bank equal prompt (`SEPARATE_BANK`) | None in Engine 01 | Silent while `[1.1 OD03]` is "silent"; a "report" ruling adds `(representation_version, prompt_fingerprint)` on the registry, behind authorization `[OPEN U4]` |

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

### 5.1 Isolation and locking rules (E1-DB-017)

1.8 builds a **single-policy store**: exactly one `identity_policy` row exists and it is `ADMITTING`. Every key still carries `representation_version`, so §5.8 can add a second policy in 1.9 without reshaping a table. The rows marked *1.9* apply only once a second policy exists.

| Rule | Reason |
| --- | --- |
| READ COMMITTED, as set in 00.1.3, **requested explicitly** by every adapter transaction (`dataSource.transaction('READ COMMITTED', …)`) | The registry's unique index serializes competing admissions without SERIALIZABLE retry loops (harness C01–C05). The design depends on it: under REPEATABLE READ a losing `ON CONFLICT DO NOTHING` raises 40001 instead of returning no row (harness X12), so a changed database or role default must not change behaviour (E1-DB-022) |
| Validation, canonicalization and hashing happen before `BEGIN` | Keeps transactions short under the 2 s `statement_timeout`; pure domain code needs no connection |
| Admission inserts the registry row with `INSERT … ON CONFLICT (bank_id, representation_version, prompt_fingerprint) DO NOTHING RETURNING entry_id` | An explicit conflict target. A target-less `DO NOTHING` (TypeORM `orIgnore()`) also swallows `question_identity_registry_entry_uq` and hides bugs (harness A02, A03, T03) |
| Changes to an existing entry first run `SELECT id FROM question_entry WHERE id = $1 FOR UPDATE` **on its own**, then read the current revision and compare the expected `revision_no` | One writer per entry; a stale editor gets `STALE_REVISION`. Locking inside a join to the current revision (`FOR UPDATE OF e`) returns **zero rows** after a concurrent edit, because READ COMMITTED re-checks the join against the new pointer (harness C08) |
| A content change that alters the prompt runs its registry `UPDATE` inside a savepoint | `ON CONFLICT` does not apply to `UPDATE`, and an unhandled 23505 aborts the whole transaction (harness C04). Admission needs no savepoint: a losing `DO NOTHING` raises nothing (harness A01) |
| *1.9:* every write transaction starts with `pg_advisory_xact_lock_shared(<policy gate key>)`, then reads the policy states | Policy cut-over takes the same key exclusively, so it waits for in-flight writers and new writers wait for it (harness G04). `SELECT … FOR SHARE` on `identity_policy` would need an `UPDATE` grant that `qe_app` must not have (harness G02) |
| No other advisory locks | The unique index is the lock for uniqueness; advisory keys there would duplicate it and be invisible to constraint review |
| Retry budget (E1-DB-022, approval condition) | One bounded budget per operation, shared by the lost-winner retry (F-10) and the 40P01/40001 retries: at most one retry, two attempts in total. Each attempt is a fresh transaction that re-reads entry status, current revision and winner; nothing from a failed attempt is reused. No external side effect happens inside or between attempts; any later one happens once, after the final outcome |
| Error mapping by SQLSTATE and constraint name (E1-DB-022) | `23505` on `question_identity_registry_pk` → prompt collision; `23505` on `question_revision_no_uq` → stale revision; `40P01` (deadlock) and `40001` (serialization failure) → retry within the operation's retry budget, then `BUSY`; `57014` (statement timeout) → `BUSY` at once; anything else is a defect. Two editors swapping prompts (X→Y while Y→X) can deadlock, and PostgreSQL then aborts one of them with 40P01 (harness X07). TypeORM exposes `QueryFailedError.driverError.code` / `.constraint` (harness T02) |

A transaction waiting on another's uncommitted registry key, or an editor waiting on the entry lock, is bounded by `DB_QUERY_TIMEOUT_MS` (default 2 s). The adapter maps `57014` (query cancelled) to a retryable `BUSY` result rather than a 500, and the connection is clean after `ROLLBACK` (harness C07, X16).

### 5.2 Outcomes

The store returns facts; the domain applies policy §6 `[1.1 D14]`, first matching row wins.

| Row | Outcome | Writes | Produced by |
| --- | --- | --- | --- |
| 1 | `REJECT_INVALID` | None | Candidate validation before the transaction |
| 2 | `REVIEW` (stored record invalid) | None | The exact-key or probe winner fails validation for its `content_schema_version` when re-read (QE-084) |
| 3 | `REVIEW` (representation version) | None | A candidate that declares a representation version other than the admitting policy's (QE-057) `[1.1 D08, OD09]`. Stored rows never meet across versions: every lookup is inside one `representation_version` |
| 4 | `REVIEW` (undecidable order) | None | An `order_probe` match whose prompt fingerprint differs, unless both sides declare MEANINGFUL (QE-055, QE-072) `[1.1 D05, OD05, OD11]`; or an exact-key match under IMMATERIAL order whose option text matches the positional-reference lint (QE-069) `[1.1 OD06]`. The lint is domain code with a closed, versioned pattern list fixed in the 1.4 contract. Whether it also applies to a lone candidate with no match is `[OPEN U15]` |
| 5 | `CREATED` | Entry, revision 1, identity, registry row | No exact-key winner in the bank, and no row-4 match |
| 6 | `CREATED` | As row 5 | Equal prompt in another bank. Registry scope is the bank, so it is never looked up `[1.1 D03, OD03]` |
| 7–10 | `ANSWER_CONFLICT`, `INCOMPLETE`, `OFFER_RESTORE`, `DUPLICATE` | None | Classifier over the exact-key winner, §5.4 |
| — | `REVIEW` (hash collision) | None | Equal fingerprint, different `prompt_canonical`. An integrity guard for D08's "collision verification", not a §6 row: a SHA-256 collision is not expected to occur `[1.1 D08]` |
| — | `REVISED` | New revision, identity, moved pointer and registry row | Content change or answer correction |
| — | `STALE_REVISION`, `ENTRY_ARCHIVED`, `NOT_FOUND`, `BUSY` | None | Concurrency and lifecycle |

Detected duplicates and conflicts are returned, not stored. Whether reports must be persisted for a review queue is `[OPEN U3]`; if they are, they need their own append-only table, added by decision rather than now.

### 5.3 Create a question

```mermaid
sequenceDiagram
  autonumber
  participant S as AdmissionService
  participant D as Domain (pure)
  participant DB as PostgreSQL
  S->>D: validate (Zod + 1.1 rules), canonicalize, fingerprint and order probe under the admitting policy
  D-->>S: CandidateIdentity or REJECT_INVALID / REVIEW (rows 1, 3)
  S->>DB: read exact-key winner and order-probe matches in the caller's bank (two index probes, no transaction)
  alt a winner or a row-4 match exists
    S->>D: classify(candidate, winner, probeMatches)
    D-->>S: REVIEW | ANSWER_CONFLICT | INCOMPLETE | OFFER_RESTORE | DUPLICATE | proceed
  end
  S->>DB: BEGIN (READ COMMITTED)
  S->>DB: INSERT question_entry (status ACTIVE, current_revision_id = new id)
  S->>DB: INSERT question_revision (revision_no 1, CREATED)
  S->>DB: INSERT revision_identity
  S->>DB: INSERT registry ... ON CONFLICT (bank_id, representation_version, prompt_fingerprint) DO NOTHING RETURNING entry_id
  Note over DB: if another transaction holds the same key uncommitted, this waits for it
  alt row returned
    S->>DB: COMMIT (deferred FKs checked here)
    S-->>S: CREATED
  else nothing returned (lost the race)
    S->>DB: read the winner (a new statement sees the committed winner), then ROLLBACK
    S->>D: classify(candidate, winner)
    Note over S: if the winner moved its prompt in between and no row is found, retry once, then BUSY
  end
```

Classification compares canonical text before trusting a fingerprint match: equal fingerprints with different `prompt_canonical` is a hash collision and returns `REVIEW`, never `DUPLICATE` `[1.1 D08]`.

The probe read is advisory. Two concurrent admissions that are row-4 permutations of each other can both be created, because only exact keys are arbitrated. That is a missed review, never a false merge, which is the failure direction the 1.1 policy accepts ("prevent false merges before maximizing duplicate detection").

### 5.4 Detect a duplicate, or report an answer conflict

Read-only, no transaction needed: one registry probe joined to the entry (status) and to the winner's `revision_identity` (canonical forms and solution fingerprint), plus the order probe. The classifier then applies rows 2, 4 and 7–10 `[1.1 D14]`:

| Winner state | Candidate vs winner solution | Outcome |
| --- | --- | --- |
| Fails validation when re-read | — | `REVIEW` (row 2) |
| Any | Both known, different | `ANSWER_CONFLICT` (row 7; outranks archive status) |
| Any | Either unknown, including stored unknown with a candidate key (QE-090) | `INCOMPLETE` (row 8; never a silent key fill `[1.1 OD12]`; the owner fills the key explicitly through §5.5) |
| `ARCHIVED` | Both known, equal | `OFFER_RESTORE` (row 9) `[1.1 D09, OD04]` |
| `ACTIVE` | Both known, equal | `DUPLICATE` (row 10) |

"Equal" compares `solution_fingerprint`, which covers the key and any assessable rubric `[1.1 D15]`. A preview result is advisory. Only the admission transaction's `ON CONFLICT` is authoritative, because another transaction can commit between the preview and the write.

### 5.5 Correct an answer

```mermaid
sequenceDiagram
  autonumber
  participant S as RevisionService
  participant DB as PostgreSQL
  S->>DB: BEGIN
  S->>DB: SELECT id FROM question_entry WHERE id = $1 FOR UPDATE
  S->>DB: read status and current revision; require ACTIVE (else ENTRY_ARCHIVED) and the expected revision_no (else STALE_REVISION)
  S->>S: recompute identity, require prompt_fingerprint unchanged, else reject as CONTENT_CHANGED
  S->>DB: INSERT question_revision (n+1, ANSWER_CORRECTED, parent = current, change_reason)
  S->>DB: INSERT revision_identity
  S->>DB: UPDATE question_entry SET current_revision_id, updated_at
  S->>DB: UPDATE registry SET revision_id, updated_at WHERE entry_id AND representation_version (never the fingerprint)
  S->>DB: COMMIT
```

The registry update deliberately leaves `prompt_fingerprint` alone: if a bug let a changed prompt through, `question_identity_registry_identity_fk` fails at once with 23503 (harness X10). The old revision row is untouched. Anything that recorded its `id` (a future assessment item or attempt) still resolves to the exact prompt and key that was used. Whether existing assessments should follow the correction is an assessment decision (Engine 06), made through their own reference mode (HLD §10), not by rewriting history. `[1.1 OD12]` ruled that a missing stored key is INCOMPLETE and that a key fill is a separate 1.8 lifecycle action. A key fill is this same path: `change_kind = 'ANSWER_CORRECTED'` with a `change_reason`, from a NULL solution to a known one. No separate `change_kind` value is proposed.

### 5.6 Change question content

As §5.5, with two differences: `change_kind = 'CONTENT_CHANGED'`, and the registry update can collide.

```mermaid
sequenceDiagram
  autonumber
  participant S as RevisionService
  participant DB as PostgreSQL
  S->>DB: BEGIN, entry FOR UPDATE (alone), require ACTIVE and the expected revision_no
  S->>DB: INSERT revision n+1 and its revision_identity
  S->>DB: UPDATE question_entry SET current_revision_id
  S->>DB: SAVEPOINT move
  S->>DB: UPDATE registry SET prompt_fingerprint = new, revision_id = new WHERE entry_id, representation_version
  alt 23505 on question_identity_registry_pk
    S->>DB: ROLLBACK TO SAVEPOINT move, read the entry that owns the new fingerprint, ROLLBACK
    S-->>S: classify → DUPLICATE / ANSWER_CONFLICT / INCOMPLETE / OFFER_RESTORE (no revision written)
  else updated
    S->>DB: COMMIT
    S-->>S: REVISED
  end
```

Rejecting the whole change on collision is the proposed default: the editor learns that the edited question now equals another entry. Merging two entries is out of scope `[OPEN U5]`. The service also runs the order probe for the new prompt first; a row-4 match returns `REVIEW` before any write.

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

Because the registry keeps the archived entry's row, nothing can take its prompt while it is archived, so restore can never collide (harness L01). An archived entry is read-only: §5.5 and §5.6 return `ENTRY_ARCHIVED` until it is restored (E1-DB-016). The schema alone would allow the edit (harness L02), so this is a service rule with test DB-B16. `OFFER_RESTORE` is only an offer `[1.1 D09]`: accepting it is this restore transaction, and nothing else: OFFER_RESTORE implies the caller's key equals the archived one (row 9), so there is no correction to combine with it (HLD U2, closed). Restoring an archived entry that has an answer conflict with the caller (fixture QE-011) is an `ANSWER_CONFLICT`, not a restore `[1.1 D14 row 7]`.

### 5.8 Upgrade the identity policy (1.9, E1-DB-019)

Not built in 1.8. This section fixes what any upgrade must guarantee, so the 1.8 schema does not block it. Whether the upgrade runs online or offline is `[OPEN U13]`.

| Guarantee | How |
| --- | --- |
| No silent merge, no failed migration, no silent cross-version comparison `[1.1 D08]`, QE-057 | New registry rows are built beside the old ones under the new `representation_version`; nothing is recomputed in place |
| Key collisions are reported, never merged | `INSERT … ON CONFLICT (pk) DO NOTHING RETURNING`; entries with no row go to the report as `KEY_COLLISION` |
| Records that become invalid are reported, never hashed | Each current revision is re-validated under the new representation (for example two options that become equal, D18). Failures go to the report as `INVALID_UNDER_NEW_POLICY` and get no row `[1.1 D14 row 2]` |
| Cut-over only when the report is empty | Every entry has a row under the new policy, checked again inside the cut-over transaction |
| Old registry rows do not outlive cut-over | Cut-over deletes them. Writers stop maintaining a retired policy, so a left-over row would fail the next edit at `COMMIT` on `question_identity_registry_current_fk` (harness R04). Old `revision_identity` rows stay |

Owner resolutions for a reported entry `[OPEN U6]`: **edit** one entry so the prompts differ (or fix the invalid record), **keep the old policy**, or **merge** `[OPEN U5]`. Edits are ordinary §5.5/§5.6 writes, so resolution happens while the application is writable. Archiving one side does **not** resolve a key collision: the archived entry keeps its registry row and still needs one under the new policy (harness R03).

| U13 option | Procedure | Cost |
| --- | --- | --- |
| **Offline (recommended for the first upgrade)** | 1. While the application is still writable, run the backfill as a **dry run** that writes nothing and produces the report. 2. Resolve each entry through normal edits (an archived side is restored, edited and archived again, because archived entries are read-only, E1-DB-016). Repeat 1–2 until the report is empty. 3. Freeze writes, run the real backfill, confirm the report is still empty, cut over in one transaction, unfreeze | No dual writes and no policy gate in the application. The freeze lasts only for the final backfill, not for the resolution work |
| Online | Policy goes `PROPOSED → BACKFILLING`. Writers take the shared policy gate (§5.1) and dual-write identities and registry rows for both policies. Backfill runs in batches that lock their entries; a content change that collides only under the new policy is rejected as `REVIEW`. Cut-over takes the gate exclusively, re-checks the invariant, flips states (retire the old policy first, because the single-admitting index is checked row by row), deletes old rows | No downtime. Every write path gains a second-policy branch and tests DB-P04, DB-P06, DB-P07 |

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
| Raw SQL needed | Partial unique index on `(true)`; deferrable composite FKs; FK to a non-PK unique key; CHECKs using `jsonb_typeof` and `octet_length`; column-level `GRANT`/`REVOKE`; `INSERT … ON CONFLICT (cols) DO NOTHING RETURNING`; `SELECT … FOR UPDATE` on the entry alone; savepoints; from 1.9 online upgrades only, `pg_advisory_xact_lock[_shared]` for the policy gate. |
| Transactions | Each adapter method that changes data opens `dataSource.transaction(async (manager) => …)` and uses only `manager`. The content-change savepoint goes through `manager.query('SAVEPOINT move')` / `ROLLBACK TO SAVEPOINT move`, so the adapter controls its name. TypeORM 1.1.4's nested transactions emit `SAVEPOINT typeorm_<n>` (harness T01) and are an equivalent alternative. |
| Error mapping | Read `driverError.code` and `driverError.constraint` from `QueryFailedError` (harness T02); map by the constraint names in §2. Never use `orIgnore()`: it emits a target-less `ON CONFLICT DO NOTHING` (harness T03). |
| Schema drift check | An integration test compares `information_schema` / `pg_constraint` against an expected list, because entities do not describe every constraint. |

### 6.1 Repository contracts (domain ports)

These are the shapes the 1.8 tests target. Names are proposals.

```ts
type Fingerprint = Uint8Array; // 32 bytes

interface CandidateIdentity {
  representationVersion: number; // E1-DB-021: the identity_policy key
  promptCanonical: string;
  promptFingerprint: Fingerprint;
  orderProbe: Fingerprint | null; // MCQ only (E1-DB-015)
  solution: { canonical: string; fingerprint: Fingerprint; contentFingerprint: Fingerprint } | null;
}

interface IdentityMatch {
  entryId: string;
  entryStatus: 'ACTIVE' | 'ARCHIVED';
  revisionId: string;
  revisionNo: number;
  contentSchemaVersion: number; // lets the domain re-validate the stored winner (policy row 2)
  identity: CandidateIdentity;
}

// Bank ids the caller is authorized for, resolved before any repository call (E1-DB-020).
type BankScope = { readonly bankIds: readonly string[] };

type AdmissionResult =
  | { kind: 'CREATED'; entryId: string; revisionId: string }
  | { kind: 'MATCHED'; match: IdentityMatch } // classified by the domain into DUPLICATE, ANSWER_CONFLICT, ...
  | { kind: 'BUSY' };

type RevisionResult =
  | { kind: 'REVISED'; revisionId: string; revisionNo: number }
  | { kind: 'MATCHED'; match: IdentityMatch }
  | { kind: 'STALE_REVISION'; currentRevisionNo: number }
  | { kind: 'ENTRY_ARCHIVED' }
  | { kind: 'NOT_FOUND' }
  | { kind: 'BUSY' };

interface QuestionIdentityStore {
  findMatch(scope: BankScope, bankId: string, representationVersion: number, promptFingerprint: Fingerprint): Promise<IdentityMatch | null>;
  findOrderProbeMatches(scope: BankScope, bankId: string, representationVersion: number, orderProbe: Fingerprint): Promise<IdentityMatch[]>;
  admit(scope: BankScope, command: NewQuestion, identity: CandidateIdentity): Promise<AdmissionResult>;
  appendRevision(scope: BankScope, command: RevisionCommand, identity: CandidateIdentity): Promise<RevisionResult>;
  setStatus(scope: BankScope, entryId: string, from: 'ACTIVE' | 'ARCHIVED', to: 'ACTIVE' | 'ARCHIVED'): Promise<'OK' | 'NOT_FOUND' | 'WRONG_STATE'>;
  admittingPolicy(): Promise<IdentityPolicy>;
}

interface QuestionReadStore {
  getEntry(scope: BankScope, entryId: string): Promise<EntryView | null>;
  getRevision(scope: BankScope, revisionId: string): Promise<RevisionView | null>; // joins to the entry's bank
  listRevisions(scope: BankScope, entryId: string): Promise<RevisionSummary[]>;
}
```

Every `QuestionIdentityStore` method is one atomic transaction owned by the adapter. Classification stays in the domain: the store returns the winner, never a verdict, so `[1.1 D14]` can change without touching persistence (E1-DB-011). A bank outside `scope` behaves exactly like a missing one (`NOT_FOUND` or `null`), so ids from other banks reveal nothing.

## 7. Migration plan for 1.8

| Step | Content | Reversible |
| --- | --- | --- |
| 1 | Encoding check; `question_bank`, `identity_policy` with v1 row in state `ADMITTING` (values from 1.7) | `down` drops both |
| 2 | `question_entry`, `question_revision`, deferred cycle FK | `down` drops in reverse order |
| 3 | `revision_identity`, `question_identity_registry` | `down` drops both |
| 4 | Privileges (§4) | `down` restores the 00.1.8 default grants |
| — | Schema-catalogue test, and the [verification harness](engine-01-database-verification/README.md) checks rewritten as Testcontainers tests | — |

All four can be one migration class; they are listed separately for review. Run with `qe_owner` per 00.1.8. `down` is for development and tests only; once real questions exist, rollback is forward-fix (00.1.3 policy).

## 8. Integration and concurrency test plan

All tests run against real PostgreSQL 18.7 through Testcontainers (00.1.5 pattern), with the migration applied and both `qe_owner` and `qe_app` roles created, and the application code connected as `qe_app`. No mocks of the database. IDs are proposals for the 1.8 plan.

### 8.1 Schema and constraint tests

| ID | Case | Expectation |
| --- | --- | --- |
| DB-S01 | Migration up, down, up on an empty database | Clean; constraint list matches the expected catalogue |
| DB-S02 | Two registry rows with the same (bank, representation version, fingerprint), different entries | 23505 on `question_identity_registry_pk` |
| DB-S03 | Same fingerprint in two banks | Both accepted `[1.1 D14 row 6, SEPARATE_BANK]` |
| DB-S04 | Same fingerprint under representation versions 1 and 2 | Both accepted |
| DB-S17 | Catalogue: registry PK columns in order | Exactly `(bank_id, representation_version, prompt_fingerprint)` (D08); no `policy_version` column; no unique index on content, solution or probe hashes (harness K01) |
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
| DB-S16 | Same `bank_key` twice for one `owner_ref`; then under another owner | 23505 on `question_bank_key_uq`; then accepted |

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
| DB-B15 | Prompt shapes of the 1.4 contract, exercised with the assessable fields of every MCQ fixture in `pairs.json` (the fixture records are illustrative, not the domain contract) | Round-trip through JSONB and Zod without loss of assessable fields |
| DB-B16 | Answer correction or content change of an ARCHIVED entry | `ENTRY_ARCHIVED`; no revision written |
| DB-B17 | UNSPECIFIED-order permutation of a stored MCQ (QE-055); same options with contradictory declarations (QE-072); MEANINGFUL permutation | `REVIEW`, `REVIEW`, `CREATED`; the probe never matches a historical revision |
| DB-B18 | Stored winner that fails validation when re-read (crafted as `qe_owner`, QE-084) | `REVIEW`; the valid candidate is not rejected |
| DB-B19 | Every read and match port called with a scope that excludes the entry's bank | `null` / `NOT_FOUND`, never the row |
| DB-B20 | Negative (E1-DB-023, mandatory): every adapter write operation, driven with stale or older expected revisions, revert requests and archived/restored entries | The current revision never moves to a lower `revision_no`; a revert creates revision `n + 1`; DB-I01 is empty afterwards |
| DB-B21 | Negative (E1-DB-023, mandatory): concurrent and sequential edits of one entry through the adapter | Every revision `n > 1` has parent `n − 1`; no two revisions share a parent; DB-I01 is empty afterwards |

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
| DB-C10 | Edit waiting on the entry lock while another edit commits | Second edit returns `STALE_REVISION`, not `NOT_FOUND` (guards the join pitfall, harness C08) |
| DB-C11 | Content change of an entry from X to Y racing an admission of X | Admission waits, then `CREATED` once the edit commits (harness C05) |
| DB-C12 | Two editors swap prompts (X→Y and Y→X) at the same moment | Each side ends `MATCHED` or `BUSY` (40P01 retried once); never a 500; both keys unchanged (harness X07) |
| DB-C13 | Admission loses the arbiter, then the winner edits its prompt away before the loser reads | One retry, then `CREATED`; if the retry also finds nothing, `BUSY` (harness X01) |
| DB-C14 | Archive commits while an edit waits on the entry lock; and the reverse order | Edit returns `ENTRY_ARCHIVED`; in the reverse order the corrected revision is archived (harness X02, X03) |
| DB-C15 | Two concurrent restores | Second returns `WRONG_STATE` (harness X04) |
| DB-C16 | Answer correction racing a duplicate admission of the corrected content | Admission waits, then `MATCHED` against revision 2, classified `DUPLICATE` (harness X06) |
| DB-C18 | Retry budget (E1-DB-022 condition): force a lost winner and then a deadlock in one operation | At most two attempts in total, each in a fresh transaction that re-reads state; then `BUSY`; no partial rows |
| DB-C17 | Adapter transaction when the role default is REPEATABLE READ | Adapter still runs READ COMMITTED; a lost admission is `MATCHED`, not 40001 (harness X12) |

### 8.3a Invariant query (E1-DB-023)

| ID | Case | Expectation |
| --- | --- | --- |
| DB-I01 | **Mandatory** (E1-DB-023 approval condition): after every behaviour and concurrency test, and in the 1.9 cut-over runbook; a non-empty result fails the suite | Zero rows from: entries whose current revision is not their highest `revision_no`; revisions `n > 1` whose parent is not revision `n − 1` of the same entry; entries without a registry row for the admitting representation version; registry rows whose fingerprint differs from the current revision's identity |

### 8.4 Policy upgrade tests (1.9)

DB-P04, DB-P06 and DB-P07 apply only if `[OPEN U13]` chooses the online upgrade. DB-C07 moves here with them.

| ID | Case | Expectation |
| --- | --- | --- |
| DB-P01 | Backfill v2 with no new collisions | Every entry has a v2 row; v1 rows unchanged; cut-over succeeds |
| DB-P02 | Two entries distinct under v1, equal under v2 | Both stay; collision reported; cut-over refused |
| DB-P03 | Backfill run twice | Idempotent |
| DB-P04 | Admission during `BACKFILLING` | Dual identity and registry rows; v1 decides the outcome; a v2-only collision leaves no v2 row and appears in the report |
| DB-P06 | Content change during `BACKFILLING` that collides only under v2 | `REVIEW`; no revision written; commit never reaches a 23503 |
| DB-P07 | Edit racing a backfill batch on the same entry | Serialized by the entry lock; the batch identity matches the committed current revision |
| DB-P05 | Invariant query after cut-over | Zero entries without a registry row for the admitting policy |
| DB-P08 | Stored record that becomes invalid under v2 (two options canonicalize equal) | Reported as `INVALID_UNDER_NEW_POLICY`; no v2 row; cut-over refused |
| DB-P09 | Archive one side of a v2 key collision | Collision still reported; cut-over still refused (harness R03) |

## 9. Known limits of this design

| Limit | Consequence | Mitigation |
| --- | --- | --- |
| "Every entry has an admitting-policy registry row" is not declarative | A bug could create an entry outside the registry | Created in the same transaction; DB-P05 and DB-I01 invariant queries in tests and in the cut-over runbook |
| `ANSWER_CORRECTED` keeping the prompt is a service rule | A bug could mislabel a content change | DB-B08, and the correction path's registry update names only `revision_id`, so the identity FK rejects a changed prompt (harness X10) |
| "Current is the latest revision" and "parent is the previous current" are not declarative | A bug that moves the pointer back makes every later edit fail on `question_revision_no_uq` and report `STALE_REVISION` forever (harness X11); a forked parent breaks history order (X09) | The adapter sets the pointer only to the revision it just inserted; DB-I01. A revert is a new revision that copies old content |
| Edits take `FOR UPDATE` on the entry | Future tables with an FK to `question_entry(id)` wait for in-flight edits (harness X14) | Short edit transactions; future engines reference `question_revision.id` where history matters (E1-DB-018) |
| A policy upgrade needs a write freeze (offline) or dual writes (online) `[OPEN U13]` | Either downtime for writes, or a second branch on every write path | Decided at 1.9 with the first real v2; the 1.8 schema supports both |
| The order probe is advisory, not arbitrated | Two concurrent row-4 permutations can both be created (harness X08) | **Accepted by the owner, 2026-12-19 (E1-DB-015):** a missed manual review, never an incorrect deterministic merge; the next lookup of either finds the other |
| Waiting writers hold a pool connection | Under a burst of equal prompts, waits consume the default pool of 5 | Short transactions; `BUSY` after `statement_timeout`; measure in DB-C09 before choosing limits |
| JSONB shape is not checked by the database | A bad writer could store an invalid payload | Single adapter writes; Zod on write and read; `content_schema_version` |
| No merge of two entries | Collisions after edits or policy upgrades need a human | Explicit report; merge is `[OPEN U5]` |
