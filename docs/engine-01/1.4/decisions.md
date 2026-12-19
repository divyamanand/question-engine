# 1.4 — Proposed decisions and owner packages

All decisions here are **PROPOSED**, not owner rulings. They supplement but do not supersede D01–D19, OD01–OD24, the database decisions, or 1.3. Owner: Divyam Anand. Coordination of Decision Graph IDs and index entries belongs to the integration session.

| ID | Decision and rationale | Alternative / consequence |
| --- | --- | --- |
| PD01 | Strict, independently versioned MCQ envelope with explicit mode/order; `solution: null` alone is unknown. Reject unknown fields rather than silently drop potentially assessable information. | Permissive passthrough risks omitted identity fields; QTI as the internal model conflicts with OD20. |
| PD02 | Only `timeLimitSeconds` is initially supported as a required assessment constraint; absence is significant. Positive integer seconds, max 86,400. No custom selection bounds: MULTIPLE is any non-empty subset (OD22). | min/max would change the task, needs an approved new policy and representation; arbitrary constraints cannot be safely projected. |
| PD03 | Option blankness is invalid; reject blank IDs and constraint objects with no fields. IDs and operational text use U8 bounds. Treat omitted rubric and explicit EXACT_MATCH as distinct pending 1.6. | Coalescing rubric assumptions could hide conflicts; accepting empty option text creates a non-visible choice. |
| PD04 | Structural, normalization and domain issues are distinct; return a deterministic bounded issue list. Unsupported schema/representation routes REVIEW; unsupported question type in recognized schema is proposed INVALID. | A single error precedence would create a new policy after OD23 deliberately avoided one. |
| PD05 | U8 size budgets below apply before normalization; mathematical parser complexity is separate and belongs to 1.3/1.7. | Unbounded input risks resource exhaustion; arbitrary parser-depth cap would conflict with 1.3's standalone 100,000-depth test. |
| PD06 | U15 closed lint list below emits local diagnostics and triggers pairwise REVIEW only when a relevant stored match exists. | Rejecting a lone candidate prevents a false merge but also blocks authoring; trusting it during comparison risks false merge. |

## U8 — owner decision: input budgets

**Recommendation:** adopt the following content-schema-1 budgets as initial operational guardrails, then measure actual corpus distribution, latency, memory and canonical output size before tightening or adding any database CHECK. They are provisional estimates, not claims based on a measured production corpus. Byte counts are UTF-8 bytes of the decoded string **before normalization**; test well-formed UTF-16 first, then encode. For JSON container budgets, measure UTF-8 bytes of a compact JSON serialization of the decoded value with object keys sorted by UTF-16 code-unit order and ECMAScript JSON.stringify string escaping, including keys, punctuation and escapes; do not count transport whitespace. The HTTP parser separately needs a bounded raw request body and nesting guard, set at the API boundary before JSON parsing. Proposal: 512 KiB request bytes and depth 16; these are transport caps, not identity rules, and require integration review.

| Content | Proposed max | Rationale and boundary |
| --- | --- | --- |
| Stem | 32 KiB | Accommodates long passages, code and equations, roughly several textbook pages; 32,768 passes, 32,769 fails. |
| Options | 2–32 | 2 is OD14; 32 allows unusually long lists while bounding per-record comparisons and sorting. It is not a MULTIPLE choice selection bound. |
| One option | 8 KiB | Enough for a paragraph or substantial code; 32 × 8 KiB caps option text at 256 KiB. |
| Solution object | 8 KiB compact JSON | At most 32 references, each ID at most 64 UTF-8 bytes; space remains for a small closed scoring field. No arbitrary nested rubric. |
| Explanation body | 64 KiB | Allows multi-page worked explanation; no identity impact. |
| Metadata object | 8 KiB compact JSON | Limits descriptive tags/provenance and key overhead; each string ≤ 1 KiB, each array ≤ 32 strings; sourceRef ≤ 1 KiB. No unbounded attributes. |
| IDs and bank/record IDs | 64 / 256 bytes respectively | 64 per option ID bounds key payload; scope IDs can be longer opaque identifiers. Nonempty after the blank check. |
| Declared inline math | shares the containing stem/option cap; max 32 KiB stem or 8 KiB per option | Count source bytes including delimiters once, not again as extra content. 1.3 controls syntax/segments; no arbitrary embedded AST is accepted in this contract. |
| Whole decoded envelope | 384 KiB compact JSON | Bounds cumulative metadata and escaping overhead; independent of individual maxima. Its boundary is checked on the actual decoded envelope, not an assumed sum. |

