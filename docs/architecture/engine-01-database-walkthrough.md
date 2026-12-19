# Engine 01 database: table-by-table walkthrough

A teaching companion to the [HLD](engine-01-database-hld.md), the [LLD](engine-01-database-lld.md) and the [final review](engine-01-database-final-review.md). It explains the design; it does not change it. Every behaviour cited as "harness Xnn" was observed on PostgreSQL 18.7 ([harness](engine-01-database-verification/README.md)).

The examples use the MCQ-first scope (OD01). QE-007, QE-008 and QE-010 are short-answer pairs in the fixture set. They are shown here as the same pattern in MCQ form, because fixtures are illustrative, not the contract (C14). QE-055 is used as is. Fingerprints are abbreviated (`p:3f1a…` means a 32-byte SHA-256 of a canonical prompt), and UUIDs are shortened.

## 1. The picture

```mermaid
erDiagram
  question_bank ||--o{ question_entry : "owns (bank_id, never changes)"
  question_entry ||--|{ question_revision : "history (entry_id)"
  question_entry ||--|| question_revision : "current_revision_id (deferred FK)"
  question_revision ||--o{ question_revision : "parent_revision_id (same entry)"
  question_revision ||--o{ revision_identity : "one per representation version"
  identity_policy ||--o{ revision_identity : "representation_version"
  identity_policy ||--o{ question_identity_registry : "representation_version"
  question_entry ||--o{ question_identity_registry : "one row per representation version"
  revision_identity ||--o| question_identity_registry : "the claimed fingerprint"

  question_bank {
    uuid id PK
    text owner_ref "UK (owner_ref, bank_key)"
    text bank_key "UK (owner_ref, bank_key)"
    text title
  }
  question_entry {
    uuid id PK
    uuid bank_id FK
    text status "ACTIVE | ARCHIVED"
    uuid current_revision_id FK
    timestamptz archived_at
  }
  question_revision {
    uuid id PK
    uuid entry_id FK
    int revision_no "UK (entry_id, revision_no)"
    uuid parent_revision_id FK
    text change_kind "CREATED | CONTENT_CHANGED | ANSWER_CORRECTED"
    smallint content_schema_version
    jsonb prompt
    jsonb solution "NULL = unknown"
  }
  identity_policy {
    smallint representation_version PK
    text canonicalization
    text hash_algorithm "sha256"
    text state "one ADMITTING"
  }
  revision_identity {
    uuid revision_id PK
    smallint representation_version PK
    text prompt_canonical
    bytea prompt_fingerprint
    bytea order_probe "MCQ, non-unique"
    bytea solution_fingerprint "NULL = unknown"
    bytea content_fingerprint "never unique"
  }
  question_identity_registry {
    uuid bank_id PK
    smallint representation_version PK
    bytea prompt_fingerprint PK
    uuid entry_id FK "UK (entry_id, representation_version)"
    uuid revision_id FK
  }
```

Read it as three layers:

| Layer | Tables | Question it answers |
| --- | --- | --- |
| Who owns it | `question_bank` | Who may see it, and where "the same question twice" is forbidden |
| What it is, over time | `question_entry`, `question_revision` | The stable question, and every version it ever had |
| What it means, deterministically | `identity_policy`, `revision_identity`, `question_identity_registry` | Which recipe fingerprinted it, the fingerprints of each version, and which question currently owns each prompt |

## 2. Table by table

### 2.1 `question_bank`

| Aspect | Explanation |
| --- | --- |
| Why it exists | A bank is the persistence and authorization scope. Uniqueness and every read are per bank (E1-DB-002, E1-DB-020) |
| Invariant it protects | A bank key is unique per owner. Bank names do not leak between owners, and two owners may both call a bank `algebra-basics` |
| Primary key | A surrogate `uuid`. Names change; ids are what entries point at |
| Foreign keys | None yet. `owner_ref` is opaque text until an authorization model exists (U9) |
| Transactions | Created alone. Only `title` is updatable by the application |

