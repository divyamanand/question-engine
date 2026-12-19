# Engine 01 text normalization decisions (E1-TN-0xx)

Milestone 1.2. These nodes rule the contract points C1–C8 in [1.2-text-normalization.md](../engine-01/1.2-text-normalization.md#3-contract-points-for-owner-review). They refine, and never override, policy §3 T1–T3 and the 1.1 rulings mirrored in [engine-01-equivalence.md](engine-01-equivalence.md).

### E1-TN-001 — T3 trims and collapses only U+0020 and U+0009 (C1–C3)

| Field | Content |
| --- | --- |
| Problem | Policy §3 T3 says "trim the ends and collapse runs" without saying whether line feeds at the ends count, what happens next to a line break, or whether one tab is a run. |
| Decision | For `PROSE` only: every run of one or more `[ \t]` becomes one U+0020, then one U+0020 is removed from each end of the whole text. LF is never removed: `"\nA\n"` stays, `"a  \n  b"` becomes `"a \n b"`, `"a\tb"` becomes `"a b"`. |
| Why | D12: no code point other than U+0020/U+0009 is whitespace in v1. Owner sign-off: "T3 as written, with no stripping around line breaks". |
| Alternatives rejected | Trim LF at the ends (contradicts D12); strip spaces around LF (the 1.1A probe's behaviour, rejected at sign-off); `String.prototype.trim` or `\s` (fold NBSP, BOM, U+2028, U+3000 against OD08). |
| Depends on | E1-EQ-012 (D12), E1-EQ-021 (OD02), E1-EQ-027 (OD08) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner), in the 1.2 session |

### E1-TN-002 — `bodyKind` is enforced by the 1.4 schema; 1.2 has no default kind (C4, C5)

| Field | Content |
| --- | --- |
| Problem | OD17 requires `bodyKind` on new stems, but 1.2 has no record contract to enforce it in. |
| Decision | `normalizeText` takes `kind: 'PROSE' \| 'CODE' \| 'UNDECLARED'` with no default, so a caller must state `UNDECLARED` for legacy stems. Option texts are always `UNDECLARED`. The 1.4 payload schema requires `bodyKind` on new stems and maps legacy records to `UNDECLARED`. |
| Why | The normalizer stays a pure text function; record validation belongs with the payload contract. QE-092 and QE-093 fix the option-text behaviour. |
| Alternatives rejected | An optional kind with an implicit default (a forgotten kind silently changes identity); a `requireBodyKind` validator in 1.2 (record validation before the 1.4 contract exists). |
| Depends on | E1-EQ-036 (OD17), E1-TN-001 |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner), in the 1.2 session |

### E1-TN-003 — Failure modes: ILL_FORMED_TEXT is a result; a bad version or kind throws (C6)

| Field | Content |
| --- | --- |
| Problem | How the normalizer reports ill-formed text, an unsupported representation version and an unknown kind. |
| Decision | Ill-formed UTF-16 returns `{ ok: false, reason: 'ILL_FORMED_TEXT' }`, checked with `isWellFormed` before T1. A `representationVersion` other than `1` throws `RangeError`; a kind outside the three throws `TypeError`; the version is checked first. Results are frozen. |
| Why | ILL_FORMED_TEXT is a §5 validity reason that 1.4 reports per side. A bad version or kind cannot pass 1.4 validation, so reaching the normalizer with one is a programming error that must not yield a canonical form. |
| Alternatives rejected | Throwing for ill-formed text; returning a reason no policy defines for version or kind. |
| Depends on | E1-EQ-043 (OD24), E1-EQ-008 (D08) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner), in the 1.2 session |

### E1-TN-004 — Only CRLF and CR are line endings in v1 (C7)

| Field | Content |
| --- | --- |
| Problem | Unicode has other line separators: NEL (U+0085), U+2028, U+2029, VT and FF. |
| Decision | T2 maps CRLF and lone CR to LF only. NEL, U+2028, U+2029, VT and FF are preserved in every kind. |
| Why | D12 names CRLF/CR only; folding others would be a new transformation. |
| Alternatives rejected | Unicode line-boundary folding (UAX #14 mandatory breaks). |
| Depends on | E1-EQ-012 (D12) |
| Status | APPROVED 2026-12-19 |
| Owner | Divyam Anand (product owner), in the 1.2 session |
