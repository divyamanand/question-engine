# Engine 01 equivalence decisions (E1-EQ-0xx)

Mirror of the approved 1.1 decisions, per ruling OD13 (E1-EQ-032). The authoritative wording is the [1.1 ADR](../engine-01/1.1-adr-equivalence.md) at `325adcb`; if the two ever differ, the ADR wins and this file is corrected. E1-EQ-001..019 are D01..D19; E1-EQ-020..043 are OD01..OD24. Every node was approved by Divyam Anand (product owner) on 2026-12-19, through the sign-off in [1.1-owner-approval.md](../engine-01/1.1-owner-approval.md). Rejected alternatives for OD nodes are the options not chosen.

### E1-EQ-001 — D01: What is prompt content?

| Field | Content |
| --- | --- |
| Problem | What is prompt content? |
| Decision | Type, body, selection mode, options, order declaration, required assessment constraints, stimulus, tree structure. Excludes record ID and answer. |
| Why | Identity must follow what a student is asked. |
| Alternatives rejected | Record ID as identity; prompt including answer |
| Depends on | — |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-002 — D02: What is solution identity?

| Field | Content |
| --- | --- |
| Problem | What is solution identity? |
| Decision | Separate from the prompt. `null` = unknown, never equal. Different known keys on equal prompts = conflict. Explanations excluded; assessable rubric included (see D15). |
| Why | Identical prompts can carry contradictory keys. |
| Alternatives rejected | Merging on prompt alone; including explanations |
| Depends on | E1-EQ-001 (D01) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-003 — D03: Are metadata and bank content?

| Field | Content |
| --- | --- |
| Problem | Are metadata and bank content? |
| Decision | No. Topic, objective mapping, display label and external difficulty are excluded. The bank is a scope. A required assessment constraint is prompt. |
| Why | Tags change without changing the assessment. |
| Alternatives rejected | Including tags; global cross-bank identity |
| Depends on | E1-EQ-001 (D01) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-004 — D04: How aggressive is canonicalization?

| Field | Content |
| --- | --- |
| Problem | How aggressive is canonicalization? |
| Decision | NFC only for Unicode. No case folding, punctuation stripping, NFKC, confusable folding or math equivalence. Whitespace specifics moved to D12. |
| Why | Every fold risks a false merge (US/us, 10²/102, a/а). |
| Alternatives rejected | NFKC; lowercasing; general math equivalence |
| Depends on | — |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-005 — D05: How are MCQ options compared?

| Field | Content |
| --- | --- |
| Problem | How are MCQ options compared? |
| Decision | Local IDs remap. Reorder only under explicit IMMATERIAL. MEANINGFUL preserved. UNSPECIFIED permutation goes to REVIEW. Key is a set. |
| Why | Positional options ("all of the above") change meaning when reordered. |
| Alternatives rejected | Always sort; infer order from option text |
| Depends on | E1-EQ-001 (D01) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-006 — D06: Do semantic relations affect identity?

| Field | Content |
| --- | --- |
| Problem | Do semantic relations affect identity? |
| Decision | No. Paraphrases, numerical and format variants are distinct deterministic prompts; uncertain cases are unresolved, not merged. |
| Why | Similarity is not equivalence; semantic relations are not transitive. |
| Alternatives rejected | Similarity threshold merge |
| Depends on | E1-EQ-004 (D04) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-007 — D07: What happens on a match?

| Field | Content |
| --- | --- |
| Problem | What happens on a match? |
| Decision | Invalid first; incompatible versions reviewed; conflict > incomplete > restore > duplicate; cross-bank separate. Refined by D14. |
| Why | Hiding a conflict behind a restore loses evidence. |
| Alternatives rejected | Restore first; last write wins |
| Depends on | E1-EQ-002 (D02), E1-EQ-009 (D09) |
| Status | APPROVED 2026-12-19; refined by E1-EQ-014 (D14) |
| Owner | Divyam Anand (product owner) |

### E1-EQ-008 — D08: How are versions handled?

| Field | Content |
| --- | --- |
| Problem | How are versions handled? |
| Decision | Start at 1; never compare across versions silently. Proposed future unique key `(bank_id, representation_version, prompt_fingerprint)` with collision verification. No migration in 1.1. |
| Why | Canonical forms change between versions. |
| Alternatives rejected | Re-fingerprint lazily on read |
| Depends on | — |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-009 — D09: Archived matches?

| Field | Content |
| --- | --- |
| Problem | Archived matches? |
| Decision | Never create a second authoritative row; offer restore. |
| Why | Uniqueness must include archived items. |
| Alternatives rejected | Ignore archived rows |
| Depends on | E1-EQ-007 (D07) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-010 — D10: How are fixtures labelled?