Example row:

| id | owner_ref | bank_key | title |
| --- | --- | --- | --- |
| `b-01` | `org-demo` | `algebra-basics` | Algebra basics |

### 2.2 `question_entry`

| Aspect | Explanation |
| --- | --- |
| Why it exists | The question's stable identity: what users, assessments and future engines refer to. It holds no content, only bank, lifecycle and a pointer to the current revision (E1-DB-001) |
| Invariants | An entry is in one bank forever: there is no `UPDATE` grant on `bank_id`. `ARCHIVED` if and only if `archived_at` is set. The current revision belongs to this entry (deferred composite FK) |
| Primary key | A `uuid` that never changes, even when content or answer change |
| Foreign keys | `bank_id → question_bank`. `(id, current_revision_id) → question_revision (entry_id, id)`, deferred because entry and revision 1 are inserted in one transaction and each points at the other. `UNIQUE (id, bank_id)` and `UNIQUE (id, current_revision_id)` exist so that the registry can reference them |
| Transactions | Created together with its first revision, identity and registry row. Every change runs `SELECT … FOR UPDATE` on this row **alone** (C08 shows why not in a join). Archive and restore update only `status` and `archived_at` |

### 2.3 `question_revision`

| Aspect | Explanation |
| --- | --- |
| Why it exists | An immutable snapshot of everything assessable, plus provenance. An assessment that showed revision 1 can show it forever |
| Invariants | Append-only: `qe_app` has `SELECT, INSERT` only. `revision_no` is dense and unique per entry. Revision 1 has no parent and is `CREATED`; later revisions have a parent in the same entry and a `change_reason` |
| Primary key | A `uuid`, so a revision can be referenced directly (pinned reuse, E1-DB-018). `(entry_id, revision_no)` is the human-friendly unique key |
| Foreign keys | `entry_id → question_entry`. `(entry_id, parent_revision_id) → (entry_id, id)`, so a parent can never be in another entry |
| Transactions | Inserted only inside create or edit transactions, under the entry lock. E1-DB-023: the pointer moves only to the revision just inserted, and its parent is the previous current one (harness X09 and X11 show the schema alone would allow otherwise) |

### 2.4 `identity_policy`

| Aspect | Explanation |
| --- | --- |
| Why it exists | Records the exact recipe (normalization rules, canonical serialization, hash) behind every fingerprint, so a recipe change never compares silently across versions (D08) |
| Invariants | Keyed by `representation_version`, the value D08 puts in the uniqueness key (E1-DB-021). At most one row is `ADMITTING` (a partial unique index on a constant) |
| Primary key | `representation_version` itself: it is the natural, stable name of a recipe |
| Foreign keys | Referenced by `revision_identity` and the registry |
| Transactions | Operator-only (`qe_owner`). In 1.8 there is exactly one row, `1`, `ADMITTING` |

### 2.5 `revision_identity`

| Aspect | Explanation |
| --- | --- |
| Why it exists | Stores, per revision and per recipe, the canonical text and fingerprints: prompt, order probe, solution, content. Storing the canonical text lets a fingerprint match be verified byte for byte (collision guard) |
| Invariants | Unknown solution: solution text, solution fingerprint and content fingerprint are all NULL together, so two unknown answers never compare equal (QE-010). Fingerprints are exactly 32 bytes. No cross-revision uniqueness, so history never competes |
| Primary key | `(revision_id, representation_version)`: one identity per revision per recipe. A 1.9 upgrade adds rows; it never rewrites them |
| Foreign keys | `revision_id → question_revision`, `representation_version → identity_policy`. `UNIQUE (revision_id, representation_version, prompt_fingerprint)` is the target of the registry's FK, which is what stops a forged fingerprint |
| Transactions | Inserted with its revision; never updated |

### 2.6 `question_identity_registry`

