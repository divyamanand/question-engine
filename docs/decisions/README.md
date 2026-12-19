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
| `E1-EQ-0xx` | Engine 01 equivalence policy (1.1 D01–D19, OD01–OD24; ruling OD13) | [engine-01-equivalence.md](engine-01-equivalence.md) |
| `E1-MN-0xx` | Engine 01 mathematical normalization (1.3 MD01–MD15; MD14 is E1-MN-016) | [engine-01-math.md](engine-01-math.md) |

## Index

| ID | Title | Status |
| --- | --- | --- |
| DG-001 | Decision Graph lives in `docs/decisions/` | APPROVED 2026-12-19 |
| DG-002 | Engine 01 database design is documentation-only until master review | APPROVED 2026-12-19 |
| DG-003 | Integration sequence for the architecture freeze | APPROVED 2026-12-19; step 1 revised by DG-006 |
| DG-004 | Closure-review findings 1–2 do not block the architecture-freeze merge | APPROVED 2026-12-19 |
| DG-005 | Hold the integration merge until workstream heads are final | APPROVED 2026-12-19 |
| DG-006 | Phase 00.1 release closure merges separately, before the integration pull request | APPROVED 2026-12-19 |
| E1-DB-001 | Stable question entry with immutable revisions | PROPOSED 2026-12-19 |
| E1-DB-002 | Entries belong to one bank; the bank is not part of content identity | PROPOSED 2026-12-19 |
| E1-DB-003 | Dedicated current-identity registry for scoped uniqueness | PROPOSED 2026-12-19 |
| E1-DB-004 | Separate revision, content-schema and identity-policy versions | SUPERSEDED by E1-DB-021, 2026-12-19 |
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
| E1-DB-021 | One representation version per identity recipe; D08's registry key | PROPOSED 2026-12-19 |
| E1-EQ-001 | D01: What is prompt content? | APPROVED 2026-12-19 |
| E1-EQ-002 | D02: What is solution identity? | APPROVED 2026-12-19 |
| E1-EQ-003 | D03: Are metadata and bank content? | APPROVED 2026-12-19 |
| E1-EQ-004 | D04: How aggressive is canonicalization? | APPROVED 2026-12-19 |
| E1-EQ-005 | D05: How are MCQ options compared? | APPROVED 2026-12-19 |
| E1-EQ-006 | D06: Do semantic relations affect identity? | APPROVED 2026-12-19 |
| E1-EQ-007 | D07: What happens on a match? | APPROVED 2026-12-19; refined by E1-EQ-014 |
| E1-EQ-008 | D08: How are versions handled? | APPROVED 2026-12-19 |
| E1-EQ-009 | D09: Archived matches? | APPROVED 2026-12-19 |
| E1-EQ-010 | D10: How are fixtures labelled? | APPROVED 2026-12-19 |
| E1-EQ-011 | D11: How is single versus multiple selection represented? | APPROVED 2026-12-19 |
| E1-EQ-012 | D12: Exactly which whitespace changes are canonical? | APPROVED 2026-12-19 |
| E1-EQ-013 | D13: Which record is which in a pair? | APPROVED 2026-12-19 |
| E1-EQ-014 | D14: Precedence of admission outcomes | APPROVED 2026-12-19 |
| E1-EQ-015 | D15: Explanations versus assessable rubrics | APPROVED 2026-12-19 |
| E1-EQ-016 | D16: Stimulus identity | APPROVED 2026-12-19 |
| E1-EQ-017 | D17: Tree child order | APPROVED 2026-12-19 |
| E1-EQ-018 | D18: Option validity | APPROVED 2026-12-19 |
| E1-EQ-019 | D19: Annotation provenance | APPROVED 2026-12-19 |
| E1-EQ-020 | OD01: Implementation scope | APPROVED 2026-12-19 |
| E1-EQ-021 | OD02: Whitespace in undeclared text | APPROVED 2026-12-19 |
| E1-EQ-022 | OD03: Equal prompt, conflicting key, other bank | APPROVED 2026-12-19 |
| E1-EQ-023 | OD04: Archive restore precedence | APPROVED 2026-12-19 |
| E1-EQ-024 | OD05: Contradictory `optionOrder` declarations | APPROVED 2026-12-19 |
| E1-EQ-025 | OD06: Positional wording under IMMATERIAL | APPROVED 2026-12-19 |
| E1-EQ-026 | OD07: Where the scoring rule lives | APPROVED 2026-12-19 |
| E1-EQ-027 | OD08: NBSP, zero-width, BOM | APPROVED 2026-12-19 |
| E1-EQ-028 | OD09: Unsupported representation version | APPROVED 2026-12-19 |
| E1-EQ-029 | OD10: Semantic label definitions | APPROVED 2026-12-19 |
| E1-EQ-030 | OD11: Unknown-order permutation: MCQ vs tree | APPROVED 2026-12-19 |
| E1-EQ-031 | OD12: Stored key missing, candidate has one | APPROVED 2026-12-19 |
| E1-EQ-032 | OD13: Decision Graph | APPROVED 2026-12-19 |
| E1-EQ-033 | OD14: Minimum MCQ option count | APPROVED 2026-12-19 |
| E1-EQ-034 | OD15: Answer-key-only identity | APPROVED 2026-12-19 |
| E1-EQ-035 | OD16: Same value, different math syntax | APPROVED 2026-12-19 |
| E1-EQ-036 | OD17: `bodyKind` on new content | APPROVED 2026-12-19 |
| E1-EQ-037 | OD18: Project license | APPROVED 2026-12-19 (deferral) |
| E1-EQ-038 | OD19: Dependency selections | APPROVED 2026-12-19 |
| E1-EQ-039 | OD20: QTI posture | APPROVED 2026-12-19 |
| E1-EQ-040 | OD21: Mathematical parser | APPROVED 2026-12-19 (deferral) |
| E1-EQ-041 | OD22: Bounds on MULTIPLE selection | APPROVED 2026-12-19 |
| E1-EQ-042 | OD23: QE-095 has two invalid reasons | APPROVED 2026-12-19 |
| E1-EQ-043 | OD24: Ill-formed UTF-16 | APPROVED 2026-12-19 (deferred to 1.2) |
| E1-MN-001 | MD01: Introduce representation version c_2 | APPROVED 2026-12-19 |
| E1-MN-002 | MD02: Math is only what the author declares | APPROVED 2026-12-19 |
| E1-MN-003 | MD03: Declaration by `mathMarkup: LATEX_INLINE` and `\(…\)` | APPROVED 2026-12-19 |
| E1-MN-004 | MD04: Stem and option text, respecting `bodyKind` | APPROVED 2026-12-19 |
| E1-MN-005 | MD05: Input syntax inside spans | APPROVED 2026-12-19 |
| E1-MN-006 | MD06: A closed, versioned allowlist of notation transformations | APPROVED 2026-12-19 |
| E1-MN-007 | MD07: MALFORMED_MATH | APPROVED 2026-12-19 |
| E1-MN-008 | MD08: Unsupported spans are opaque | APPROVED 2026-12-19 |
| E1-MN-009 | MD09: No parser dependency | APPROVED 2026-12-19 |
| E1-MN-010 | MD10: Pipeline order and boundary-preserving prose whitespace | APPROVED 2026-12-19 |
| E1-MN-011 | MD11: Segmented canonical representation | APPROVED 2026-12-19 |
| E1-MN-012 | MD12: Escaping and delimiter rules | APPROVED 2026-12-19 |
| E1-MN-013 | MD13: Allowlist `MN-1` and supported grammar | APPROVED 2026-12-19 |
| E1-MN-014 | MD14: Malformed versus unsupported boundary (first proposal) | SUPERSEDED by E1-MN-016, 2026-12-19 |
| E1-MN-015 | MD15: `mathMarkup` requires a PROSE stem | APPROVED 2026-12-19 |
| E1-MN-016 | MD14 (revised): Malformed input versus valid syntax outside the `MN-1` grammar | Direction APPROVED 2026-12-19; malformed list PROPOSED |