| Field | Content |
| --- | --- |
| Problem | How are fixtures labelled? |
| Decision | Four independent axes: prompt, solution (conditional on prompt equivalence), semantic, action. |
| Why | Keeps deterministic and semantic claims apart. |
| Alternatives rejected | One combined label |
| Depends on | — |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-011 — D11: How is single versus multiple selection represented?

| Field | Content |
| --- | --- |
| Problem | How is single versus multiple selection represented? |
| Decision | Explicit `prompt.selectionMode` (SINGLE/MULTIPLE). SINGLE requires exactly one key. Never inferred from key cardinality. |
| Why | Inferring from the key leaks the answer into prompt identity and turns a conflict ([a] vs [a,b]) into DISTINCT. |
| Alternatives rejected | Infer from key count |
| Depends on | E1-EQ-001 (D01), E1-EQ-002 (D02) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-012 — D12: Exactly which whitespace changes are canonical?

| Field | Content |
| --- | --- |
| Problem | Exactly which whitespace changes are canonical? |
| Decision | Line endings CRLF/CR → LF for all text including code. Trim and collapse runs of U+0020/U+0009 only for text declared `bodyKind: PROSE`. No other code point is whitespace in v1. |
| Why | Undeclared text may be code; NBSP and ZWSP can be meaningful or adversarial. |
| Alternatives rejected | Collapse all undeclared text (OD02); Unicode White_Space folding |
| Depends on | E1-EQ-004 (D04) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-013 — D13: Which record is which in a pair?

| Field | Content |
| --- | --- |
| Problem | Which record is which in a pair? |
| Decision | Left = stored record, right = incoming ACTIVE candidate. Relations symmetric; action directional. |
| Why | OFFER_RESTORE and REVIEW depend on which side is stored. |
| Alternatives rejected | Unordered pairs |
| Depends on | E1-EQ-010 (D10) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-014 — D14: Precedence of admission outcomes

| Field | Content |
| --- | --- |
| Problem | Precedence of admission outcomes |
| Decision | Rows 1–10 of policy §6: candidate invalid → reject; stored-only invalid → review; version or undecidable → review; distinct → new; cross-bank → separate (any solution); conflict; incomplete; restore; duplicate. |
| Why | A total, ordered table leaves no case undefined and is checkable. |
| Alternatives rejected | Partial rules as in draft v1 |
| Depends on | E1-EQ-007 (D07), E1-EQ-013 (D13) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-015 — D15: Explanations versus assessable rubrics

| Field | Content |
| --- | --- |
| Problem | Explanations versus assessable rubrics |
| Decision | Scoring rule and accepted-answer set are part of solution identity. Free-text explanations are not. Draft v1 asked for "answer-key-only identity"; that question is OD15. |
| Why | Different scoring grades the same response differently. |
| Alternatives rejected | Exclude all solution prose; scoring as prompt (OD07) |
| Depends on | E1-EQ-002 (D02) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-016 — D16: Stimulus identity

| Field | Content |
| --- | --- |
| Problem | Stimulus identity |
| Decision | Follows a content digest; the locator is local like an option ID. Out of MCQ-first scope. |
| Why | A mutable locator could merge different diagrams. |
| Alternatives rejected | Compare locator strings |
| Depends on | E1-EQ-001 (D01) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-017 — D17: Tree child order

| Field | Content |
| --- | --- |
| Problem | Tree child order |
| Decision | Significant in v1; no child reordering. |
| Why | Reading "in sequence" from the text would be a classifier. |
| Alternatives rejected | Reorder under a flag, as for MCQ (OD11) |
| Depends on | E1-EQ-001 (D01) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-018 — D18: Option validity

| Field | Content |
| --- | --- |
| Problem | Option validity |
| Decision | Option texts must be unique after canonicalization. MCQ needs ≥ 2 options. |
| Why | Identical options are indistinguishable to students and break remapping. |
| Alternatives rejected | Raw-text uniqueness; 1-option MCQ |
| Depends on | E1-EQ-005 (D05) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-019 — D19: Annotation provenance

| Field | Content |
| --- | --- |
| Problem | Annotation provenance |
| Decision | APPROVED requires `approval.approvedBy` (a named human) and a date. AI reviews go to `history` only. Revisions keep previous labels. |
| Why | An AI-reviewed label must not read as human ground truth. |
| Alternatives rejected | `reviewStatus` alone |
| Depends on | E1-EQ-010 (D10) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-020 — OD01: Implementation scope