| Aspect | Explanation |
| --- | --- |
| Why it exists | The only place uniqueness is enforced: one current authoritative question per prompt, per bank, per representation version |
| Invariants | PK `(bank_id, representation_version, prompt_fingerprint)` is D08's key exactly (K01). One row per entry per version. The row names the entry's own bank, its **current** revision and that revision's **computed** fingerprint, all checked by FKs |
| Primary key | The uniqueness rule itself. As a plain, non-deferrable PK it can be the `ON CONFLICT` arbiter, which a partial, deferrable or exclusion constraint cannot be |
| Foreign keys | `(entry_id, bank_id) → question_entry (id, bank_id)` (bank cannot drift). `(entry_id, revision_id) → question_entry (id, current_revision_id)`, deferred (only the current revision). `(revision_id, representation_version, prompt_fingerprint) → revision_identity` (no forged fingerprint) |
| Transactions | Inserted at admission with `ON CONFLICT (pk) DO NOTHING RETURNING`. Updated on every edit, inside a savepoint. Never deleted by the application; archive leaves it alone |

## 3. Worked examples

### 3.1 Creating a question

Candidate, MCQ form of the QE-008 pattern:

```json
{ "type": "MCQ", "body": "What is 2 + 3?", "selectionMode": "SINGLE",
  "options": [{"id": "a", "text": "4"}, {"id": "b", "text": "5"}, {"id": "c", "text": "6"}],
  "optionOrder": "MEANINGFUL" }
solution: { "correctOptionIds": ["a"] }   // a mistake: 2 + 3 is option b
```

Before `BEGIN`, the domain validates it, canonicalizes it and computes `p:3f1a…` (prompt), `o:77c2…` (order probe), `s:9b0e…` (solution) and `c:e41d…` (content). One transaction then writes four rows:

| Table | Row |
| --- | --- |
| `question_entry` | `id=e-01, bank_id=b-01, status=ACTIVE, current_revision_id=r-01` |
| `question_revision` | `id=r-01, entry_id=e-01, revision_no=1, parent=NULL, change_kind=CREATED, solution={"correctOptionIds":["a"]}` |
| `revision_identity` | `(r-01, 1)`: `prompt_fingerprint=p:3f1a…, order_probe=o:77c2…, solution_fingerprint=s:9b0e…, content_fingerprint=c:e41d…` |
| `question_identity_registry` | `(b-01, 1, p:3f1a…) → entry e-01, revision r-01` |

The entry is inserted before its revision exists, and the deferred FK accepts that because it is checked at `COMMIT` (S01).

### 3.2 Duplicate submissions

| Situation | What happens | Outcome |
| --- | --- | --- |
| Same prompt and key submitted again later | The preview read finds `(b-01, 1, p:3f1a…)` → e-01, ACTIVE, same `s:9b0e…` | `DUPLICATE` (row 10), pointing at e-01; nothing written |
| Two users submit it at the same instant | Both insert their entry, revision and identity. Both try the registry row; the second **waits** on the first's uncommitted key. The first commits; the second's `DO NOTHING` returns no row, it reads e-01 in a new statement, rolls back and is classified | One `CREATED`, one `DUPLICATE` (C01). If the first rolls back instead, the second is `CREATED` (C02). 20 at once: one entry (X15) |
| The client's response was lost and it retries | The retry meets its own committed entry | `DUPLICATE` pointing at e-01. The response looks the same whether this client or another one created e-01; whether the API needs an idempotency key is a 1.8 API question |
| Same prompt, key "b" while the stored key is "a" (QE-008 pattern) | Same registry key, different solution fingerprint | `ANSWER_CONFLICT` (row 7), nothing written |
| Same prompt, no key (QE-010 pattern) | Solution fingerprint NULL on one side | `INCOMPLETE` (row 8). NULL is never "equal" |
| Same prompt in bank `b-02` | Different key `(b-02, 1, p:3f1a…)`, not looked up | `CREATED` (row 6, silent per OD03) |
| QE-055: same two options, swapped, both `optionOrder: UNSPECIFIED` | Different prompt fingerprint (order is kept), same order probe | The probe finds e-01 → `REVIEW` (row 4). If both arrive at the same instant, both are created: a missed review, never a false merge (X08) |

