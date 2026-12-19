# Engine 01 database architecture: independent review

Status: REVIEW COMPLETE, 2026-12-19. Documentation only. No entity, migration or deployed database was created or changed. Physical persistence remains a 1.8 deliverable.

| Item | Value |
| --- | --- |
| Reviewed | `design/01-question-database` at `31a0f09f0c6b1c8219641336038d5db4efe7a78f`: [HLD](engine-01-database-hld.md), [LLD](engine-01-database-lld.md), [E1-DB-001..014](../decisions/engine-01-database.md), [charter](../product-charter.md) |
| Policy compared | 1.1 equivalence policy draft v2, ADR D01–D19 and owner checklist OD01–OD16 on `feat/01-1-equivalence-policy` at `bf6e16d` (PR #2, 97 PROPOSED or DISPUTED pairs) |
| Feasibility compared | 1.1A report on `research/01-1a-open-source-feasibility` at `fe00f87` |
| Verification | [Disposable PostgreSQL 18.7 harness](engine-01-database-verification/README.md): 44 checks, 44 PASS |
| Review branch | `review/01-question-database`, stacked on the design branch |

## 1. Verdict

The core model is sound and should be kept: a stable entry, immutable revisions, and a dedicated registry whose plain primary key is the only uniqueness arbiter. Every constraint, privilege and race the LLD describes behaved as claimed on PostgreSQL 18.7 (§4).

It was not ready to approve, for two reasons:

1. It did not implement every row of the revised admission table (1.1 D14). Policy §6 row 4 (REVIEW for an unspecified-order permutation or contradictory order declarations) cannot be reached through an exact-key lookup. The harness shows such a candidate is silently CREATED (F-01).
2. The policy-upgrade procedure offered a resolution that does not work (F-02) and missed a failure class (F-03).

The corrected HLD, LLD and decision nodes in this branch resolve every finding below, or turn it into an explicit owner decision. With those corrections, the design is ready for approval **subject to the 1.1 owner sign-off listed in §5**.

## 2. Reading of "Task B"

The brief asks which decisions depend on "pending Task B approval". That name appears nowhere in the repository. This review reads it as **the owner's sign-off of the revised 1.1 equivalence policy**: OD01–OD16 and D01–D19 in PR #2. §5 tags every dependent database decision with its D and OD IDs, so the mapping stays valid if "Task B" means something narrower.

## 3. Findings

Severity: **High** means a policy outcome or invariant is wrong. **Medium** means a design gap that 1.8 or 1.9 would hit, or a wrong statement in the design. **Low** means simplification or hardening.

| ID | Sev. | Conf. | Area | Finding | Evidence | Fix in this branch | Depends on |
| --- | --- | --- | --- | --- | --- | --- | --- |
| F-01 | High | High | 4, 8 | Policy §6 row 4 is unreachable. An MCQ permutation under `optionOrder: UNSPECIFIED` (QE-055) and the same options with contradictory order declarations (QE-072) must be REVIEW. Their prompt fingerprints differ by design (order kept; the declaration is prompt content), so the registry probe misses them and admission returns CREATED. This is not a false merge, but the design claims to implement D14 and silently does not | Harness R01: exact lookup 0 hits, second entry created | E1-DB-015: a non-unique `order_probe` on `revision_identity` (prompt canonical form with options sorted and the order declaration removed) and a pre-admission probe for current entries in the bank. The domain decides REVIEW or DISTINCT. Never a unique key or an arbiter. Harness R02: found through three index lookups | D05, D14, OD05, OD11, OD01 |
| F-02 | Medium | High | 9, 7 | LLD §5.8 lets the owner resolve a policy-upgrade collision by "archive one". Archived entries keep their registry row (E1-DB-010) and still need a row under the new policy, so the collision survives archiving and cut-over stays blocked | Harness R03: the v2 key stays taken after archiving | Resolutions are now: edit one entry so the prompts differ, keep the old policy, or merge (U5, out of scope). E1-DB-019 supersedes E1-DB-014 | D09, OD04, U5, U6 |
| F-03 | Medium | High | 9 | Backfill handles only key collisions. A wider canonicalization can make a stored record INVALID: two options become equal (D18), or a key becomes dangling. Policy row 2 sends that to REVIEW (QE-084). The backfill would hash it anyway, and cut-over's "every entry has a row" check would pass on invalid content | LLD §5.8 sequence; policy §6 row 2 | The backfill validates each current revision under the new policy. Invalid records go into the report as `INVALID_UNDER_NEW_POLICY` and get no new-policy row, which blocks cut-over until the owner resolves them (E1-DB-019) | D14, D18, OD14 |
| F-04 | Medium | High | 8, all | The design maps rules from draft v1 at `0cfa4fd`: 59 pairs and D01–D10. Against draft v2: <br>• D07 precedence is now D14's ten rows. Rows 1–4 (candidate invalid, stored-only invalid, version mismatch, undecidable) were missing. <br>• HLD A3 "answer key only" is now D15 (key plus assessable rubric), with OD15 open. <br>• `selectionMode` (D11) and `bodyKind` (D12) are new prompt fields. <br>• OD12 "offer key fill" would need its own write path. <br>• Row 6 SEPARATE_BANK maps to CREATED only while OD03 stays "silent" | ADR at `bf6e16d`; HLD §2; LLD §5.2, §5.4 | HLD §2 and LLD §5.2 and §5.4 are re-mapped to D14 rows 1–10, with row 2 handled by re-validating the stored winner. References are pinned to `bf6e16d` | D02, D11, D12, D14, D15, OD03, OD12, OD15 |
| F-05 | Medium | Medium | 9, 11 | Unnecessary 1.8 complexity. The online upgrade path (BACKFILLING dual writes, the advisory policy gate on every write, savepoint branches for a second policy) serves the first v2 policy. That belongs to 1.9 and has no requirements yet. It doubles the write paths that 1.8's TDD must cover. It is correct (harness G04, R04), just early | LLD §5.1, §5.5, §5.6, §5.8 | 1.8 builds a single-policy store. `policy_version` stays in every key, which is cheap and keeps the upgrade possible. How the upgrade runs is an owner choice, U13: online dual write, or offline: resolve the dry-run report while writable, then freeze writes only for the final backfill and cut-over (recommended for a first upgrade). E1-DB-017 supersedes E1-DB-008 | 1.9 scope |
| F-06 | Medium | High | 7 | Edits of ARCHIVED entries are unspecified, and the schema allows them. An archived entry could change its prompt while hidden, and a content change into an archived entry's key would return OFFER_RESTORE to an editor | Harness L02: an edit of an archived entry succeeds | Edits require ACTIVE and return `ENTRY_ARCHIVED` otherwise; restore first. Service rule with test DB-B16 (E1-DB-016) | D09, OD04 |
| F-07 | Medium | Medium | 12 | Access-control boundary. `findMatch(bankId)`, `getEntry(id)` and `getRevision(id)` take no authorized scope, so a revision id from another bank resolves. `bank_key` is globally unique, which leaks bank names across owners and blocks per-tenant naming | LLD §6.1, §2 | Every port takes a `BankScope` (authorized bank ids, resolved before the call), and reads join to `question_entry.bank_id`. `bank_key` is unique per `owner_ref` (harness S16, S17). Row-level security is the future multi-tenant path; it is not built now (E1-DB-020) | U9, charter "authorization before retrieval" |
| F-08 | Low | High | 6, 10 | The create-path `SAVEPOINT admit` is redundant. A losing `ON CONFLICT DO NOTHING` returns zero rows without an error, and the whole transaction rolls back anyway | Harness A01 | Savepoint removed from LLD §5.3. The content-change savepoint stays, because an `UPDATE` collision raises 23505 (harness C04) | — |
| F-09 | Low | High | 6, 10 | Locking pitfall. Taking the entry lock in a query that also joins the current revision (`… JOIN question_revision … FOR UPDATE OF e`) returns **zero rows** after a concurrent edit commits. READ COMMITTED re-checks the join against the updated pointer, so a stale editor would see NOT_FOUND instead of STALE_REVISION | Harness C08 | LLD §5.1 now requires locking the entry by id alone, then reading the current revision. New test DB-C10 | — |
| F-10 | Low | Medium | 6 | Lost race with a moving winner. If B loses the arbiter and A's entry changes its prompt before B reads the winner, B finds no row | Reasoning: between C01 and C03 | B retries the admission once, then returns `BUSY` (LLD §5.3) | — |
| F-11 | Low | Medium | 2, 11 | Speculative scope. `source_kind = 'COPIED'` and `copied_from_revision_id` serve a cross-bank copy feature that no Engine 01 milestone builds. A cross-bank foreign key would also tie one tenant's data lifetime to another's | LLD §2; charter roadmap | Column, value and index removed. Provenance JSONB can carry a source reference until a copy feature is approved. The reference model of E1-DB-013 (future engines point at `question_revision.id`) is kept as E1-DB-018 | Engine 06 scope |

### Checked and kept (no finding)

| Area | Conclusion | Evidence |
| --- | --- | --- |
| 1 Stable identity and immutable revisions | Entry plus append-only revisions, dense `revision_no`, deferred cycle FK, parent chain: correct and minimal | S01, S08, S09a/b, C06 |
| 2 Bank ownership and scope | One bank per entry for life; uniqueness per bank; fingerprints exclude the bank | S03, S14c |
| 3 Registry | Plain PK as arbiter. The composite FKs make drift impossible: wrong bank, non-current revision, forged fingerprint | S02, S05–S07 |
| 4 Fingerprints | `bytea` with a length check, stored canonical text, NULL for unknown. `content_fingerprint` has no Engine 01 query path, but the charter requires combined content identity; keep it | S10, S11 |
| 5 Referential integrity | Every named constraint fires with the stated code and name, so error mapping by constraint name is safe | S group, T02 |
| 6 Concurrency | The arbiter serializes equal admissions and edit-versus-admission in both orders. Stale editors are detected. Lock waits end at `statement_timeout` with 57014 and a clean connection | C01–C07 |
| 7 Archive and restore | Keeping the registry row means restore can never collide | L01 |
| 10 Privileges and TypeORM | Column-level grants support `FOR UPDATE` and the column updates; `FOR SHARE` on the policy table is denied as claimed. TypeORM 1.1.4 emits savepoints, exposes `driverError.code` and `.constraint`, and `orIgnore()` is target-less (so it is banned) | G01–G03, T01–T03, A02, A03 |
| 11 Indexes | Every lookup is a primary-key or unique-index probe. No JSONB, trigram or vector index is needed in Engine 01 | R02 plan; LLD §3 |

## 4. Verification

[Harness](engine-01-database-verification/README.md), run on 2026-12-19 against PostgreSQL 18.7 (the image digest pinned in `docker-compose.yml`) in a disposable container bound to `127.0.0.1`. It created throwaway roles and a database, then dropped them. Result: **44 PASS, 0 FAIL** ([results.json](engine-01-database-verification/results.json)). A check that expects a race passes only if `pg_stat_activity` showed the second transaction waiting on a lock.

Not verified here, and left to 1.8 Testcontainers tests:

| Item | Why it was not verified here |
| --- | --- |
| DB-C09 burst of 50 admissions and pool exhaustion | Load behaviour, not a design property |
| Online backfill races (DB-P04, DB-P07) | Deferred with F-05 |
| Migration `up`/`down` and the `pg_roles` guard | No migration exists by design |
| Staging grants | Staging must not be touched |

## 5. Decisions that wait on the 1.1 owner sign-off

| Database decision | Waits on | If the ruling differs |
| --- | --- | --- |
| A1 MCQ-first types (Zod only) | OD01 | New Zod schemas; no table change |
| E1-DB-002 bank scope, SEPARATE_BANK = CREATED | D03, D14 row 6, OD03 | If OD03 chooses "report", add the cross-bank index `(policy_version, prompt_fingerprint)` on the registry and a report path |
| E1-DB-004 key uses `policy_version` (U1) | D08, OD09 | Owner confirms that `policy_version` satisfies D08's "representation version" |
| E1-DB-006 unknown = NULL | D02, OD12, OD15/D15 | OD12 "offer key fill" adds a write path (an answer-correction revision with its own `change_kind`) |
| E1-DB-010, E1-DB-016 archived keeps key, archived is read-only | D09, OD04 | If archived matches stopped blocking, archive would delete the registry row; that needs a `DELETE` grant and a migration of existing rows |
| E1-DB-011 rules in the domain | D05, D11, D12, D14, D15, D18, OD02, OD05–OD08, OD14, OD16 | Domain code only |
| E1-DB-015 order probe | D05, D14 row 4, OD05, OD11 | If OD05 chooses DISTINCT **and** UNSPECIFIED order is rejected at admission, drop the probe column |
| Hash and serializer (E1-DB-005) | 1.1A D-7 (not 1.1) | New policy row; tables unchanged |

Not dependent on 1.1: E1-DB-001, 003, 007, 009, 012, 017, 018, 020.

## 6. Decision Graph changes

| Node | Change |
| --- | --- |
| E1-DB-008 | SUPERSEDED by E1-DB-017 (single-policy 1.8 store; no create savepoint; lock the entry alone) |
| E1-DB-013 | SUPERSEDED by E1-DB-018 (keep the reference model, defer copy) |
| E1-DB-014 | SUPERSEDED by E1-DB-019 (collision and invalid resolution; online or offline is U13) |
| E1-DB-015 | New: order-insensitive review probe |
| E1-DB-016 | New: archived entries are read-only until restored |
| E1-DB-020 | New: authorized scope on every port; bank key unique per owner |
| Others | Policy references updated in place (D07 → D14, 1.1 at `bf6e16d`) |
