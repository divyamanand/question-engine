# Decision Graph

This is the project's Decision Graph: one node for each decision the owner makes or approves, or that a design proposes for review. Milestone records (for example `docs/phase-00/*`) keep their own decision tables. New decisions go here.

## Node format

Every node is a level-3 heading `### <ID> — <title>` followed by this field list:

| Field | Content |
| --- | --- |
| Problem | What has to be decided, and why now |
| Decision | The choice, stated so it can be tested |
| Why | Evidence and reasoning |
| Alternatives rejected | Each with the reason |
| Depends on | Node IDs, or policy references such as `1.1 D07` |
| Status | `PROPOSED`, `APPROVED`, `SUPERSEDED by <ID>`, `REJECTED` or `WITHDRAWN`, with a date |
| Owner | Who approved it, or `pending review` |

A node is never deleted. When a decision changes, mark the old node `SUPERSEDED by <new ID>` and add `Supersedes: <old ID>` to the new node, so the link goes both ways.

## ID blocks

IDs are allocated in blocks so that parallel work never collides. Take the next free ID in your block.

| Block | Scope | File |
| --- | --- | --- |
| `DG-0xx` | Project governance and process | [governance.md](governance.md) |
| `E1-DB-0xx` | Engine 01 database architecture | [engine-01-database.md](engine-01-database.md) |

## Index

| ID | Title | Status |
| --- | --- | --- |
| DG-001 | Decision Graph lives in `docs/decisions/` | APPROVED 2026-12-19 |
| DG-002 | Engine 01 database design is documentation-only until master review | APPROVED 2026-12-19 |
| DG-003 | Integration sequence for the architecture freeze | APPROVED 2026-12-19 |
| DG-004 | Closure-review findings 1–2 do not block the architecture-freeze merge | APPROVED 2026-12-19 |
| DG-005 | Hold the integration merge until workstream heads are final | APPROVED 2026-12-19 |
| E1-DB-001 | Stable question entry with immutable revisions | PROPOSED 2026-12-19 |
| E1-DB-002 | Entries belong to one bank; the bank is not part of content identity | PROPOSED 2026-12-19 |
| E1-DB-003 | Dedicated current-identity registry for scoped uniqueness | PROPOSED 2026-12-19 |
| E1-DB-004 | Separate revision, content-schema and identity-policy versions | PROPOSED 2026-12-19 |
| E1-DB-005 | SHA-256 `bytea` fingerprints plus stored canonical text | PROPOSED 2026-12-19 |
| E1-DB-006 | Unknown solution means NULL solution and content fingerprints | PROPOSED 2026-12-19 |
| E1-DB-007 | Hybrid relational and validated JSONB storage | PROPOSED 2026-12-19 |
| E1-DB-008 | READ COMMITTED, the unique index as arbiter, per-entry row lock | SUPERSEDED by E1-DB-017, 2026-12-19 |
| E1-DB-009 | Immutability through table privileges, not triggers | PROPOSED 2026-12-19 |
| E1-DB-010 | Archived entries keep their registry row; lifecycle lives on the entry | PROPOSED 2026-12-19 |
| E1-DB-011 | Disputed 1.1 rules stay in the service layer, not in constraints | PROPOSED 2026-12-19 |
| E1-DB-012 | Hand-written reviewed migrations; TypeORM entities for mapping only | PROPOSED 2026-12-19 |
| E1-DB-013 | Cross-bank reuse by reference to a revision, or by copy with provenance | SUPERSEDED by E1-DB-018, 2026-12-19 |
| E1-DB-014 | Identity-policy upgrades build a parallel registry before cut-over | SUPERSEDED by E1-DB-019, 2026-12-19 |
| E1-DB-015 | Non-unique order probe routes undecidable MCQ order to REVIEW | PROPOSED 2026-12-19 |
| E1-DB-016 | Archived entries are read-only until restored | PROPOSED 2026-12-19 |
| E1-DB-017 | Single-policy 1.8 store: READ COMMITTED, arbiter, entry lock alone | PROPOSED 2026-12-19 |
| E1-DB-018 | Reuse by reference to a revision; cross-bank copy deferred | PROPOSED 2026-12-19 |
| E1-DB-019 | Policy upgrades report collisions and invalid records; no archive resolution | PROPOSED 2026-12-19 |
| E1-DB-020 | Authorized bank scope on every port; bank key unique per owner | PROPOSED 2026-12-19 |