### 3.3 Correcting an answer

The key was entered as "a" in 3.1 and should be "b". The editor sends the new key with `expectedRevisionNo = 1`.

| Step | SQL effect |
| --- | --- |
| Lock | `SELECT id FROM question_entry WHERE id = 'e-01' FOR UPDATE` |
| Check | `status = ACTIVE` (else `ENTRY_ARCHIVED`); current `revision_no = 1` (else `STALE_REVISION`); prompt fingerprint unchanged (else reject) |
| Write | Revision `r-02` (`revision_no=2`, `parent=r-01`, `ANSWER_CORRECTED`, reason); identity `(r-02, 1)` with the **same** `p:3f1a…` and a new `s:…` |
| Move | `question_entry.current_revision_id = r-02`; registry `revision_id = r-02` (only that column, so a changed prompt would fail the identity FK, X10) |
| Commit | Deferred FKs confirm that the registry names the current revision |

Revision `r-01` is untouched, byte for byte, and anything that recorded `r-01` still shows the old key. An admission of the corrected content racing this edit waits for it and is then classified against `r-02` as `DUPLICATE` (X06).

### 3.4 Changing the prompt

Same as 3.3, with `CONTENT_CHANGED` and a new prompt `p:51d0…`. The registry update `(b-01, 1, p:3f1a…) → (b-01, 1, p:51d0…)` runs inside `SAVEPOINT move`:

| Case | Result |
| --- | --- |
| `p:51d0…` is free | `REVISED`. `p:3f1a…` is free again for a new question (C05) |
| Another entry owns `p:51d0…` | 23505 on `question_identity_registry_pk` → roll back to the savepoint, read the owner, roll back everything → `MATCHED`, classified (C04). No revision is written |
| Two editors swap prompts at the same moment | They can deadlock; PostgreSQL aborts one with 40P01. The adapter retries once, and the retry then sees the other side's key → `MATCHED`, or `BUSY` (E1-DB-022, X07) |
| A second editor still holds `expectedRevisionNo = 1` | They wait on the entry lock, then see `revision_no = 2` → `STALE_REVISION` (C06) |

### 3.5 Archiving and restoring (QE-007 pattern)

| Step | Entry e-01 | Registry `(b-01, 1, p:3f1a…)` |
| --- | --- | --- |
| Archive | `status=ARCHIVED, archived_at=now()` | Unchanged: still e-01 |
| Someone submits the same prompt and key | — | Finds e-01, ARCHIVED, same solution → `OFFER_RESTORE` (row 9), no second row (L01) |
| Same prompt, different key | — | `ANSWER_CONFLICT`: it outranks the archive (row 7) |
| Edit while archived | `ENTRY_ARCHIVED`, also when the archive commits while the edit waits (X02) | Unchanged |
| Restore | `status=ACTIVE, archived_at=NULL` where `status=ARCHIVED` | Unchanged, so restore cannot collide. A second concurrent restore updates 0 rows → `WRONG_STATE` (X04) |

## 4. Which operations need transactions

| Operation | Transaction | Lock or arbiter | Isolation |
| --- | --- | --- | --- |
| Duplicate preview, reads | None | — | Any. The result is advisory |
| Create | Yes: 4 inserts | Registry PK through `ON CONFLICT` | READ COMMITTED, requested explicitly. Under REPEATABLE READ the loser gets 40001 (X12) |
| Correct answer, change content | Yes: 2 inserts, 2 updates | Entry `FOR UPDATE` + expected `revision_no`; savepoint around the registry move | READ COMMITTED |
| Archive, restore | Yes: 1 update | Entry `FOR UPDATE` + a `WHERE status = …` guard | READ COMMITTED |
| Policy upgrade | 1.9 (U13) | — | — |

