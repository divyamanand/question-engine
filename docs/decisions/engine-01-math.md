# Engine 01 mathematical normalization decisions (E1-MN-0xx)

Decisions for milestone 1.3. E1-MN-001..015 mirror MD01..MD15 in the [1.3 ADR](../engine-01/1.3-adr-math-normalization.md), which holds the authoritative wording. If the two ever differ, the ADR wins and this file is corrected.

The product owner, Divyam Anand, ruled twice on 2026-12-19.

1. **First ruling:** MD01–MD10 approved with twelve refinements, which are folded into the decisions below. MD11 records refinement 12.
2. **Second ruling:** MD10–MD13 and MD15 approved as proposed, including the N3 command aliases and the minus-sign mapping. MD14 was revised.

E1-MN-014, the first MD14 proposal, is superseded by E1-MN-016, which now mirrors MD14.

None of these decisions activates c_2 or upgrades persisted identities (MD01).

### E1-MN-001 — MD01: Introduce representation version c_2

| Field | Content |
| --- | --- |
| Problem | Notation-only math differences are DISTINCT under c_1 (OD16). Any new canonical transformation changes the canonical form, so D08 requires a new version. |
| Decision | Specify c_2 as a new representation version. c_1 and its 97 frozen fixture labels are unchanged. Specifying c_2 does not authorize activating it, and does not authorize upgrading existing persisted identities. Activation is a separate future decision (1.9). |
| Why | D08: never compare across versions silently. OD09: a version mismatch goes to REVIEW. |
| Alternatives rejected | Text-only identity forever (merge-safe, but it misses notation-only duplicates); changing c_1 in place (breaks the frozen labels and D08) |
| Depends on | E1-EQ-008 (D08), E1-EQ-028 (OD09), E1-EQ-035 (OD16) |
| Status | APPROVED 2026-12-19 (refinement 1) |
| Owner | Divyam Anand (product owner) |

### E1-MN-002 — MD02: Math is only what the author declares

| Field | Content |
| --- | --- |
| Problem | Parsers cannot tell prose from math. Cortex parses `What is 2 + 3?` as a product of letters (1.1A L-7). |
| Decision | Math normalization applies only inside explicitly declared spans. Math is never detected. |
| Why | Detection would be a classifier, and every false detection rewrites prose. |
| Alternatives rejected | Heuristic or parser-based detection |
| Depends on | E1-MN-001 |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-MN-003 — MD03: Declaration by `mathMarkup: LATEX_INLINE` and `\(…\)`

| Field | Content |
| --- | --- |
| Problem | How an author declares spans |
| Decision | A prompt-level field, `mathMarkup: "LATEX_INLINE"`, enables recognition of `\(…\)` spans. The field is part of prompt identity. Escaping, unmatched delimiters, nested delimiters and literal backslashes must be defined deterministically (the specific rules are MD12). |
| Why | `\(…\)` is the standard inline delimiter in LaTeX, MathJax and KaTeX. Unlike `$…$`, it does not clash with currency. |
| Alternatives rejected | `$…$`; a structured segment array in the contract; a whole-body MATH kind |
| Depends on | E1-MN-002 |
| Status | APPROVED 2026-12-19 (refinement 2) |
| Owner | Divyam Anand (product owner) |

### E1-MN-004 — MD04: Stem and option text, respecting `bodyKind`

| Field | Content |
| --- | --- |
| Problem | Where spans may appear |
| Decision | In stem text and option text. `bodyKind` is respected, and code literals are never interpreted as math (the specific rule is MD15). |
| Why | Notation differences in MCQ options are common, and code must keep T1 + T2 only (D12). |
| Alternatives rejected | Stem only |
| Depends on | E1-MN-003, E1-EQ-012 (D12), E1-EQ-036 (OD17) |
| Status | APPROVED 2026-12-19 (refinement 3) |
| Owner | Divyam Anand (product owner) |

### E1-MN-005 — MD05: Input syntax inside spans

| Field | Content |
| --- | --- |
| Problem | Which syntax a span may contain |
| Decision | A closed LaTeX subset plus explicitly enumerated Unicode math symbols. Unicode superscripts and vulgar fractions are deferred (MD06). |
| Why | LaTeX is the common authoring and interchange notation. A closed subset keeps behaviour testable. |
| Alternatives rejected | ASCII calculator syntax (mathjs style); both syntaxes |
| Depends on | E1-MN-003 |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-MN-006 — MD06: A closed, versioned allowlist of notation transformations