| Field | Content |
| --- | --- |
| Problem | Implementation scope |
| Decision | MCQ (SINGLE/MULTIPLE) only in 1.2–1.9 |
| Why | Smallest scope that exercises every identity rule |
| Alternatives rejected | Include short answer; include stimuli and trees |
| Depends on | E1-EQ-001 (D01) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-021 — OD02: Whitespace in undeclared text

| Field | Content |
| --- | --- |
| Problem | Whitespace in undeclared text |
| Decision | No trim or collapse; QE-014/015 relabelled DISTINCT |
| Why | Undeclared text may be code |
| Alternatives rejected | Treat as prose |
| Depends on | E1-EQ-012 (D12) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-022 — OD03: Equal prompt, conflicting key, other bank

| Field | Content |
| --- | --- |
| Problem | Equal prompt, conflicting key, other bank |
| Decision | SEPARATE_BANK, silent |
| Why | Cross-bank reporting needs authorization design |
| Alternatives rejected | Informational report |
| Depends on | E1-EQ-014 (D14) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-023 — OD04: Archive restore precedence

| Field | Content |
| --- | --- |
| Problem | Archive restore precedence |
| Decision | Confirmed: conflict > incomplete > restore > duplicate |
| Why | A restore must not hide a conflict |
| Alternatives rejected | Change the order |
| Depends on | E1-EQ-007 (D07), E1-EQ-009 (D09) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-024 — OD05: Contradictory `optionOrder` declarations

| Field | Content |
| --- | --- |
| Problem | Contradictory `optionOrder` declarations |
| Decision | REVIEW |
| Why | The policy cannot decide from the record |
| Alternatives rejected | DISTINCT |
| Depends on | E1-EQ-005 (D05) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-025 — OD06: Positional wording under IMMATERIAL

| Field | Content |
| --- | --- |
| Problem | Positional wording under IMMATERIAL |
| Decision | Import lint (closed, versioned pattern list) routes to REVIEW; QE-069 relabelled UNRESOLVED/REVIEW |
| Why | Prevents a false merge without a classifier |
| Alternatives rejected | Trust the author; per-option pinning |
| Depends on | E1-EQ-005 (D05), E1-EQ-024 (OD05) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-026 — OD07: Where the scoring rule lives

| Field | Content |
| --- | --- |
| Problem | Where the scoring rule lives |
| Decision | Solution: a difference is ANSWER_CONFLICT |
| Why | Same task, graded differently |
| Alternatives rejected | Prompt (DISTINCT) |
| Depends on | E1-EQ-015 (D15), E1-EQ-034 (OD15) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-027 — OD08: NBSP, zero-width, BOM

| Field | Content |
| --- | --- |
| Problem | NBSP, zero-width, BOM |
| Decision | Keep distinct |
| Why | No folding without a decision |
| Alternatives rejected | Canonicalize; reject |
| Depends on | E1-EQ-012 (D12) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-028 — OD09: Unsupported representation version

| Field | Content |
| --- | --- |
| Problem | Unsupported representation version |
| Decision | REVIEW |
| Why | No silent cross-version comparison |
| Alternatives rejected | REJECT_INVALID |
| Depends on | E1-EQ-008 (D08) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-029 — OD10: Semantic label definitions

| Field | Content |
| --- | --- |
| Problem | Semantic label definitions |
| Decision | Policy §2 adopted; QE-021, QE-023 RELATED; QE-038, QE-051 EQUIVALENT |
| Why | Labels follow the definitions |
| Alternatives rejected | Revise the definitions |
| Depends on | E1-EQ-006 (D06) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-030 — OD11: Unknown-order permutation: MCQ vs tree

| Field | Content |
| --- | --- |
| Problem | Unknown-order permutation: MCQ vs tree |
| Decision | Keep: MCQ REVIEW, tree DISTINCT |
| Why | Trees are out of scope; DISTINCT is merge-safe |
| Alternatives rejected | Align both to REVIEW |
| Depends on | E1-EQ-005 (D05), E1-EQ-017 (D17) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-031 — OD12: Stored key missing, candidate has one

| Field | Content |
| --- | --- |
| Problem | Stored key missing, candidate has one |
| Decision | INCOMPLETE |
| Why | Never fill a key silently; a key fill is a 1.8 lifecycle action |
| Alternatives rejected | Offer a key fill |
| Depends on | E1-EQ-014 (D14) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-032 — OD13: Decision Graph

| Field | Content |
| --- | --- |
| Problem | Decision Graph |
| Decision | Mirror these rulings into `docs/decisions/` (`E1-EQ-0xx`) after `design/01-question-database` merges |
| Why | DG-001 is not on `main` yet |
| Alternatives rejected | Keep the ADR only |
| Depends on | DG-001 |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-033 — OD14: Minimum MCQ option count