These budgets permit a long history passage, code fragments and worked algebra while bounding worst-case decoding, normalization, storage and sort work. All limits inclusive; each array/string and the aggregate must pass. Canonical output can expand through typed segments and escaping, so the source cap is **not** a proven canonical-byte bound. 1.7 must measure and bound canonical serialization without changing accepted semantics; 1.3 retains its own iterative implementation and standalone depth/complexity tests. No parser depth restriction is imposed on the standalone 1.3 API. If a valid contract input's canonical output cannot be handled, do not truncate or silently change identity; return a documented operational failure and resolve the versioned policy. Owner may choose other measured budgets or defer them, but implementation is blocked until decided.

## U15 — owner decision: versioned positional lint

**Recommendation PL-1:** scan each normalized option body (not the stem, answer, explanation, or metadata), only when `optionOrder` is IMMATERIAL. Match the complete option body against the following **closed** English patterns. This conservatively preserves OD06's option-text scope. Scan after applicable normalization; for c₂, until a reviewable deterministic plain-text view of segmented math is specified, scan the T1/T2 source with prose trimming/collapsing applied to the whole option for lint only; never feed that view into identity. Use ASCII case-insensitive matching only, not locale case-folding; ASCII spaces/tabs are normalized to one space for this lint only, and trim those characters at the ends. Do not remove punctuation except the optional final period shown below. Unicode, line breaks and other punctuation are literal. `A`–`Z` mean ASCII letters and `[0-9]+` ASCII digits; regex anchors require the whole body. Patterns are specified as regex source, with ASCII `i` flag, no global flag:

| ID | Pattern | Catches |
| --- | --- | --- |
| PL-1A | `^(all|none) of the above\.?$` | “All of the above”, “None of the above.” |
| PL-1B | `^(all|none) of the below\.?$` | explicit below references |
| PL-1C | `^both (option )?[a-z] and (option )?[a-z]\.?$` | “Both A and B”, “both option A and option B” |
| PL-1D | `^(option|choice) ([a-z]|[0-9]+) (above|below)\.?$` | “option 2 above”, “choice B below” |
| PL-1E | `^the (first|second|third|fourth|last) (option|choice)\.?$` | “the first option” |

Each match yields pattern ID and option path, never rewrites content. Pattern table and normalization are part of the representation recipe and must be pinned; changing them requires an approved representation-version change (D08/E1-DB-021). Record PL-1 in the recipe rather than allow a mutable global list. The same proposed PL-1 is specified for c₁ and future c₂; approval/integration must resolve whether c₁'s recipe has already been frozen without the list before release. No c₂ activation is implied.

Deliberate misses include paraphrases, “all the preceding answers”, references inside a longer sentence, plural or translated forms, ordinal forms outside the table, stem references, and mixed Unicode/line breaks. This closed list trades recall for reproducibility; authors should declare meaningful ordering if positions matter. False positives are possible (e.g. the literal phrase is a topic of a language question): display the finding and allow manual review of the original item; no automatic clearing, relabeling or automatic merge. No heuristic classifier or LLM is used.

A lone valid candidate receives a diagnostic, **not REVIEW solely because of PL-1**. When an authorized relevant stored match is found through exact or order-probe retrieval, a finding on either side under IMMATERIAL makes the pair UNRESOLVED/REVIEW (OD06), subject to approved higher precedence for invalid input and version mismatch. The later service defines the authorized candidate set and handles concurrency; a lack of a found match is not proof that wording is safe. Pairwise integration must not discard the diagnostic before comparison. MEANINGFUL and UNSPECIFIED do not trigger this specific lint; their other order rules remain. The order probe is advisory and has a documented concurrent-miss limitation (E1-DB-015). An alternative is REVIEW even for a lone candidate, which catches risk earlier but changes the default U15 workflow and imposes review on false positives. Owner must explicitly choose.

## Owner response requested

1. Approve or change U8 budgets and counting, including transport limits and blank-option rule.
2. Approve or change PL-1 exact patterns, normalization and U15 match-only routing, including the c₁ recipe integration question.
3. Approve PD01–PD06, initial scoring scope, unsupported-type mapping, and the proposed fixture labels; name the approver and date. Confirm OD22 remains any non-empty subset.
4. Review the 1.3 MD14 malformed list and MN corpus separately; 1.4 does not approve them.