| Field | Content |
| --- | --- |
| Problem | Which notation changes are canonical |
| Decision | Only the transformations in a closed, versioned allowlist (`MN-1`): whitespace removal where it cannot change token boundaries; redundant braces around supported single-token exponents; explicitly enumerated command-to-symbol mappings. Unicode superscript and vulgar-fraction conversions (`x²` = `x^2`, `½` = `\frac{1}{2}`) are deferred until their contracts and boundary cases are designed and approved. The decision makes no claim of renderer-independent visual equivalence. Never canonical: evaluation, commutative reordering, associative regrouping, simplification, unit conversion, algebraic equivalence, implicit-multiplication rewriting. |
| Why | Each allowlisted rule is individually reviewable and testable. A general "same rendering" rule depends on a renderer and cannot be verified. |
| Alternatives rejected | A general rendering-equivalence rule (the first proposal of MD06); unifying different glyphs with the same meaning (`×` = `*` = `·`, `/` = stacked fraction) |
| Depends on | E1-MN-005, E1-EQ-004 (D04), E1-EQ-006 (D06) |
| Status | APPROVED 2026-12-19 (refinements 4–7) |
| Owner | Divyam Anand (product owner) |

### E1-MN-007 — MD07: MALFORMED_MATH

| Field | Content |
| --- | --- |
| Problem | Declared spans that are structurally broken |
| Decision | A new invalid reason, MALFORMED_MATH, covers invalid delimiter structure and malformed supported syntax. The boundary between malformed and unsupported input must be explicit (the specific boundary is MD14). |
| Why | A declared but broken span is an authoring error, like BLANK_STEM. Rejecting it with a reason is deterministic. |
| Alternatives rejected | Falling back to plain-text comparison |
| Depends on | E1-MN-003, E1-EQ-018 (D18) |
| Status | APPROVED 2026-12-19 (refinement 8) |
| Owner | Divyam Anand (product owner) |

### E1-MN-008 — MD08: Unsupported spans are opaque

| Field | Content |
| --- | --- |
| Problem | Well-formed spans that use syntax outside the allowlist |
| Decision | Such a span is kept as one opaque unit after T1 and T2. Its supported-looking subexpressions are not partly normalized. |
| Why | This is total and merge-safe: only an identical span matches. |
| Alternatives rejected | INVALID (blocks legitimate content); REVIEW (needs a pair-level trigger); partial normalization |
| Depends on | E1-MN-006 |
| Status | APPROVED 2026-12-19 (refinement 9) |
| Owner | Divyam Anand (product owner) |

### E1-MN-009 — MD09: No parser dependency

| Field | Content |
| --- | --- |
| Problem | Whether to adopt Cortex or mathjs (OD21 re-evaluation) |
| Decision | A small, dependency-free tokenizer and restricted validator behind a replaceable `MathNotationNormalizer` port. No general-purpose LaTeX parser or computer algebra system. |
| Why | Each parser's built-in unifications (`\frac` = `/`, `\times` = `\cdot`) would decide equivalence for us. Cortex is pinned to 0.173.0 on Node 24. mathjs reads no LaTeX. See the [parser comparison](../engine-01/1.3-parser-comparison.md). |
| Alternatives rejected | Cortex 0.173.0 `canonical:false`; mathjs 15.3.0; unified-latex |
| Depends on | E1-EQ-040 (OD21; this node records the 1.3 re-evaluation it called for) |
| Status | APPROVED 2026-12-19 (refinement 10) |
| Owner | Divyam Anand (product owner) |

### E1-MN-010 — MD10: Pipeline order and boundary-preserving prose whitespace

| Field | Content |
| --- | --- |
| Problem | How math normalization composes with 1.2's T1–T3 |
| Decision | Order: ILL_FORMED_TEXT check, T1, T2 over the whole text, then span segmentation, then math normalization inside spans, then T3 on prose. T3 collapses runs inside each prose segment, but trims only the two ends of the whole text. A prose fragment is never trimmed independently, so its spacing relative to an adjacent span is preserved. |
| Why | Trimming each fragment would merge `is \(x\) .` with `is \(x\).`. |
| Alternatives rejected | Math before NFC; per-fragment T3 |
| Depends on | E1-MN-004, E1-EQ-012 (D12), E1-EQ-043 (OD24) |
| Status | APPROVED 2026-12-19 (refinement 11; specifics confirmed by the second ruling) |
| Owner | Divyam Anand (product owner) |

### E1-MN-011 — MD11: Segmented canonical representation

| Field | Content |
| --- | --- |
| Problem | Concatenating normalized pieces into one string could make different inputs collide |
| Decision | A declared text's c_2 canonical form is a typed list of PROSE, MATH and OPAQUE segments, never a concatenated string. |
| Why | Concatenation is ambiguous. A typed structure is injective, and JCS (1.7) serializes it deterministically. |
| Alternatives rejected | Re-serializing to one LaTeX string |
| Depends on | E1-MN-008, E1-MN-010 |
| Status | APPROVED 2026-12-19 (refinement 12; specifics confirmed by the second ruling) |
| Owner | Divyam Anand (product owner) |

### E1-MN-012 — MD12: Escaping and delimiter rules