| Field | Content |
| --- | --- |
| Problem | Minimum MCQ option count |
| Decision | 2 |
| Why | A one-option MCQ is not a choice |
| Alternatives rejected | 3; none |
| Depends on | E1-EQ-018 (D18) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-034 — OD15: Answer-key-only identity

| Field | Content |
| --- | --- |
| Problem | Answer-key-only identity |
| Decision | Key plus assessable rubric |
| Why | Scoring and accepted answers change grading |
| Alternatives rejected | Key only |
| Depends on | E1-EQ-002 (D02) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-035 — OD16: Same value, different math syntax

| Field | Content |
| --- | --- |
| Problem | Same value, different math syntax |
| Decision | DISTINCT under `c_1`; QE-056 relabelled; revisit at 1.3 |
| Why | REVIEW would need a math detector |
| Alternatives rejected | REVIEW |
| Depends on | E1-EQ-004 (D04), E1-EQ-008 (D08) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-036 — OD17: `bodyKind` on new content

| Field | Content |
| --- | --- |
| Problem | `bodyKind` on new content |
| Decision | Required on every stem from the 1.2 contract on; undeclared records get T1 + T2 only |
| Why | Whitespace rules depend on the kind |
| Alternatives rejected | Optional, default PROSE; optional, no treatment |
| Depends on | E1-EQ-012 (D12), E1-EQ-021 (OD02) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-037 — OD18: Project license

| Field | Content |
| --- | --- |
| Problem | Project license |
| Decision | Deferred until 1.7, before the first runtime dependency ships |
| Why | Dev dependencies and selections do not need it |
| Alternatives rejected | Decide now (proprietary or open source) |
| Depends on | — |
| Status | APPROVED 2026-12-19 (deferral) |
| Owner | Divyam Anand (product owner) |

### E1-EQ-038 — OD19: Dependency selections

| Field | Content |
| --- | --- |
| Problem | Dependency selections |
| Decision | Native NFC + `isWellFormed`, `fast-check` 5.0.1 + `@fast-check/vitest` 0.6.2 (dev) at 1.2; `canonicalize` 5.1.0 + `node:crypto` SHA-256 at 1.7; exact-pinned, added in those milestones |
| Why | Verified in 1.1A Exps. B, D, E |
| Alternatives rejected | Reject or approve a subset |
| Depends on | E1-EQ-037 (OD18) (before 1.7) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-039 — OD20: QTI posture

| Field | Content |
| --- | --- |
| Problem | QTI posture |
| Decision | Own contracts with QTI vocabulary; qti3 only for future interchange |
| Why | qti3 misses 7 of 13 invalid MCQ pairs; no UNSPECIFIED |
| Alternatives rejected | QTI as the domain model |
| Depends on | E1-EQ-005 (D05), E1-EQ-011 (D11) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-040 — OD21: Mathematical parser

| Field | Content |
| --- | --- |
| Problem | Mathematical parser |
| Decision | Deferred: text-only identity in v1; re-evaluate Cortex or mathjs at 1.3 |
| Why | Canonical math parsing erases tasks |
| Alternatives rejected | Adopt one now |
| Depends on | E1-EQ-035 (OD16) |
| Status | APPROVED 2026-12-19 (deferral) |
| Owner | Divyam Anand (product owner) |

### E1-EQ-041 — OD22: Bounds on MULTIPLE selection

| Field | Content |
| --- | --- |
| Problem | Bounds on MULTIPLE selection |
| Decision | Not in v1: any non-empty subset; revisit at 1.4 |
| Why | No fixture or requirement needs bounds |
| Alternatives rejected | Add bounds now |
| Depends on | E1-EQ-011 (D11) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-042 — OD23: QE-095 has two invalid reasons

| Field | Content |
| --- | --- |
| Problem | QE-095 has two invalid reasons |
| Decision | Records changed to MULTIPLE; only DUPLICATE_KEY applies |
| Why | One reason per fixture |
| Alternatives rejected | Order the invalid reasons in §5 |
| Depends on | E1-EQ-018 (D18) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-EQ-043 — OD24: Ill-formed UTF-16

| Field | Content |
| --- | --- |
| Problem | Ill-formed UTF-16 |
| Decision | ILL_FORMED_TEXT reason in the 1.2 contract, checked with `isWellFormed` before T1 |
| Why | `canonicalize` throws on lone surrogates |
| Alternatives rejected | Add the reason and a fixture now |
| Depends on | E1-EQ-004 (D04), E1-EQ-038 (OD19) |
| Status | APPROVED 2026-12-19 (deferred to 1.2) |
| Owner | Divyam Anand (product owner) |
