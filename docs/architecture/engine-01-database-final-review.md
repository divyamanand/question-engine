# Engine 01 database architecture: final review for owner approval

Status: REVIEW COMPLETE and **APPROVED** by the product owner (Divyam Anand), 2026-12-19: see [section 10](#10-owner-ruling). Documentation and a disposable-database harness only. No entity, migration, endpoint or live database was created or changed.

| Item | Value |
| --- | --- |
| Branch | `review/01-db-final-approval` |
| Base | `c1806b112afbf8d646ff283c1f39140522e4aaca`, the head of `integration/architecture-freeze` (PR #3). PR #3 is not merged yet: merging it runs the staging `migration:run`, which needs the owner's explicit consent. This branch is based on the head that PR #3 will merge, and its pull request targets `integration/architecture-freeze` until then |
| Reviewed | [HLD](engine-01-database-hld.md), [LLD](engine-01-database-lld.md), [first review](engine-01-database-review.md), [freeze report](integration-freeze-report.md), [E1-DB nodes](../decisions/engine-01-database.md), [governance](../decisions/governance.md), [charter](../product-charter.md), approved [1.1 policy](../engine-01/1.1-equivalence-policy.md) and [owner approval](../engine-01/1.1-owner-approval.md) |
| Verification | [Harness](engine-01-database-verification/README.md) on disposable PostgreSQL 18.7 (pinned digest), Node 24.22.2: the original **44/44 reproduced**, then **61/61** with 17 new checks |
| Teaching material | [Table-by-table walkthrough](engine-01-database-walkthrough.md), with example records, the ER diagram and transaction sequences |

## 1. Verdict

**Ready for owner approval. Ready for milestone 1.8 once approved and once 1.2–1.7 deliver their inputs (section 8).**

The model holds up: a stable entry, append-only revisions, and a dedicated registry whose plain primary key `(bank_id, representation_version, prompt_fingerprint)` is the only uniqueness arbiter. The key is exactly D08's (harness K01), and no superseded `policy_version` design remains in the schema.

The review found no High finding. It found one Medium finding and three Low findings that change behaviour:

| ID | Severity | Problem | Fix |
| --- | --- | --- | --- |
| N-01 | Medium | Two editors swapping prompts can deadlock, and the error mapping turned that into a 500 | Retry once, then `BUSY` (E1-DB-022) |
| N-02 | Low | The arbiter silently depends on READ COMMITTED | The adapter requests READ COMMITTED explicitly (E1-DB-022) |
| N-03 | Low | A buggy backward move of the current pointer locks an entry against edits forever | The pointer only moves forward, checked by an invariant query (E1-DB-023) |
| N-04 | Low | "ANSWER_CORRECTED keeps the prompt" was enforced only by the service | The correction path updates `revision_id` only, so the identity FK rejects a changed prompt (E1-DB-023) |

The rest are naming and governance corrections, made in place. The table SQL is unchanged, so check D01 still proves that the LLD and the tested schema are identical.

## 2. Method

| Step | What was done |
| --- | --- |
| Read | Every mandatory document, and the harness source |
| Reproduce | Ran the unchanged harness on a fresh `postgres:18.7-bookworm@sha256:d619…d3d` container bound to `127.0.0.1`: 44 PASS, 0 FAIL |
| Challenge | Wrote down the failure modes of every write path (concurrency, lifecycle, isolation, chain integrity, scope) and checked each against PostgreSQL behaviour |
| Prove | Turned every suspected gap into a forced check (K01, X01–X16), using the existing rule that a race counts only if `pg_stat_activity` showed the lock wait. Probed two uncertain behaviours first in an uncommitted local script: swap edits (deadlocks occurred) and REPEATABLE READ (40001) |
| Fix | Updated the LLD prose and tests, and the Decision Graph. Added E1-DB-022 and E1-DB-023 as PROPOSED. Corrected naming drift. `schema.sql` and the LLD SQL are untouched |

## 3. Decision-by-decision review

Each table summarises the node and gives this review's view of it. The full wording is in [engine-01-database.md](../decisions/engine-01-database.md).

The following superseded nodes are not up for approval: E1-DB-004 (by 021), E1-DB-008 (by 017), E1-DB-013 (by 018) and E1-DB-014 (by 019). The review checked that each content point of a superseded node survives in its successor. E1-DB-004's split into three versions did not survive, and is now restated in E1-DB-021 (N-06).

### E1-DB-001 — Stable question entry with immutable revisions

| Aspect | Review |
| --- | --- |
| Problem | Corrections must not destroy the version an assessment used, and the question keeps one identity |
| Solution | `question_entry` (stable id, bank, status, current pointer) and append-only `question_revision`, with `UNIQUE (entry_id, revision_no)` and a parent link |
| Alternatives | Update in place plus audit log; copy per edit; computing `MAX(revision_no)` |
| Production trade-offs | Two reads for the current content; a cyclic FK that must be deferred; history grows without bound (acceptable: rows are small, and no delete path exists) |
| Depends on | Charter capability 1; 1.1 D01 |
| Failure scenarios | Concurrent edits (C06: dense history, second edit is `STALE_REVISION`); backward pointer or forked parent (X09, X11: accepted by the schema, so E1-DB-023 is needed) |
| Evidence | S01, S08, S09a/b, C06, X09, X11 |
| Recommendation | **Approve, together with E1-DB-023** |

### E1-DB-002 — Entries belong to one bank; the bank is not part of content identity

| Aspect | Review |
| --- | --- |
| Problem | Banks scope ownership and uniqueness; equal content in two banks must still be recognizable |
| Solution | `bank_id` set once; uniqueness per bank; fingerprints exclude the bank |
| Alternatives | Bank inside the fingerprint; global uniqueness; movable entries |
| Production trade-offs | Moving a question between banks is a new entry. That is the intent, and cross-bank copy is deferred (E1-DB-018) |
| Depends on | 1.1 D03, D14 row 6, OD03 |
| Failure scenarios | An application bug updates `bank_id`: privileges deny it (S14c). Same prompt in another bank: `CREATED`, silent per OD03 (S03) |
| Evidence | S03, S14c, X13 |
| Recommendation | **Approve** |

### E1-DB-003 — Dedicated current-identity registry for scoped uniqueness

| Aspect | Review |
| --- | --- |
| Problem | Exactly one authoritative entry per prompt per bank, under concurrency, without history competing |
| Solution | `question_identity_registry`, PK `(bank_id, representation_version, prompt_fingerprint)`. Composite FKs tie each row to the entry's bank, its current revision and that revision's computed fingerprint |
| Alternatives | Partial unique index on a flag; columns on the entry; exclusion or deferrable constraint; SERIALIZABLE check-then-insert; advisory locks |
| Production trade-offs | Every content change also updates one registry row, inside a savepoint. One extra table and three FKs, in return for uniqueness that cannot drift |
| Depends on | E1-DB-001, E1-DB-021, E1-DB-005; D08, D14 |
| Failure scenarios | Concurrent equal admissions (C01, C02, X15: 20-way burst, one winner); edit against admission in both orders (C03, C04, C05, X05); forged or stale registry rows (S05, S06, S07); swap edits (X07, N-01) |
| Evidence | K01 (key is D08's, in order), S02, S05–S07, C01–C05, X05, X07, X15 |
| Recommendation | **Approve.** Key conformance to D08 and E1-DB-021 verified from the catalogue |

### E1-DB-005 — SHA-256 `bytea` fingerprints plus stored canonical text

| Aspect | Review |
| --- | --- |
| Problem | Fingerprint matches must be verifiable and reproducible |
| Solution | 32-byte `bytea` with a length CHECK; canonical prompt and solution stored as exact `text`; a fingerprint match with different text is a collision and goes to `REVIEW` |
| Alternatives | Hex text; no canonical storage; hashing JSONB output |
| Production trade-offs | The canonical text roughly doubles prompt storage per revision (TOAST-compressed). Size limits are open (U8) |
| Depends on | E1-DB-021; OD19 (`canonicalize` 5.1.0 and SHA-256 at 1.7) |
| Failure scenarios | 31- or 33-byte value (S11); hash collision (DB-B13, domain) |
| Evidence | S11, S10 |
| Recommendation | **Approve** |

### E1-DB-006 — Unknown solution means NULL solution and content fingerprints

| Aspect | Review |
| --- | --- |
| Problem | Two missing answers must not compare equal (QE-010) |
| Solution | `solution_canonical`, `solution_fingerprint` and `content_fingerprint` are NULL together (CHECK) |
| Alternatives | A hashed null sentinel |
| Production trade-offs | Nullable columns; the classifier must treat NULL as unknown (row 8), which is already in the domain |
| Depends on | D02, D15, OD12, OD15 |
| Failure scenarios | A partial set of solution columns: rejected (S10) |
| Evidence | S10 |
| Recommendation | **Approve** |

### E1-DB-007 — Hybrid relational and validated JSONB storage

| Aspect | Review |
| --- | --- |
| Problem | Heterogeneous payloads; keys and lifecycle need database guarantees |
| Solution | Relational keys, scope, lifecycle and versions; JSONB payloads validated by Zod per `content_schema_version` |
| Alternatives | Fully relational; JSONB-first |
| Production trade-offs | The database checks only that a payload is a JSON object, so payload integrity rests on one adapter writing through Zod and reading back through Zod |
| Depends on | Charter architecture |
| Failure scenarios | A stored payload that is invalid under its schema: re-validated on read, `REVIEW` per row 2 (DB-B18) |
| Evidence | S13; LLD §2.1 |
| Recommendation | **Approve** |

### E1-DB-009 — Immutability through table privileges, not triggers

| Aspect | Review |
| --- | --- |
| Problem | The application must never change or delete revisions or identities |
| Solution | Revoke the 00.1.8 defaults; grant `qe_app` only `SELECT, INSERT` on history, plus narrow column-level `UPDATE`s |
| Alternatives | Triggers; convention |
| Production trade-offs | `qe_owner` (migrations, operators) can still change history: an accepted operator trust boundary. The privilege block runs only when `qe_app` exists |
| Depends on | 00.1.8 roles |
| Failure scenarios | The guarded block silently skips on staging if `qe_app` is missing: the LLD requires a `has_table_privilege` check on staging. The application can still move the pointer backwards: column grants cannot express "forward only" (X11, E1-DB-023) |
| Evidence | S14a/b/c, S15, G01, G03 |
| Recommendation | **Approve** |

### E1-DB-010 — Archived entries keep their registry row; lifecycle lives on the entry

| Aspect | Review |
| --- | --- |
| Problem | An archived match must not allow another authoritative row, and should offer restore |
| Solution | Archive and restore change only `status` and `archived_at` |
| Alternatives | A partial unique index on active entries; status duplicated in the registry |
| Production trade-offs | An archived question still blocks its prompt in that bank. That is the intent of D09 |
| Depends on | E1-DB-003; D09, D14 rows 9–10, OD04 |
| Failure scenarios | Concurrent restores (X04: the second gets `WRONG_STATE`); archive racing an edit (X02, X03) |
| Evidence | L01, X03, X04 |
| Recommendation | **Approve** |

### E1-DB-011 — 1.1 classification rules stay in the service layer, not in constraints

| Aspect | Review |
| --- | --- |
| Problem | 1.1 rules change with later representation versions; the schema must not freeze them. The node's problem statement said "labels PROPOSED"; it was reworded here, and the decision is unchanged |
| Solution | Only "one authoritative registration per prompt in scope" is a constraint. Precedence (D14 rows 1–10), option rules and restore behaviour are domain code over the facts the store returns |
| Alternatives | CHECKs or triggers encoding D05 or D14 |
| Production trade-offs | Rules must be tested in the domain (fixtures and property tests), not by the database |
| Depends on | D05, D09, D11, D14, D18; OD01, OD04–OD06, OD14 |
| Failure scenarios | Domain bug: covered by the 1.8 behaviour tests DB-B01..B19 |
| Evidence | Design review; LLD §5.2 maps all ten rows |
| Recommendation | **Approve** (wording revised) |

### E1-DB-012 — Hand-written reviewed migrations; TypeORM entities for mapping only

| Aspect | Review |
| --- | --- |
| Problem | Several required constraints cannot be expressed in TypeORM decorators |
| Solution | Hand-written SQL migration classes; entities map columns only; a catalogue test |
| Alternatives | `migration:generate`; `synchronize` |
| Production trade-offs | The catalogue test is the only guard against drift between entities and the schema, so it is mandatory (DB-S01, DB-S17) |
| Depends on | 00.1.3 |
| Failure scenarios | `orIgnore()` emits a target-less `ON CONFLICT` (T03), so it is banned; savepoints and error codes work (T01, T02) |
| Evidence | T01–T03 |
| Recommendation | **Approve** |

### E1-DB-015 — Non-unique order probe routes undecidable MCQ order to REVIEW

| Aspect | Review |
| --- | --- |
| Problem | Policy §6 row 4 (QE-055, QE-072) is unreachable through the exact key |
| Solution | `order_probe` (options sorted, `optionOrder` removed) with a non-unique partial index; an advisory lookup restricted to current entries in the bank |
| Alternatives | A unique probe; scanning the bank; rejecting UNSPECIFIED order |
| Production trade-offs | Advisory only: concurrent permutations are both `CREATED` (X08, a missed review, never a false merge). The index is not bank-leading, so its fan-out equals the number of identical MCQs across banks (N-08, info) |
| Depends on | E1-DB-003, E1-DB-011; D05, D14 row 4, OD05, OD11 |
| Failure scenarios | Concurrent permutations (X08); probe leaking another bank's entries (X13: it does not) |
| Evidence | R01, R02, X08, X13 |
| Recommendation | **Approve**. The probe's construction is fixed with the 1.7 representation |

### E1-DB-016 — Archived entries are read-only until restored

| Aspect | Review |
| --- | --- |
| Problem | Edits of archived entries were unspecified, and the schema allows them |
| Solution | Edits require `ACTIVE`, checked under the entry lock; otherwise `ENTRY_ARCHIVED` |
| Alternatives | Allow edits; a cross-table CHECK or trigger |
| Production trade-offs | Resolving a 1.9 policy collision on an archived side needs restore, edit, archive (E1-DB-019) |
| Depends on | E1-DB-010; D09, OD04 |
| Failure scenarios | Archive commits while an editor waits on the lock: the editor re-reads and returns `ENTRY_ARCHIVED` (X02) |
| Evidence | L02 (schema allows it), X02 |
| Recommendation | **Approve** |

### E1-DB-017 — Single-policy 1.8 store: READ COMMITTED, arbiter, entry lock alone

| Aspect | Review |
| --- | --- |
| Problem | Keep 1.8 write paths minimal and correct under concurrency |
| Solution | One ADMITTING policy, no gate; `ON CONFLICT (pk) DO NOTHING RETURNING`; the entry locked by id alone; a savepoint around the registry move; one retry then `BUSY` |
| Alternatives | E1-DB-008 as is; SERIALIZABLE; advisory locks; a target-less `ON CONFLICT` |
| Production trade-offs | Waiting writers hold pool connections (pool of 5); the burst behaviour under pool pressure is measured in 1.8 (DB-C09) |
| Depends on | E1-DB-003; 00.1.3 |
| Failure scenarios | Moving winner (X01: proven, one retry suffices); swap deadlock (X07: needs E1-DB-022); inherited isolation (X12: needs E1-DB-022); lock-wait timeout (C07, X16) |
| Evidence | C01–C08, A01–A03, G01–G03, X01, X05, X15, X16. The X checks run without the advisory gate, which is the actual 1.8 path; the original helpers always took it (N-08) |
| Recommendation | **Approve, together with E1-DB-022** |

### E1-DB-018 — Reuse by reference to a revision; cross-bank copy deferred

| Aspect | Review |
| --- | --- |
| Problem | Future reuse without speculative schema |
| Solution | Consumers reference `question_revision.id` (pinned) or `question_entry.id` (follow current); copy columns removed |
| Alternatives | Copy column now; shared revisions across banks |
| Production trade-offs | A future FK to `question_entry(id)` waits on in-flight edits, because an edit locks the entry `FOR UPDATE`. An FK to `question_revision(id)` never waits (X14). This favours pinned references for high-volume writers such as attempts (Engine 07) |
| Depends on | E1-DB-001, E1-DB-002 |
| Failure scenarios | Lock waits on entry references (X14) |
| Evidence | X14 |
| Recommendation | **Approve** |

### E1-DB-019 — Policy upgrades report collisions and invalid records; no archive resolution

| Aspect | Review |
| --- | --- |
| Problem | A new representation can make distinct entries equal, or make stored records invalid |
| Solution | Parallel registry; report `KEY_COLLISION` and `INVALID_UNDER_NEW_POLICY`; cut over only on an empty report; delete the old registry rows at cut-over; archiving is not a resolution |
| Alternatives | Recompute in place; big-bang migration; archive as resolution |
| Production trade-offs | Needs a write freeze (offline) or dual writes (online): U13, at 1.9 |
| Depends on | E1-DB-003, E1-DB-021, E1-DB-010; D08, D14 row 2, D18; U5, U6, U13 |
| Failure scenarios | Archive does not free the key (R03); left-over old rows break edits (R04) |
| Evidence | R03, R04 |
| Recommendation | **Approve the guarantees.** Defer the procedure to U13 at 1.9. Nothing in 1.8 requires U13 |

### E1-DB-020 — Authorized bank scope on every port; bank key unique per owner

| Aspect | Review |
| --- | --- |
| Problem | Ports resolved ids from any bank; `bank_key` leaked across owners |
| Solution | Every port takes a `BankScope` and joins to `question_entry.bank_id`; `UNIQUE (owner_ref, bank_key)`; no RLS yet |
| Alternatives | Checks in callers; RLS now; a tenant column everywhere |
| Production trade-offs | Isolation is enforced in one adapter, not by the database; RLS is the future multi-tenant path |
| Depends on | E1-DB-002; U9 |
| Failure scenarios | A revision id from another bank (X13: resolves to nothing); the probe across banks (X13: nothing) |
| Evidence | S16, S17, X13 |
| Recommendation | **Approve** |

### E1-DB-021 — One representation version per identity recipe; D08's registry key

| Aspect | Review |
| --- | --- |
| Problem | Approved D08 names the key `(bank_id, representation_version, prompt_fingerprint)`; the earlier design used `policy_version` |
| Solution | `identity_policy` keyed by `representation_version`; any change to the recipe bumps it; a declared version other than the admitting one goes to `REVIEW` (OD09) |
| Alternatives | Amend D08; keep both columns |
| Production trade-offs | Even a hash-only change needs a new version and a 1.9 upgrade. That is intended: no silent comparison across versions |
| Depends on | E1-EQ-008 (D08), E1-EQ-028 (OD09), E1-DB-003 |
| Failure scenarios | Reintroducing `policy_version`: K01 fails. Stale naming in the LLD ports and tests is fixed here (N-05) |
| Evidence | K01, D01 |
| Recommendation | **Approve.** The three-version split from E1-DB-004 is restated in this node (N-06) |

### E1-DB-022 — Adapter transaction contract (new)

| Aspect | Review |
| --- | --- |
| Problem | N-01 (swap deadlock, 40P01) and N-02 (REPEATABLE READ gives 40001) would surface as 500s |
| Solution | Every adapter transaction requests READ COMMITTED explicitly. 40P01 and 40001 get one retry of the whole transaction, then `BUSY`; 57014 stays an immediate `BUSY` |
| Alternatives | SERIALIZABLE; advisory pre-locks on the target key; mapping a deadlock to `MATCHED` |
| Production trade-offs | One retry adds latency only on rare races; a retry is safe because every write path is one atomic transaction that computes its inputs before `BEGIN`. Timeouts are not retried, so a contended key never holds a pool connection for two full timeouts |
| Depends on | E1-DB-017 |
| Failure scenarios | A repeated deadlock: `BUSY`, so the client retries |
| Evidence | X07, X12, C07, X16 |
| Recommendation | **Approve.** It refines E1-DB-017 (linked both ways) |

### E1-DB-023 — Revision-chain invariants (new)

| Aspect | Review |
| --- | --- |
| Problem | N-03 (a backward pointer makes edits fail forever; a forked parent) and N-04 (the correction rule was service-only) |
| Solution | The pointer is set only to the revision just inserted, with its parent = the previous current; a revert is a new revision; the correction path updates only `revision_id`; invariant query DB-I01 |
| Alternatives | A trigger; numbering from `MAX`; revoking the pointer grant |
| Production trade-offs | Two rules stay service-side, but they become observable through DB-I01; one rule becomes a database guard at no cost |
| Depends on | E1-DB-001, E1-DB-003, E1-DB-009 |
| Failure scenarios | X09, X10, X11 |
| Evidence | X09, X10, X11 |
| Recommendation | **Approve.** It refines E1-DB-001 and E1-DB-003 (linked both ways) |

## 4. Focus areas

| Area | Conclusion | Evidence |
| --- | --- | --- |
| Question bank isolation | Uniqueness, reads and the order probe stay inside the caller's banks. The bank never moves. Bank keys are unique per owner | S03, S14c, S16, S17, X13 |
| Question identity vs revisions | `question_entry.id` never changes; every content or answer change is a new immutable revision | S01, S09a/b, S14a/b, C06 |
| Prompt vs content fingerprints | Only the prompt fingerprint is a key. Content and solution fingerprints are never in a unique index, so answer conflicts are detected rather than admitted | K01, C01 (X06 classifies against the corrected solution) |
| Identity registry constraints | D08 key in order; one row per entry per version; FKs pin bank, current revision and computed fingerprint | K01, S02, S05–S07 |
| Concurrent duplicate submissions | The arbiter serializes them: one winner, and the losers read it in the same transaction | C01, C02, X15 |
| Concurrent edits, optimistic locking | Entry lock plus expected `revision_no`; stale editors get `STALE_REVISION`; lock waits are bounded | C06, C08, X16 |
| Archive and restore | Archive keeps the key; restore can never collide; archived entries are read-only; double restore is `WRONG_STATE` | L01, L02, X02–X04 |
| Conflict and incomplete states | Computed by the domain from the winner snapshot, not stored (U3). A corrected answer is seen by racing admissions | X06; LLD §5.4 |
| Transaction boundaries and isolation | One transaction per port method; READ COMMITTED is required and must be pinned (N-02); a swap deadlock is possible and retryable (N-01) | X07, X12 |
| Policy and representation versioning | Key is `representation_version`; versions coexist; upgrade guarantees proven; procedure deferred (U13) | K01, S04, R03, R04 |
| Historical revision preservation | History cannot be updated or deleted by the application and never competes for uniqueness. The chain order rests on E1-DB-023 | S14a/b, X09, X11 |
| Foreign keys, constraints, indexes | Every lookup is an index probe; every named constraint fires with the stated code | S group, R02 |
| Migration safety | One hand-written migration on empty tables; the privilege block needs the staging check; `down` only before real data. Any `migration:run` on staging is a database write that needs owner consent | LLD §7 |
| TypeORM limitations | Savepoints, error codes and the `orIgnore()` ban verified; composite and deferred FKs only in SQL; isolation must be passed explicitly | T01–T03, X12 |
| Scaling and operations | Burst contention serializes on one key; the probe index is not bank-leading (info); entry-referencing FKs wait on edits (X14). No partitioning or extra index needed for Engine 01 | X14, X15 |

## 5. Findings

Severity follows the first review: **High** means a policy outcome or invariant is wrong; **Medium** means a design gap that 1.8 would hit; **Low** means hardening or correctness of the documents; **Info** means no change needed.

| ID | Sev. | Finding | Proof | Resolution | Regression test |
| --- | --- | --- | --- | --- | --- |
| N-01 | Medium | Two editors swapping prompts (E1 X→Y, E2 Y→X) can deadlock. Each update holds its old key and waits for the other's. PostgreSQL aborts one with 40P01, which LLD §5.1 classed as a defect, so a legal concurrent request would return 500 | X07 forces it: the harness releases both editors together and repeats until PostgreSQL reports 40P01, and checks that both keys stay with their owners. It does not measure how often it happens. Without a deadlock, both sides get 23505 (`MATCHED`) | E1-DB-022: retry the transaction once, then `BUSY`. LLD §5.1 error mapping updated | DB-C12 |
| N-02 | Low | The design depends on READ COMMITTED but only inherits it. Under REPEATABLE READ a losing `ON CONFLICT DO NOTHING` raises 40001 instead of returning no row | X12 | E1-DB-022: request READ COMMITTED explicitly; 40001 is transient | DB-C17 |
| N-03 | Low | The schema accepts a backward move of `current_revision_id`, and a revision whose parent is not the previous current one. After a backward move, every later edit collides on `question_revision_no_uq` and reports `STALE_REVISION` forever | X09, X11 | E1-DB-023: the pointer only moves to the revision just inserted; invariant query DB-I01. LLD §2.1 and §9 updated | DB-I01 |
| N-04 | Low | LLD §9 called "ANSWER_CORRECTED keeps the prompt" a service-only rule. If the correction path updates only the registry's `revision_id`, the identity FK rejects a changed prompt with 23503 | X10 | E1-DB-023; LLD §5.5 states it | DB-B08 plus X10 as a test |
| N-05 | Low | Naming drift after E1-DB-021. The LLD §6.1 ports used `policyVersion`; DB-S02 and DB-S04 said "policy"; LLD §1 cited E1-DB-004; E1-DB-003, 005 and 019 depended on superseded E1-DB-004; the ER diagram showed `owner_ref` and `bank_key` as separate unique keys, but the constraint is composite | grep sweep; K01 | Renamed and re-pointed in place; ER corrected | DB-S17 (catalogue, K01) |
| N-06 | Low | Governance. E1-DB-004 was superseded in full, but E1-DB-021 did not restate its version split (`revision_no`, `content_schema_version`, single ADMITTING policy). E1-DB-011's problem statement still said the 1.1 labels were PROPOSED | Node text | E1-DB-021 restates the split; E1-DB-011 reworded. Neither decision changed | — |
| N-07 | Info | An edit locks the entry `FOR UPDATE` (and moving `current_revision_id` changes a unique-indexed column). Future tables with an FK to `question_entry(id)` therefore wait for in-flight edits; FKs to `question_revision(id)` never do | X14 | Recorded in E1-DB-018's review and LLD §9; no change for Engine 01 | Engines 06–07 |
| N-08 | Info | Evidence gaps closed. The original harness helpers always took the advisory policy gate that E1-DB-017 removes from 1.8. F-10's retry rested on reasoning. The probe's concurrency limit and archive/edit races were unproven. The order-probe index is global, not bank-leading | X01–X06, X08, X15, X16 run gate-free | Proven; the probe fan-out is acceptable for Engine 01 | Testcontainers versions in LLD §8.3 |

Checked and kept, with no finding: the deferred cycle FK and insert order (S01, S08), savepoint necessity (A01, C04), the join-lock pitfall (C08), timeouts (C07, X16), the privilege model (G01–G03, S14, S15), and archive keeping the key (L01, R03).

## 6. Verification harness results

| Run | Checks | Result |
| --- | --- | --- |
| Baseline, harness as merged at `c1806b1` | D01, S01–S17, G01–G04, A01–A03, C01–C08, L01–L02, R01–R04, T01–T03 | **44 PASS, 0 FAIL** |
| Final, extended | The 44 above (unchanged) plus K01 and X01–X16 | **61 PASS, 0 FAIL** ([results.json](engine-01-database-verification/results.json)) |

Environment: macOS arm64, Docker on Colima, `postgres:18.7-bookworm@sha256:d61945156bb80d74caf2b77220d826eca2c1bc4e28fc8d9a4b3b7addd490ad3d` on `127.0.0.1:55433`, Node 24.22.2, `pg` 8.23.1, TypeORM 1.1.4. The container was stopped after the run, and no other database was touched.

| New check | Shows |
| --- | --- |
| K01 | Registry PK is D08's key in order; no `policy_version`; no unique index on non-prompt hashes |
| X01 | F-10: a loser whose winner moves away finds nothing, and one retry is `CREATED` |
| X02 | An editor waiting on the lock sees the archive and returns `ENTRY_ARCHIVED` |
| X03 | Archive waits for an answer correction, then archives revision 2 |
| X04 | A second concurrent restore updates 0 rows |
| X05 | An edit that would free X rolls back; the waiting admission of X loses |
| X06 | An admission racing an answer correction is classified against the corrected revision |
| X07 | Swap edits deadlock (40P01); keys never change hands |
| X08 | Concurrent permutations are both created; the next probe finds the other |
| X09 | The schema accepts a forked parent chain |
| X10 | A revision-only registry update rejects a changed prompt (23503 identity FK) |
| X11 | A backward pointer is accepted and blocks every later edit |
| X12 | REPEATABLE READ turns a lost admission into 40001 |
| X13 | Reads and the probe stay in scope |
| X14 | FKs to the entry wait on edits; FKs to revisions do not |
| X15 | 20 concurrent equal admissions: one entry |
| X16 | Editor lock wait beyond `statement_timeout`: 57014, clean connection |

Not verified here, and left to 1.8: pool exhaustion under a large burst (DB-C09), migration `up`/`down` and the `pg_roles` guard (no migration exists), staging grants (staging must not be touched), and the online-upgrade races (U13).

## 7. Remaining owner decisions

| ID | Question | Proposed default | Needed by |
| --- | --- | --- | --- |
| E1-DB set | Approve, revise or reject each active node (section 9) | Approve all | 1.8 |
| U3 | Persist duplicate and conflict reports? | No table in 1.8; results are returned only | 1.8 (confirm the default) |
| U9 | What is `owner_ref`, and who creates banks? | Opaque text; banks are created by an operator or a seed until an authorization model exists | 1.8 (confirm the default) |
| U8 | Size limits for prompt, solution and canonical text | Zod limits; a coarse CHECK once measured | 1.4 |
| U15 | Does the OD06 lint apply to a lone candidate? | Only with a match | 1.4 |
| U11, U12 | Canonical serialization and hash; content-fingerprint construction | RFC 8785 + SHA-256 (OD19); a tagged hash of the prompt and solution fingerprints | 1.7 |
| OD18 | Project license | — | Before 1.7 |
| U4 | Report cross-bank equal prompts? | Not until authorization exists | Authorization model |
| U5, U6, U7, U13 | Merge, collision resolution, maintenance role, upgrade mode | Out of scope; owner per collision; `qe_owner`; offline | 1.9 (U13 stays there: no 1.8 decision depends on it) |
| U10 | Do drafts occupy the registry? | No | Engine 04 |

## 8. Implementation prerequisites for 1.8

| # | Prerequisite | Owner or source |
| --- | --- | --- |
| 1 | PR #3 merged, with explicit consent to its staging `migration:run` (a no-op) | Owner |
| 2 | Approval of the E1-DB nodes recorded in the Decision Graph (section 9) | Owner |
| 3 | 1.2–1.7 complete. 1.7 fixes the v1 recipe: the `identity_policy` row values, the content-fingerprint construction (U12) and the order-probe construction (E1-DB-015) | Milestones |
| 4 | The 1.4 content contract: MCQ Zod schemas for `content_schema_version = 1`, the lint list (U15) and size limits (U8) | 1.4 |
| 5 | OD18 resolved before the first runtime dependency ships | Owner, before 1.7 |
| 6 | Testcontainers fixture that creates `qe_owner` and `qe_app` before migrating, and connects the application as `qe_app` | 1.8 |
| 7 | The suites of LLD §8, including DB-S17, DB-C12..C17 and DB-I01, ported from this harness | 1.8 |
| 8 | Adapter contract E1-DB-022 (explicit READ COMMITTED, error mapping) and E1-DB-023 (forward-only pointer, revision-only correction update) | 1.8 |
| 9 | Ports named `representationVersion` and taking `BankScope` (LLD §6.1) | 1.8 |
| 10 | The 1.8 migration reaches staging only through a merge to `main` that the owner explicitly consents to, because that run is a database write. The staging `has_table_privilege` check runs after it | Owner at merge time |

## 9. Owner approval checklist

Tick one choice per row, or write your own. Nothing here is marked APPROVED until you rule. ★ = recommendation.

| Node | Title | Choices |
| --- | --- | --- |
| E1-DB-001 | Stable entry with immutable revisions | ★ approve · revise · reject |
| E1-DB-002 | One bank per entry; bank not in identity | ★ approve · revise · reject |
| E1-DB-003 | Dedicated registry, key `(bank_id, representation_version, prompt_fingerprint)` | ★ approve · revise · reject |
| E1-DB-005 | SHA-256 `bytea` plus stored canonical text | ★ approve · revise · reject |
| E1-DB-006 | Unknown solution = NULL fingerprints | ★ approve · revise · reject |
| E1-DB-007 | Hybrid relational + validated JSONB | ★ approve · revise · reject |
| E1-DB-009 | Immutability through privileges | ★ approve · revise · reject |
| E1-DB-010 | Archived entries keep their registry row | ★ approve · revise · reject |
| E1-DB-011 | 1.1 rules in the service layer (reworded) | ★ approve · revise · reject |
| E1-DB-012 | Hand-written migrations; entities map only | ★ approve · revise · reject |
| E1-DB-015 | Order probe for row 4 | ★ approve · revise · reject |
| E1-DB-016 | Archived entries read-only until restored | ★ approve · revise · reject |
| E1-DB-017 | Single-policy 1.8 store | ★ approve · revise · reject |
| E1-DB-018 | Reuse by reference; copy deferred | ★ approve · revise · reject |
| E1-DB-019 | Upgrade guarantees; procedure is U13 at 1.9 | ★ approve the guarantees, procedure deferred · revise · reject |
| E1-DB-020 | Bank scope on every port; bank key per owner | ★ approve · revise · reject |
| E1-DB-021 | Representation version is the key (restates the version split) | ★ approve · revise · reject |
| E1-DB-022 | Explicit READ COMMITTED; 40P01 and 40001 retried once, then BUSY; 57014 BUSY at once (new) | ★ approve · revise · reject |
| E1-DB-023 | Forward-only pointer; revision-only correction update; DB-I01 (new) | ★ approve · revise · reject |
| U3 | No report table in 1.8 | ★ confirm the default · decide now |
| U9 | `owner_ref` stays opaque text; banks created by operator or seed | ★ confirm the default · decide now |
| U13 | Policy-upgrade mode | ★ keep deferred to 1.9 · decide now |

Short reply format:

> Approve E1-DB-001..003, 005..007, 009..012, 015..023 as recommended; confirm U3 and U9 defaults; U13 stays at 1.9. Approver: <name>.

On your reply, the mentor records each ruling in the node's Status and Owner fields with the date, and updates the index in `docs/decisions/README.md`. Superseded nodes stay as they are.

## 10. Owner ruling

Recorded 2026-12-19. Approver: **Divyam Anand** (product owner).

| Item | Ruling | Recorded in |
| --- | --- | --- |
| E1-DB-001–003, 005–007, 009–012, 015–018, 020–023 | Approved as recommended | Node Status and Owner fields |
| E1-DB-019 | Upgrade guarantees approved; operating procedure deferred to U13 (1.9) | E1-DB-019 |
| U3 | Confirmed: no report table in 1.8 | E1-DB-024 |
| U9 | Confirmed: `owner_ref` opaque; banks by operator or seed | E1-DB-025 |
| U13 | Stays deferred to 1.9 | HLD §12, E1-DB-019 |
| E1-DB-004, 008, 013, 014 | Superseded; kept unchanged as history | Decision Graph |

Implementation acceptance conditions:

| # | Condition | Where it binds | Verified by (at 1.8) |
| --- | --- | --- | --- |
| 1 | E1-DB-022 uses one bounded retry budget across the complete operation; every retry is a fresh transaction that re-reads state and repeats no external side effect | E1-DB-022; LLD §5.1 | DB-C12, DB-C13, DB-C18 |
| 2 | E1-DB-023 includes mandatory DB-I01 verification and negative tests proving application operations cannot move the current revision backwards or fork history | E1-DB-023; LLD §8.2, §8.3a | DB-I01, DB-B20, DB-B21 |
| 3 | E1-DB-015's limitation is retained: concurrent order-probe matches can miss manual review but cannot cause an incorrect deterministic merge | E1-DB-015; LLD §9 | DB-B17, harness X08 |
| 4 | Superseded decision records keep their history | Decision Graph; DG-007 | — |
| 5 | No production entities, migrations or persistence adapters before milestone 1.8 | DG-007 | Review of each PR before 1.8 |