Errors: 23505 on the registry PK → `MATCHED`; 23505 on `question_revision_no_uq` → `STALE_REVISION`; 40P01 or 40001 → retry once, then `BUSY` (E1-DB-022); 57014 → `BUSY` at once; anything else is a defect.

## 5. Transaction sequences

### 5.1 Two concurrent admissions of the same prompt

```mermaid
sequenceDiagram
  autonumber
  participant A as Admission A
  participant B as Admission B
  participant DB as PostgreSQL
  A->>DB: BEGIN; INSERT entry, revision 1, identity
  B->>DB: BEGIN; INSERT entry, revision 1, identity
  A->>DB: INSERT registry (b-01,1,p:3f1a) ON CONFLICT DO NOTHING RETURNING → 1 row
  B->>DB: INSERT registry (b-01,1,p:3f1a) ON CONFLICT DO NOTHING
  Note over B,DB: B waits on A's uncommitted key
  A->>DB: COMMIT (deferred FKs pass) → CREATED
  DB-->>B: 0 rows (no error)
  B->>DB: SELECT winner by key (new statement sees A)
  B->>DB: ROLLBACK
  Note over B: classify → DUPLICATE, ANSWER_CONFLICT, INCOMPLETE or OFFER_RESTORE. If no winner is found (it moved, X01), retry once, then BUSY
```

### 5.2 Content change with a collision

```mermaid
sequenceDiagram
  autonumber
  participant E as Editor of e-02
  participant DB as PostgreSQL
  E->>DB: BEGIN ISOLATION LEVEL READ COMMITTED
  E->>DB: SELECT id FROM question_entry WHERE id='e-02' FOR UPDATE
  E->>DB: read status and current revision_no (ACTIVE, 1 = expected)
  E->>DB: INSERT revision 2 + identity; UPDATE entry pointer
  E->>DB: SAVEPOINT move
  E->>DB: UPDATE registry SET prompt_fingerprint=p:3f1a, revision_id=r-2 WHERE entry_id='e-02'
  DB-->>E: 23505 question_identity_registry_pk (e-01 owns p:3f1a)
  E->>DB: ROLLBACK TO SAVEPOINT move; SELECT owner of p:3f1a
  E->>DB: ROLLBACK
  Note over E: MATCHED → classified. No revision written
```

### 5.3 Archive racing an edit

```mermaid
sequenceDiagram
  autonumber
  participant L as Lifecycle (archive)
  participant E as Editor
  participant DB as PostgreSQL
  L->>DB: BEGIN; SELECT entry FOR UPDATE
  L->>DB: UPDATE status='ARCHIVED' WHERE status='ACTIVE'
  E->>DB: BEGIN; SELECT entry FOR UPDATE
  Note over E,DB: waits on L's row lock
  L->>DB: COMMIT
  DB-->>E: lock granted
  E->>DB: read status → ARCHIVED
  E->>DB: ROLLBACK → ENTRY_ARCHIVED (X02)
```

## 6. Things worth remembering

| Lesson | Why |
| --- | --- |
| Put uniqueness on a dedicated table with a plain key | Only a plain unique key can arbitrate `ON CONFLICT`, and history stays out of the way |
| Key on the prompt, never the content | Keying on content would admit two questions with the same prompt and different answers, which is the conflict the system must report |
| Lock the parent row alone, then read | Under READ COMMITTED, a locking join is re-evaluated against the updated row, and it can return nothing (C08) |
| Pin the isolation level in code | The arbiter's "return no row" behaviour exists only under READ COMMITTED (X12) |
| Expect deadlocks wherever two transactions can exchange keys, and retry them | A swap cannot be ordered away (X07) |
| Let foreign keys enforce what the service promises, where it costs nothing | A revision-only registry update makes "a correction keeps the prompt" a database guarantee (X10) |