| Field | Content |
| --- | --- |
| Problem | Refinement 2 requires deterministic escaping, unmatched and nested delimiter handling, and literal backslashes |
| Decision | In declared prose, `\\` is a literal backslash, `\(` opens a span, and any other backslash is MALFORMED_MATH (INVALID_ESCAPE). `\)` outside a span is UNMATCHED_CLOSE. Inside a span, control sequences are read atomically: `\)` closes, `\(` is NESTED_SPAN, end of text is UNTERMINATED_SPAN, and an empty or whitespace-only span is EMPTY_SPAN. Rules in requirements §4. |
| Why | Strict escapes mean no two sources decode to the same prose, so decoding introduces no hidden equivalence. |
| Alternatives rejected | A lenient backslash (`\x` read as literal), which merges `C:\x` with `C:\\x` |
| Depends on | E1-MN-003, E1-MN-007 |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-MN-013 — MD13: Allowlist `MN-1` and supported grammar

| Field | Content |
| --- | --- |
| Problem | The exact contents of the closed allowlist and grammar |
| Decision | Transformations N1–N3 and the token, command and symbol tables in requirements §5–§6, versioned as `MN-1`. |
| Why | It enumerates refinement 5 and nothing more. |
| Alternatives rejected | Larger sets, such as `\left`/`\right`, spacing commands, subscript brace removal, `\dfrac`. These are deferred, not rejected forever. |
| Depends on | E1-MN-006 |
| Status | APPROVED 2026-12-19, including the command aliases (`\le`/`\leq`, `\ge`/`\geq`, `\ne`/`\neq`) and the minus mapping (`-` = U+2212) |
| Owner | Divyam Anand (product owner) |

### E1-MN-014 — MD14: Malformed versus unsupported boundary

| Field | Content |
| --- | --- |
| Problem | Refinement 8 requires an explicit validation boundary |
| Decision | Three ordered stages, where the first failing stage decides. (1) Structure: delimiters and brace balance → MALFORMED_MATH. (2) Lexicon: any command or character not in `MN-1` → OPAQUE. (3) Grammar of the supported constructs → MALFORMED_MATH. |
| Why | Deterministic and total. A span with unknown syntax is never rejected for grammar the validator does not understand. |
| Alternatives rejected | Grammar checks before the lexicon (would reject valid LaTeX the validator cannot read) |
| Depends on | E1-MN-007, E1-MN-008 |
| Status | SUPERSEDED by E1-MN-016, 2026-12-19 (the owner directed that valid syntax outside the grammar be OPAQUE) |
| Owner | pending review |

### E1-MN-015 — MD15: `mathMarkup` requires a PROSE stem

| Field | Content |
| --- | --- |
| Problem | Refinement 3: never read code literals as math |
| Decision | `mathMarkup` is valid only when the stem declares `bodyKind: PROSE`. Otherwise the record is INVALID with the reason MATH_MARKUP_NOT_PROSE. Option text follows the prompt's declaration. Inline code spans inside prose remain undefined (QE-024 deferral), so authors must not mix code and declared math in one text. |
| Why | A CODE or undeclared stem may be code, and recognizing `\(` there would rewrite a program. |
| Alternatives rejected | Silently ignoring the declaration for CODE (an invisible no-op); per-option kinds (new contract surface) |
| Depends on | E1-MN-004, E1-EQ-036 (OD17) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner) |

### E1-MN-016 — MD14 (revised): Malformed input versus valid syntax outside the `MN-1` grammar

| Field | Content |
| --- | --- |
| Problem | E1-MN-014 made every grammar mismatch MALFORMED, so valid LaTeX such as `\frac12`, `x^12`, `x^-1`, `^2` and `{}` would make a question INVALID |
| Decision | Ordered stages: (0) contract; (1) structure → MALFORMED_MATH; (2) lexicon → OPAQUE; (3) construct completeness → MALFORMED_MATH, only for MISSING_SCRIPT_ARGUMENT, DOUBLE_SCRIPT and MISSING_COMMAND_ARGUMENT; (4) `MN-1` grammar fit → OPAQUE with an `OUTSIDE_GRAMMAR` diagnostic. The allowlist stays closed. Requirements §7 |
| Why | Owner direction, 2026-12-19: prefer OPAQUE for valid-but-unsupported syntax, and keep rejecting broken delimiters, unbalanced braces and genuinely malformed supported constructs. OPAQUE is merge-safe |
| Alternatives rejected | Grammar mismatch as MALFORMED (E1-MN-014); expanding the grammar to read more forms (the allowlist stays closed) |
| Depends on | E1-MN-007, E1-MN-008, E1-MN-013 |
| Supersedes | E1-MN-014 |
| Status | Direction APPROVED 2026-12-19; the closed malformed list (stage 3) is PROPOSED for confirmation |
| Owner | Divyam Anand (product owner) for the direction; list pending review |
