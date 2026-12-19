# Engine 01 — Subproblem 1.1A: Open-source feasibility

Status: **research report, 2026-12-19; re-run against the revised dataset (§2.2) and the final owner-approved dataset (§2.3) the same day.** The owner ruled on its recommendations on 2026-12-19 (OD17–OD24 in `docs/engine-01/1.1-adr-equivalence.md`). The selections are approved, but no library is added until its milestone. Nothing here approves a dependency, changes the 1.1 policy or labels, or authorizes implementation. No library has been added to the application. Every "Adopt" below is a recommendation that still needs owner and architecture approval (see §11).

| Item | Value |
| --- | --- |
| Starting commit | `0cfa4fd04ed7bae7461c0202a96c70f987e93dce` |
| Branch | `research/01-1a-open-source-feasibility` |
| Inputs read | `docs/product-charter.md`, `docs/engine-01/1.1-equivalence-policy.md`, `fixtures/engine-01/1.1/*` at `0cfa4fd` (59 PROPOSED pairs, read-only; `pairs.json` sha256 `51d84ee8…72b5`, enforced by `experiments/lib.mjs`) |
| Re-run | Against the revised 97-pair dataset of PR #2: commit `bf6e16d0e60e24308acd3911a2d64ad34b02741a`, `pairs.json` sha256 `82b13765…66b3`. Outputs in `results/dataset-bf6e16d/`. Results and every changed conclusion are in §2.2. Owner decisions are now tracked as OD01–OD24 in `docs/engine-01/1.1-owner-approval.md`; §11 maps this report's items onto them |
| Experiment workspace | `research/engine-01-1a/` (own `package.json` and lockfile; not covered by root `tsconfig`, Vitest projects, ESLint or Prettier globs) |
| Runtime for every experiment | Node 24.22.2 (V8 13.6.233.17, Unicode 17.0, ICU 78.3), darwin-arm64 (from `results/*.json → environment`). Matches `.nvmrc` = 24 |
| Raw outputs | `research/engine-01-1a/results/*.json` (inputs, outputs, versions; timings vary per run) |

## 1. Summary

| Candidate | Engine 1 role | Recommendation | Main reason |
| --- | --- | --- | --- |
| Native `String.prototype.normalize` (NFC), `isWellFormed` | Text canonicalization (1.2) | **Adopt** | NFC plus prose-only whitespace treatment matched 21/21 text fixtures (Exp. B). On the revised dataset the policy's own rule (D12) matches 25/27; the two misses are the DISPUTED QE-014/015 (§2.2). Zero dependencies |
| `canonicalize` 5.1.0 (RFC 8785) | Canonical serialization (1.7) | **Adopt** | 6/6 upstream RFC vectors, 26/26 Appendix B numbers, rejects lone surrogates (Exp. D). Zero dependencies, 36 KB |
| `node:crypto` SHA-256 | Fingerprint digest (1.7) | **Adopt** | Same digest from `node:crypto`, WebCrypto and the system `shasum`/`openssl` (Exp. D) |
| `fast-check` 5.0.1 (+ `@fast-check/vitest` 0.6.2) | Property, metamorphic and boundary tests (1.2–1.9) | **Adopt (dev-only)** | Works with Vitest 4.1.12. Found and reported a seeded counterexample for a wrong canonicalizer (Exp. E) |
| QTI 3 via `@longsightgroup/qti3-core` 0.13.4 | Question representation | **Adapt a subset as vocabulary; Reference for the library; retain our own domain contracts** | QTI cannot encode UNSPECIFIED order. qti3 caught 3 of 6 invalid MCQ fixtures (6 of 13 on the revised dataset, §2.2) and silently turns a schema-invalid empty key into "no key" (Exp. A). The library is single-maintainer, 7 months old |
| Cortex Compute Engine 0.173.0 | Limited math representation (1.3) | **Adapt, deferred and conditional** (only `canonical:false`, only for explicitly delimited LaTeX spans, only after the 1.3 math-syntax decision) | The default canonical parse erased 9 of 19 task distinctions, e.g. `2+3` → `5`. Non-canonical parse kept 19 of 19. It also parses prose as "valid" math (Exp. C). `mathjs` 15.3.0 is the alternative if 1.3 chooses ASCII math syntax (§5.3.1) |
| `json-canonicalize` 3.0.1 | Alternative JCS | **Reject** | Accepts lone surrogates, which RFC 8785 requires to be rejected (Exp. D) |
| Question Commons (`@teacherdotdev/question-commons` 0.3.1) | Import formats | **Reference only** (future import adapter, not Engine 1) | No option IDs, no order semantics, cannot represent a missing answer key |
| Moodle question bank | Lifecycle design | **Reference only** (GPL-3.0+) | Good model for entry, immutable version and status. Its restore hash is not usable for identity (§5.6) |
| STACK | Math-equivalence vocabulary | **Reference only** (GPL-3.0+; needs a Maxima server) | Its ladder of answer tests is useful vocabulary for future math levels |
| Numbas | Template/math reference | **Reference only** for Engine 1 (Apache-2.0) | Browser runtime, not a Node library. Its JME comparison merges `2+3` and `3+2` |

Custom educational domain logic stays ours (§7). That covers the MCQ prompt and answer contracts, option-ID remapping, order semantics, invalid-input rules, prose/code/math body kinds, math-span extraction, fingerprint projection, conflict/incomplete/restore precedence, versioning and persistence.

No percentage of reused code is claimed. No defensible denominator exists before the 1.2–1.9 designs exist.

## 2. Method and reproducibility

1. Collected repository and registry metadata with `gh api repos/<owner>/<repo>` and `npm view <pkg>` on 2026-12-19 (§3).
2. Read the source of shallow clones pinned to the commits below. The Moodle/STACK, Numbas and Question Commons reviews were delegated to read-only sub-agents. Their notes are in `research/engine-01-1a/source-reviews/`, with file:line evidence. I spot-checked two claims against the source: the Moodle restore hash, and the Question Commons rule requiring at least one correct choice.
3. Ran experiments A–E, an alternatives probe (C2) and timings in `research/engine-01-1a/` with exact-pinned versions.
4. Scanned the npm registry for better alternatives (§5.7). Reproduced all results from a clean clone with `npm ci` (§2.1).

| Source | Commit |
| --- | --- |
| QFlowLearn/qti3 | `cca6efafc65ca53d0378bec7b4a87a2b9e2c2ea2` |
| cortex-js/compute-engine | `32bd3b94ed84deda73ab2ad09f4ca73b475e25a5` |
| erdtman/canonicalize | `31fb117afde3ef305b2e1d99bde539bf6300bc62` |
| moodle/moodle (sparse: question subsystem) | `a8cfae9d7aa3eab9c4771e5f667eef0f60c92b2c` |
| maths/moodle-qtype_stack | `db703707e3764620985ad06d006c07d7c3f63521` |
| numbas/Numbas | `2f3a0d33ead5b392626096f23fd2b887660d195f` |
| Question Commons library (alisabzevari1359-prog/question-commons) | `15fb9b1630c487d728d1dbde0f1808d4bb095b54` |
| Question Commons site (teacherdotdev/questioncommons) | `4c6f4c9f909665f14dfaf36c8385056264b39deb` |
| RFC 8785 vectors (cyberphone/json-canonicalization) | `32a48195b9b20fe67b1795e39e4509f14d860b45` |

To reproduce:

```sh
cd research/engine-01-1a
nvm use 24            # experiments were run on 24.22.2
npm ci
npm run all           # runs A, B, C, C2, D, E and the timings; rewrites results/*.json
```

| Script | Command | Output |
| --- | --- | --- |
| A. QTI representation | `npm run exp:a` | `results/a-qti-representation.json` |
| B. Unicode/text | `npm run exp:b` | `results/b-unicode-text.json` |
| C. Cortex math | `npm run exp:c` | `results/c-cortex-math.json` |
| C2. Math parser alternatives | `npm run exp:c2` | `results/c2-math-alternatives.json` |
| D. JCS + hashing | `npm run exp:d` | `results/d-jcs-hashing.json` |
| E. fast-check | `npm run exp:e` (Vitest 4.1.12) | `results/e-fast-check.json` |
| Timings | `npm run exp:perf` | `results/perf.json` |

### 2.1 Reproduction check

On 2026-12-19, the branch was cloned into an empty directory and `npm ci && npm run all` was run (Node 24.22.2). The run exited 0. `git diff` against the committed `results/` showed changes **only in timing fields**: `c-cortex-math.json → timing`, `d-jcs-hashing.json → throughput` and `perf.json`. Every label, MathJSON tree, canonical string and digest was byte-identical.

`npm ci` prints `EBADENGINE` warnings for `ce-latest` and Cortex's dependency tree. `ce-latest` is an npm alias of Cortex 0.228.0, installed only to measure version drift. See §3.2.

### 2.2 Re-run against the revised dataset (`bf6e16d`)

Command, from `research/engine-01-1a/` on Node 24.22.2:

```sh
FIXTURES_REV=bf6e16d0e60e24308acd3911a2d64ad34b02741a \
FIXTURES_SHA256=82b13765ba5b5d08c6d146dfc9c7e9f75f0cbb78e6165e3c0aacf9c940e266b3 \
RESULTS_DIR=results/dataset-bf6e16d npm run all
```

Harness changes for the re-run (the baseline outputs in `results/` are unchanged apart from timings and the added fields):

| Experiment | Change |
| --- | --- |
| A | Selects every MCQ pair (41) instead of a fixed list of 19. QE-049/050 stay out: bank and version rules are outside QTI. QTI `cardinality` comes from `prompt.selectionMode` when declared (D11); before, it was derived from the key |
| B | Selects text-only pairs structurally (27). Adds the policy as written (D12: T1 + T2 on all text, T3 only on declared PROSE) and a variant that also strips spaces around LF. Adds a section for pairs that differ only in option text (3) |
| D | The JCS differential covers every record (194) instead of the first 59 pairs |
| C, C2, E | No fixture input; re-run unchanged |

Results:

| Check | Baseline (59 pairs) | Revised (97 pairs) | Reading |
| --- | --- | --- | --- |
| B, NFC + ws (prose only), this report's earlier winner | 21/21 | **26/27** | Fails QE-078 (CRLF in code). The rule skipped line endings in code; D12/T2 normalizes them everywhere |
| B, D12 as written | 19/21 | **25/27** | Fails only QE-014/015, which are DISPUTED: they declare no `bodyKind`, so T3 does not apply. With the OD02 ★ relabel to DISTINCT, 27/27 |
| B, D12 + strip spaces around LF | 19/21 | 25/27 | Identical to D12 on every fixture: no pair tests the extra rule |
| B, option-text pairs (QE-038, 092, 093) | — | D12 3/3; earlier winner 2/3 | QE-093 (trailing space in option text) stays DISTINCT only if undeclared text is not trimmed |
| A, invalid MCQ pairs caught by qti3 | 3/6 | **6/13** | New catches: QE-063 (SINGLE with two keys), QE-085 (both sides duplicate IDs), QE-095 (repeated key, caught only as a cardinality error because the record is SINGLE). Misses: QE-045, 047, 048, 065, 074, 075, 084 |
| A, valid MCQ pairs, QTI parse + our remap layer | 11/13 (QE-042 was then labelled CANONICAL_EQUIVALENT) | **24/28** | Misses QE-055 and QE-072 (UNSPECIFIED and contradictory order: no QTI encoding), QE-093 and QE-097 (new limitations L-12, L-13) |
| D, JCS differential `canonicalize` vs `json-canonicalize` | 118 records, 0 mismatches | 194 records, 0 mismatches | Unchanged |
| C, C2, E | — | identical apart from timings | Unchanged |

Changed conclusions:

1. Exp. B's earlier 21/21 relied on treating undeclared text as prose, and on skipping line endings in code. Both contradict D12. The text recommendation (native NFC, body-kind-gated whitespace) stands; the rule to implement is D12, not the earlier probe.
2. qti3's validator is weaker than measured before: it misses 7 of 13 invalid MCQ pairs. This strengthens "own contracts; qti3 for interchange only".
3. No recommendation in §1 flips.

### 2.3 Re-run against the final approved dataset (`6de7432`)

All 97 pairs are owner-approved (2026-12-19). Dataset: commit `6de7432b9a58f536555dfc9f78e2368345b315c9`, `pairs.json` sha256 `10a199a948d96411ea7992f553fae0b3f69224dff8c65b64cc465b1a1ceb26ab`. Outputs are in `results/dataset-6de7432/`. Command: as in §2.2, with those two values and `RESULTS_DIR=results/dataset-6de7432`.

| Check | Revised (`bf6e16d`) | Final (`6de7432`) | Why it changed |
| --- | --- | --- | --- |
| B, D12 as written | 25/27 | **27/27** | QE-014/015 relabelled DISTINCT (OD02) |
| B, earlier winner (NFC + ws, prose only) | 26/27 | 24/27 | It still trims undeclared text (QE-014/015) and skips line endings in code (QE-078) |
| B, option-text pairs, D12 | 3/3 | 3/3 | — |
| A, invalid MCQ pairs caught by qti3 | 6/13 | **5/13** | QE-095 is now MULTIPLE (OD23), so qti3's cardinality check no longer catches the repeated key |
| A, valid MCQ pairs, QTI parse + our remap layer | 24/28 | 23/28 | QE-069 is now UNRESOLVED (OD06). The positional-reference lint is ours; QTI has no equivalent |
| D, JCS differential | 194 records, 0 mismatches | 194 records, 0 mismatches | — |
| C, C2, E | — | identical apart from timings | No fixture input |

## 3. Comparative capability matrix

### 3.1 Maturity, licensing and footprint

Data collected on 2026-12-19. "Contributors" is the first page (max 100) of the GitHub contributors API. "Open" is GitHub's `open_issues_count`, which counts issues and PRs together.

| Candidate | Version tested | License | Released / activity | Contributors | Open | Node / TS | Runtime deps | Installed size | Tests in repo |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `canonicalize` | 5.1.0 (2026-10-03) | Apache-2.0 | 15 npm versions since 2018 | 6 | 1 | engines `>=22`; ESM; bundled `.d.ts` | 0 | 36 KB | 9 test files, upstream vectors in `test/testdata` |
| `json-canonicalize` | 3.0.1 | MIT | last publish 2026-10-14 | 3 | 10 | engines `>=8.5`; CJS + ESM; types | 0 | 64 KB | not reviewed |
| `node:crypto`, `normalize` | Node 24.22.2 | MIT (Node.js) | Node 24 LTS | — | — | built in | 0 | 0 | Node.js test suite |
| `fast-check` | 5.0.1 (2026-12-17) | MIT | 219 versions since 2017; 5.0.0 on 2026-12-16 | 79 | 62 | engines `>=22.12.0`; TS-native | `pure-rand` (MIT) | 476 KB + 236 KB | mature, not counted |
| `@fast-check/vitest` | 0.6.2 | MIT | peer `vitest ^4.1.0 \|\| ^5.0.0` | (monorepo) | — | TS | — | small | — |
| `@longsightgroup/qti3-core` | 0.13.4 (2026-11-06) | MIT | 47 versions since 2026-05-21; repo created 2026-05-20 | **1** (720 commits) | 3 | no engines field; ESM; TS source + `.d.ts` | 0 | 4.2 MB | 231 `*.test.ts` across 477 source files (all packages) |
| `@cortex-js/compute-engine` | 0.173.0 (2026-10-28) and 0.228.0 (2026-12-19) | MIT | 345 versions since 2021; 8 releases on 2026-12-14..19 | 20 | 7 | **0.174.0+ requires Node `>=26.13.0`**; 0.170–0.173 `>=22.12.0`; TS | `complex.js`, `@arnog/colors` (both MIT) | 26 MB (0.173), 34 MB (0.228) | 2,661 `*.test.ts` |
| Question Commons | 0.3.1 | Apache-2.0 (library); site repo has no LICENSE file | last commit 2026-10-12 | 1 | 0 | ESM, TS; built with Bun | per notes | not installed | 20 files, ~109 tests (Bun) |
| Moodle | main @ a8cfae9 (tag v5.3.2) | GPL-3.0-or-later | very active | 100+ | 1 | PHP | full LMS | — | PHPUnit/Behat |
| STACK | master @ db70370 (tag v4.15.0) | GPL-3.0-or-later; docs CC BY-SA 4.0 | active | 86 | 128 | PHP + Maxima | Maxima ≥ 5.43 | — | extensive |
| Numbas | v11.0 (2026-10-01) | Apache-2.0 | active | 43 | 66 | browser runtime + Python compiler; no root `package.json`, no types | bundled libs | — | not measured |

### 3.2 API stability evidence

| Candidate | Evidence | Assessment |
| --- | --- | --- |
| `canonicalize` | One default export, `canonicalize(value): string \| undefined`. The algorithm is fixed by RFC 8785 | Stable |
| `fast-check` | Major 5.0.0 was released 3 days before testing. **`fc.check` is no longer exported in 5.x**: only `assert`, `sample` and `statistics` are, and Exp. E had to be rewritten around `fc.assert` | Stable core; expect major-version migrations |
| qti3-core | Pre-1.0 (0.13.x). The package has 193 runtime exports, counted with `Object.keys(await import('@longsightgroup/qti3-core'))`, plus type-only exports. Single maintainer | Unstable for a domain dependency |
| Cortex | Pre-1.0. 36 releases since 0.150.0 have the word "breaking" in their CHANGELOG section (counted with `awk` over `CHANGELOG.md`, a keyword count). Releases 0.174.0 to 0.222.0 contain 30 of them. The engines floor rose to Node ≥ 26.13 at 0.174.0 (2026-10-30) | Very unstable. Pin exactly; any upgrade needs the Exp. C regression suite |

The probes in Exp. C produced **identical MathJSON on 0.173.0 and 0.228.0** (`driftBetweenVersions: []`). That is evidence only for those 22 probes, not for the whole API.

### 3.3 Capability against Engine 1 needs

Key: ✔ verified by experiment; ◐ partial (the gap is stated); ✘ verified absent; — not applicable; "n.m." not measured.

| Engine 1 need (milestone) | Native JS | canonicalize | node:crypto | fast-check | qti3-core | Cortex | Question Commons | Moodle / STACK / Numbas |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| NFC canonical equivalence (1.2) | ✔ B: QE-013 | — | — | — | — | — | — | — |
| No NFKC / confusable folding (1.2) | ✔ B: QE-029/030 stay distinct with NFC | — | — | — | — | — | — | — |
| Prose vs code whitespace (1.2) | ◐ primitives only; the body-kind rule is ours | — | — | — | — | — | — | — |
| Reject ill-formed UTF-16 (1.2; no policy rule yet, OD24) | ✔ `isWellFormed` | ✔ throws | — | — | — | — | — | — |
| Math notation structure (1.3) | ✘ | — | — | — | ◐ MathML passthrough | ◐ C: `canonical:false` only | — | reference (STACK ladder) |
| MCQ option identity and remap (1.4) | — | — | — | — | ◐ A: identifiers parsed; remapping is ours | — | ✘ no option IDs | reference |
| Order semantics IMMATERIAL / MEANINGFUL / UNSPECIFIED (1.4) | — | — | — | — | ◐ A: boolean `shuffle` only; UNSPECIFIED not representable | — | ✘ no order field | ◐ boolean flag (Moodle, Numbas) |
| Null vs empty answer key (1.4/1.6) | — | — | — | — | ◐ QTI: absent = no key; empty is schema-invalid (`qti-value minOccurs=1`). qti3 does not reject empty and parses it to `null` (A) | — | ✘ a key is mandatory | — |
| Invalid MCQ detection (1.4) | — | — | — | — | ◐ A: 3 of 6 fixtures (043, 044, 046) | — | — | — |
| Tree / stimulus (1.5) | — | — | — | — | ◐ n.m. (QTI has stimulus and composite items) | — | — | — |
| Deterministic serialization (1.7) | ✘ `JSON.stringify` order depends on key insertion | ✔ D | — | — | — | — | — | — |
| Digest (1.7) | — | — | ✔ D | — | — | — | — | ✘ Moodle restore hash unsuitable |
| Exact detection + persistence (1.8) | — | — | — | — | — | — | — | reference (Moodle entry/version) |
| Representation versioning (1.9) | — | — | — | — | — | — | — | reference (Moodle `nextversion`) |
| Invariant/metamorphic testing (all) | — | — | — | ✔ E | — | — | — | — |

### 3.4 Twelve-criteria scorecard

Short verdicts; evidence is in the linked sections. "n.m." means not measured.

| Candidate | 1 License | 2 Maintenance | 3 TS/Node | 4 API stability | 5 Deps | 6 Tests | 7 Supported scope | 8 Correctness limits | 9 Integration complexity | 10 Performance | 11 Modular fit | 12 Maintenance burden |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Native NFC / `isWellFormed` | MIT (Node) | Node LTS | ✔ built in | stable | 0 | Node suite | NFC, well-formedness (§5.2) | no confusables, no body kinds (§5.2) | low: pure functions | 1.47 µs / 1 KB (§5.2) | domain-pure | none |
| `canonicalize` 5.1.0 | Apache-2.0 (§4) | low churn, 6 contributors (§3.1) | ✔ ESM + types, Node ≥ 22 | stable, RFC-fixed (§3.2) | 0 | upstream vectors (§3.1) | full RFC 8785 (§5.4) | drops `undefined`, `Map` → `{}` (§5.4) | low: one function | 2.9 µs incl. SHA-256 (§5.4) | adapter behind `CanonicalSerializer` (§8) | low |
| `node:crypto` | MIT (Node) | Node LTS | ✔ | stable | 0 | Node suite | SHA-256 (§5.4) | — | low | in 2.9 µs above | adapter behind `Digest` (§8) | none |
| `fast-check` 5.0.1 | MIT | very active, 79 contributors | ✔ TS-native, Node ≥ 22.12 | major bumps; `fc.check` removed in 5.x (§3.2) | 1 (MIT) | mature | invariants, metamorphic, shrinking (§5.5) | domain generators are ours | low: dev-only | 7 properties in 1.8 s (§5.5) | test-only | low–medium (majors) |
| qti3-core 0.13.4 | MIT | 1 maintainer, 7 months old (§3.1) | ✔ ESM + types; no engines field | pre-1.0, 193 runtime exports (§3.2) | 0 | 231 test files (§3.1) | QTI items, choice validation (§5.1) | no UNSPECIFIED; accepts empty key and blank stem (§6 L-1..L-3) | high as domain model, medium as interchange adapter | 31.5 µs parse + validate (§5.1) | interchange adapter only (§8) | high (bus factor) |
| Cortex 0.173.0 | MIT | active, 20 contributors | ✔ TS; ≥ 0.174 needs Node 26 (§3.1) | very unstable: 36 breaking releases since 0.150 (§3.2) | 2 (MIT), 26 MB | 2,661 test files | LaTeX → MathJSON (§5.3) | canonical mode erases tasks; prose parsed as math (§6 L-6, L-7) | medium: span delimiting and rejection rules are ours | 11.9 µs/parse (§5.3) | adapter behind `MathNotationParser`, deferred (§8) | high (pinning, regression suite) |
| `mathjs` 15.3.0 | Apache-2.0 | n.m. | ✔ Node ≥ 18 | n.m. | 9, 17 MB | n.m. | ASCII math parse (§5.3.1) | `=` is assignment; implicit multiplication (§5.3.1) | medium | n.m. | same port as Cortex | n.m. |
| Question Commons 0.3.1 | Apache-2.0 (library); site unlicensed (§4) | 1 contributor, v0.3 (§3.1) | ✔ TS ESM; Bun-built | pre-1.0 | per notes | ~109 tests | 19 import formats (§5.6) | no IDs, no order, no missing key (§5.6) | medium, later | n.m. | future import adapter | medium |
| Moodle | GPL-3.0+ (§4) | very active | ✘ PHP | — | full LMS | extensive | lifecycle model (§5.6) | restore hash ignores structure (§6 L-11) | n/a: design reference | n/a | reference only | none (no code taken) |
| STACK | GPL-3.0+ (§4) | active | ✘ PHP + Maxima | — | Maxima server | extensive | equivalence ladder (§5.6) | CAS-level equality ≠ identity | n/a | n/a | reference only | none |
| Numbas | Apache-2.0 (§4) | active, 43 contributors | ✘ browser runtime, no types | — | bundled libs | n.m. | templates, JME (§5.6) | merges `2+3` and `3+2` (§5.6) | n/a for Engine 1 | n/a | reference (Engine 04) | none |

## 4. License analysis

| Candidate | License | Commercial use | Obligations if distributed | Code copying allowed? |
| --- | --- | --- | --- | --- |
| canonicalize | Apache-2.0 | Yes | Keep LICENSE and any NOTICE (none shipped in 5.1.0). State changes if modified. Patent grant ends if we sue over patents | Yes, with notice |
| RFC 8785 vectors (cyberphone) | Apache-2.0 | Yes | Copied unmodified with LICENSE in `research/engine-01-1a/vectors/rfc8785/` | Yes, done with attribution |
| fast-check, @fast-check/vitest, pure-rand | MIT | Yes | Keep copyright notice. Dev-only, so not shipped in production images | Yes |
| qti3-core | MIT | Yes | Keep copyright notice | Yes |
| Cortex, complex.js, @arnog/colors | MIT | Yes | Keep copyright notice | Yes |
| json-canonicalize | MIT | Yes | — (rejected on correctness) | — |
| Question Commons library | Apache-2.0 | Yes | NOTICE/attribution. The sub-agent flagged that the upstream licenses of its `jszip` and `unpdf` dependencies need checking before any adoption | Yes, with notice |
| Question Commons site | **No license file** | No grant | — | **No** |
| Numbas | Apache-2.0; bundled decimal.js, knockout (MIT), seedrandom (BSD) and others. Vendored i18next/parsel files have no license header | Yes | NOTICE/attribution | Yes for Apache files; check each vendored file |
| Moodle, STACK | GPL-3.0-or-later (per-file headers); STACK docs CC BY-SA 4.0 | Running it is allowed, but linking or copying code into our service makes it a derivative work | Copyleft for distributed derivatives | **No**. Design ideas only, no code, and no verbatim copying of docs |

Project-side gap: this repository has **no LICENSE file** and `package.json` is `"private": true`. Whether Apache/MIT notices must ship, and whether GPL boundaries matter for a hosted service, depends on how the project is licensed and distributed. That is an owner decision (§11, R-5). Every recommended runtime dependency is MIT or Apache-2.0, which is compatible with either a proprietary or an open-source license.

## 5. Experiment results

### 5.1 A — Question representation (QTI 3)

Mapping used (`experiments/a-qti-representation.mjs`):

| Our fixture field | QTI 3 construct |
| --- | --- |
| `prompt.body` | `qti-prompt` |
| `options[].id` / `.text` | `qti-simple-choice@identifier` / text |
| `optionOrder` | `qti-choice-interaction@shuffle`: IMMATERIAL=`true`, MEANINGFUL=`false`, UNSPECIFIED=attribute absent, which **defaults to false** |
| `solution.correctOptionIds` | `qti-response-declaration/qti-correct-response/qti-value*` |
| selection cardinality | `qti-response-declaration@cardinality`, `max-choices`. **Not present in our fixtures**; derived from key length for this experiment only |

Results for the 19 MCQ fixtures (parse + `validateAssessmentItem`, qti3-core 0.13.4):

| Fixture | Expected | qti3 errors (right side) | Direct QTI compare | QTI parse + our remap/sort layer |
| --- | --- | --- | --- | --- |
| QE-031, QE-059 | EXACT | — | equal | EXACT ✔ |
| QE-032, 033, 034 | CANONICAL_EQUIVALENT | — | **different** | CANONICAL_EQUIVALENT ✔ |
| QE-035 | EXACT (answer conflict) | — | equal | EXACT ✔ |
| QE-036 | CANONICAL_EQUIVALENT (answer conflict) | — | different | CANONICAL_EQUIVALENT ✔ |
| QE-037 | EXACT (incomplete) | — | equal | EXACT ✔ |
| QE-038, 039, 040 | DISTINCT | — | different | DISTINCT ✔ |
| QE-042 | CANONICAL_EQUIVALENT (EXACT in the revised dataset) | — | equal | **EXACT** (see §10, F-1) |
| QE-043 duplicate IDs | INVALID | `choice.identifier.duplicate` | — | INVALID ✔ |
| QE-044 dangling key | INVALID | `response.correctResponse.reference` | — | INVALID ✔ |
| QE-046 no options | INVALID | `interaction.choices.required` (parse fails) | — | INVALID ✔ |
| QE-045 empty key | INVALID | **none**: an empty `qti-correct-response` is invalid against the QTI 3 XSD but qti3 accepts it and parses it to `null` | — | ✘ DISTINCT |
| QE-047 blank stem | INVALID | **none**: a whitespace-only prompt is silently dropped | — | ✘ DISTINCT |
| QE-048 duplicate option text | INVALID | **none** | — | ✘ DISTINCT |
| QE-055 UNSPECIFIED order | UNRESOLVED | — | different | ✘ DISTINCT. UNSPECIFIED was already lost as `shuffle=false` |
| QE-049 empty bank, QE-050 version 0 | INVALID | outside QTI scope | — | — |

Approach comparison:

| Approach | Fit for Engine 1 | Cost / risk |
| --- | --- | --- |
| **Direct adoption** (QTI item as the domain model, qti3 as the parser) | ✘ QTI cannot represent UNSPECIFIED order, which our policy treats as essential. qti3's validator also turns a schema-invalid empty key into "no key" (an INVALID record would become INCOMPLETE) and lets blank stems through. The domain would depend on a single-maintainer, pre-1.0 library with 193 runtime exports and an XML-centric model | High coupling, high bus-factor risk |
| **Adapt a subset** (our contracts borrow QTI names and semantics: choice identifier, shuffle/fixed, cardinality, correct response, stimulus) | ✔ Keeps vocabulary that interoperates. Our Zod contracts add `optionOrder: UNSPECIFIED`, `solution: null`, and the invalid rules qti3 lacks | Low. Mapping table above |
| **Retain our own contracts** with no QTI alignment | ✔ Correct, but leaves later QTI import/export to a larger, ad-hoc mapping | Low now, higher later |

Timing: `parseQtiXml` + `validateAssessmentItem` for a 3-option MCQ averaged 31.5 µs (`results/perf.json`).

Recommendation: **adapt a subset of QTI vocabulary into our own Zod contracts**. Keep qti3-core as **reference / future import-export adapter only**, re-evaluated when QTI interchange is actually needed. Note that QTI also models cardinality (`single`/`multiple`, `max-choices`) as part of the item, not the answer, while our fixtures do not represent it at all (owner decision R-3).

### 5.2 B — Unicode and text representation (native JS)

Twenty-one pairs whose prompts differ only in `body` (plus `bodyKind` for code) were compared under six candidate policies. Scores count agreement with the PROPOSED label. `prose ws` means CRLF/CR → LF, runs of `[ \t]` → one space, spaces around LF removed, then trim.

| Policy | Agreement | Failures |
| --- | --- | --- |
| raw | 17/21 | QE-012, 013, 014, 015 (no canonicalization) |
| NFC | 18/21 | QE-012, 014, 015 |
| NFKC | 17/21 | QE-012, 014, 015, and **QE-029** (`10²` → `102`) |
| NFC + ws (all bodies) | 19/21 | **QE-025** (indentation), **QE-026** (spaces inside a literal) |
| NFKC + ws (all bodies) | 18/21 | QE-025, 026, 029 |
| **NFC + ws (prose only; `bodyKind: CODE` keeps whitespace)** | **21/21** | — |

Probes (`results/b-unicode-text.json → probes`):

| Probe | Result | Consequence |
| --- | --- | --- |
| QE-013 `cafe\u0301` | NFC → `café` (U+00E9) | NFC is enough |
| QE-029 `10²` | NFKC → `102` | NFKC is forbidden (D04 confirmed) |
| QE-056 `½` | NFKC → `1⁄2` with **U+2044 FRACTION SLASH**, not `/` | Even NFKC would not make QE-056 equal. It is a math-syntax decision, not a Unicode one |
| QE-030 Latin `a` vs Cyrillic `а` | Distinct under every form | Confusable detection (UTS #39) is not native. If ever wanted, it belongs to semantic review, not identity |
| NBSP U+00A0 | NFC keeps it; NFKC → U+0020; JS `\s` matches it, `[ \t]` does not | Which characters count as "prose whitespace" is a policy choice (R-2) |
| ZWSP U+200B | Survives NFC; not matched by `\s` | Invisible characters remain identity-relevant unless the policy says otherwise |
| Lone surrogate | `isWellFormed()` = false | Validate before canonicalization and hashing |
| Locale case | `'i'.toLocaleUpperCase('tr')` = `İ` | Supports the "no blanket case folding" rule |

Limitation: the 21/21 depends entirely on code fixtures carrying `bodyKind: "CODE"`. No prose fixture has an explicit `bodyKind`. QE-024 is mixed: prose with an inline code span. **Which kind applies when `bodyKind` is absent, and how inline code or math spans inside prose are handled, are owner decisions (R-1).** No library makes that call.

Timing: NFC of 1,088 UTF-16 code units of NFD prose took 1.47 µs on average (`results/perf.json`).

### 5.3 C — Mathematical representation (Cortex Compute Engine)

Twenty-two LaTeX probes were parsed in three modes: `ce.parse(s)` (default canonical), `{canonical:false}`, and `{canonical:'Number'}`. A probe is scored "preserves" when distinct tasks produce distinct MathJSON. Three notation-only probes are reported but not scored.

| Mode | Distinctions preserved (0.173.0) | Same on 0.228.0? |
| --- | --- | --- |
| default canonical | **10/19** | yes |
| `canonical:'Number'` | 18/19 (erases `\frac{2}{4}` vs `\frac{1}{2}`) | yes |
| `canonical:false` | **19/19** | yes |

Failure examples with the default canonical mode (0.173.0 and 0.228.0 agree):

| Left | Right | Canonical MathJSON (both sides) | Why it matters |
| --- | --- | --- | --- |
| `2+3` | `5` | `5` | "Evaluate 2+3" and "5" are different tasks |
| `2+3` | `3+2` | `5` | commutation erased |
| `2\times(3+4)` | `14` | `14` | grouping task erased (cf. QE-021) |
| `x>3` | `3<x` | `["Less",3,"x"]` | rewritten inequality |
| `x+0` | `x` | `"x"` | identity simplification |
| `\frac{2}{4}` | `\frac{1}{2}` | `["Rational",1,2]` | "simplify this fraction" task erased |
| `-(-x)` | `x` | `"x"` | |
| `a\cdot b` | `b\cdot a` | `["Multiply","a","b"]` | operands reordered |
| `\sqrt{8}` | `2\sqrt{2}` | `["Multiply",2,["Sqrt",2]]` | "simplify the surd" task erased |

The fixture probes QE-019 to QE-022 were preserved in every mode: `x>3` vs `x<3`, `2+3` vs `4+5`, `2\times(3+4)` vs `2\times3+4`, `2-3` vs `2+3`. They test operator change, not simplification, so they are not a strong test of Cortex.

In `canonical:false` mode, notation-only differences unify. `\frac{1}{2}` and `1/2` both give `["Divide",1,2]`, and `2\times3` and `2\cdot3` both give `["Multiply",2,3]`. Whether such unification is permitted is part of the open math-syntax decision. QE-056's label is open: OD16 in the 1.1 checklist recommends DISTINCT under `c_1`, because no record field can mark it UNRESOLVED without a math detector.

Extraction hazards (`canonical:false`, 0.173.0). Every one reports `isValid: true`:

| Input | MathJSON | Problem |
| --- | --- | --- |
| `What is 2 + 3?` | `["Add",["InvisibleOperator","W","h","a","t","i","s",2],3]` | Prose is parsed as products of single-letter symbols |
| `Solve x > 3.` | `["Greater",["InvisibleOperator","S","o","l","v","e","x"],3]` | Same |
| `2+3?` | `["Add",2,3]` | `?` silently dropped |
| `x>3.` | `["Greater","x",3]` | trailing `.` silently dropped |
| `½+½` | `["Add",["Rational",1,2],["Rational",1,2]]` | differs from `\frac{1}{2}+\frac{1}{2}` → `Divide` (QE-056 is still not equal) |

Other observations: `isEqual` returns `true` for `2+3` vs `3+2` and `undefined` for `x=3` vs `3=x`. It is semantic and three-valued, so it must never feed identity. Parsing is deterministic across fresh engines. Mean parse time is 11.9 µs (0.173.0) and 13.3 µs (0.228.0); engine construction takes 3–5 ms.

Conclusion: Cortex can serve only as a **structural parser for spans already marked as math**, in `canonical:false` mode, with our own rule for which notation differences may unify. Its canonical and simplification features contradict D04/D06 for identity. Pinning is mandatory: 0.173.0 is the last release whose engines field allows Node 24.

#### 5.3.1 C2 — Alternative math parsers on the same probes

Same probe list, parse-only (`experiments/c2-math-alternatives.mjs`). mathjs takes ASCII syntax (`2*(3+4)`, `sqrt(8)`); unified-latex takes LaTeX.

| Parser (version, license) | Distinctions preserved | Notation-only `2 + 3` vs `2+3` | Hazards | Verdict |
| --- | --- | --- | --- | --- |
| Cortex 0.173.0 `canonical:false` (MIT) | 19/19 (§5.3) | same (correct) | prose parsed as `InvisibleOperator` chains; `?` and `.` dropped | Best LaTeX option |
| `mathjs` 15.3.0 `parse()` (Apache-2.0; 9 runtime deps; 17 MB; engines `>= 18`) | 14/14 | same (correct) | `What is 2 + 3?` and `2+3?` **throw** (good). `Solve x > 3.` still parses through implicit multiplication. `x = 3` parses as an **assignment** | Credible if 1.3 chooses ASCII math syntax; does not read LaTeX |
| `@unified-latex/unified-latex-util-parse` 1.8.4 (MIT; 11 deps; 4.4 MB) | 14/14 | **different** (keeps whitespace nodes) | Any text is accepted as a token stream | Reject: a tokenizer with no operator structure, so it adds nothing over string comparison |

### 5.4 D — Stable serialization and hashing (RFC 8785 + Node crypto)

| Check | canonicalize 5.1.0 | json-canonicalize 3.0.1 |
| --- | --- | --- |
| Upstream RFC 8785 vectors (arrays, french, structures, unicode, values, weird), byte-exact | 6/6 | 6/6 |
| RFC 8785 Appendix B number samples (26, incl. −0 → `0`, `5e-324`, `1e+21`, NaN/Infinity rejected) | 26/26 | 26/26 |
| Lone surrogate in value or key | **throws** | ✘ emits `"\ud800"` |
| `undefined` object member | dropped (`{"a":1}`) | dropped |
| `undefined` array element | `null` | `null` |
| BigInt | throws | throws |
| `Date` | ISO string via `toJSON` | same |
| `Map` | `{}` (silent data loss) | `{}` |
| 118 fixture records (59 × 2), differential | identical output | identical output |

Fixture digests (illustrative projection `{type, body}`; SHA-256 of the UTF-8 JCS string):

| Fixture | Expected | raw equal? | NFC then JCS equal? |
| --- | --- | --- | --- |
| QE-001 | EXACT | yes | yes |
| QE-013 | CANONICAL_EQUIVALENT | **no**: JCS does not normalize strings | yes |
| QE-029 | DISTINCT | no | no |
| QE-030 | DISTINCT | no | no |

Independent check that anyone can reproduce without Node:

```sh
printf '%s' '{"body":"What is 2 + 3?","type":"SHORT_ANSWER"}' | shasum -a 256
# 18583a712fe007fcaca08d1678d1b671d498a6fb3a1b295a0ea97bba967c1991
```

`node:crypto`, WebCrypto `subtle.digest`, `shasum -a 256` and `openssl dgst -sha256` all produced this digest. Swapping key insertion order produces the same canonical string. Throughput for JCS + SHA-256 of one 3-option MCQ record is 2.9 µs on average.

Consequences: (1) canonical serialization must run **after** domain canonicalization and Zod validation, because JCS silently drops `undefined` and turns a `Map` into `{}`. (2) Hash inputs must be plain JSON data built by our projection, never raw entities.

### 5.5 E — Property-based testing (fast-check 5.0.1, Vitest 4.1.12)

All tests ran under `@fast-check/vitest` `test.prop` with global seed 20261219, 500 runs each.

| Property | Kind | Result |
| --- | --- | --- |
| NFC idempotent (`unit: 'grapheme'`) | invariant | pass |
| NFC preserves UTF-16 well-formedness (`unit: 'binary'`) | boundary | pass |
| Permuting and renaming IMMATERIAL options keeps the toy prompt and answer keys | metamorphic | pass |
| Permuting MEANINGFUL options changes the prompt key exactly when order changes | metamorphic | pass |
| `canonicalize(JSON.parse(canonicalize(v))) === canonicalize(v)` for `fc.jsonValue()` | invariant | pass |
| JCS output independent of key insertion order (`fc.dictionary`) | metamorphic | pass |
| A deliberately wrong canonicalizer (whitespace collapse on CODE) | regression demo | **counterexample found** after 30 runs: `["a","a\n"]` (seed 20261219, path "29"). The code-aware canonicalizer passed 2,000 runs |

The toy identity in `experiments/e/toy-identity.mjs` exists only to exercise properties. It is not a design for 1.2 or 1.7.

Fit: fast-check covers invariants, metamorphic relations and boundary generation (graphemes, binary strings including lone surrogates, JSON values). It reproduces failures through seed and path. Limits: generators for our domain (valid and invalid MCQ, trees) must be written by us. fast-check 5 removed `fc.check` (§3.2).

### 5.6 Source-level reference findings (sub-agent notes, spot-checked)

| Source | Finding | Use |
| --- | --- | --- |
| Moodle | `question_bank_entries` (stable entry, `idnumber`, `nextversion`) → `question_versions` (UNIQUE(entry, version), status `ready`/`hidden`/`draft`). Every save creates a version. Deleting an in-use question hides it, and "unhide" flips status without a new version | Design reference for 1.8/1.9 lifecycle and archive restore |
| Moodle | Normal create, edit and import never check content duplicates. Backup restore uses `generate_question_identity_hash()`, a sha1 over a **sorted, flattened bag of values with keys dropped** (`public/backup/util/helper/restore_questions_parser_processor.class.php:184–227`) | **Anti-pattern for us**: moving the correct answer between options gives the same bag. Keep structured, separate prompt and answer fingerprints |
| Moodle multichoice | Per-question `single` and `shuffleanswers` flags; options are `question_answers` rows with a fractional score | Confirms the boolean shuffle model. Like QTI, it has no "unspecified" |
| STACK | Answer-test ladder: CasEqual (parse tree) < EqualComAss (commutativity/associativity, no arithmetic) < EqualComAssRules (opt-in named rules) < AlgEquiv (CAS) | Vocabulary for any future math level. Our identity sits **below** CasEqual |
| Numbas | MCQ choices have no IDs; marking is a per-position score; order is a `shuffleChoices` boolean. JME marking evaluates numerically at random points and merges `2+3` and `3+2` | Reference for future template generation (Engine 04), not identity |
| Question Commons | `Choice = {content, correct: boolean}`. No IDs, no order field. The schema requires at least one correct choice, and the importer drops questions without one (`src/unify.ts:161`). 19 format readers | A future **import** adapter must assign local IDs, set `optionOrder: UNSPECIFIED`, and can never produce `solution: null` |

The user-supplied URL `github.com/teacherdotdev/question-commons` returns 404. The org lists `questioncommons` (the site, no license). The library was found as `alisabzevari1359-prog/question-commons`, whose `package.json` points back to the 404 URL, and as npm `@teacherdotdev/question-commons` 0.3.1. Provenance confidence: **medium**.

### 5.7 Alternatives considered

Bounded registry scan on 2026-12-19: `npm search` for "latex math parser ast", "latex to mathjson" and "math expression parser ast", plus `npm view` for license, engines and versions. The RFC 8785 alternative came from the same kind of scan.

| Candidate | Registry facts | Tested? | Outcome |
| --- | --- | --- | --- |
| `json-canonicalize` 3.0.1 | MIT, engines `>=8.5` | Yes (D) | Reject: accepts lone surrogates |
| `mathjs` 15.3.0 | Apache-2.0, engines `>= 18`, modified 2026-11-23 | Yes (C2) | Alternative to Cortex only if 1.3 chooses ASCII math |
| `@unified-latex/unified-latex-util-parse` 1.8.4 | MIT, modified 2026-04-03 | Yes (C2) | Reject: lexical only |
| `math-expressions` 3.0.0-alpha.1 | `(GPL-3.0 OR Apache-2.0)`, alpha | No | Not tested: alpha release; it is a semantic-equivalence library, the opposite of what identity needs |
| `katex` 0.19.1 | MIT | No | Not tested: a renderer; its parse tree is not a public API |
| `mathlive` 0.111.4 | from the Cortex authors | No | Not tested: a math-input web component; parsing is delegated to Cortex |
| `latex-math` 0.0.2 | last publish 2025-03-24 | No | Not tested: 0.0.x, inactive |
| Question Commons on npm (`@teacherdotdev/question-commons` 0.3.1) | Apache-2.0 | Source review only | Reference only (§5.6) |
| RFC 8785 vectors (cyberphone/json-canonicalization) | Apache-2.0 | Used as reference data | Adopted as test data |

## 6. Limitations and failure examples (consolidated)

| # | Failure | Source | Impact |
| --- | --- | --- | --- |
| L-1 | QTI cannot express UNSPECIFIED option order. An absent `shuffle` means `false` | Exp. A, QE-055 | Direct QTI adoption would auto-classify QE-055 as DISTINCT instead of UNRESOLVED |
| L-2 | QTI itself forbids an empty `qti-correct-response` (XSD `qti-value minOccurs="1"`, `CorrectResponseDType`), but qti3 accepts one and parses it as `null` | Exp. A, QE-045; XSD `imsqti_asiv3p0_v1p0.xsd` (sha256 `01290bee…8bac`) | A qti3 validation gap, not a QTI representation gap: an INVALID record would silently become INCOMPLETE |
| L-3 | qti3 accepts a whitespace-only prompt (dropped silently) and duplicate option text | Exp. A, QE-047/048 | Our validation must add these rules |
| L-4 | NFKC turns `10²` into `102` | Exp. B, QE-029 | Never use NFKC |
| L-5 | Whitespace collapse applied to code merges different programs | Exp. B/E, QE-025/026 | Body kind must gate whitespace rules |
| L-6 | Cortex's default canonical parse evaluates and reorders (`2+3` → `5`, `a·b` = `b·a`) | Exp. C | Canonical mode is unusable for identity |
| L-7 | Cortex parses ordinary prose as valid math and drops trailing `?` and `.` | Exp. C | Math spans need explicit delimiting. Cortex is no math detector |
| L-8 | Cortex ≥ 0.174.0 requires Node ≥ 26.13 | `npm view` | Node 24 pins Cortex at 0.173.0, or forces a runtime upgrade decision |
| L-9 | JCS silently drops `undefined` and serializes `Map` as `{}` | Exp. D | Validate first; hash plain projections only |
| L-10 | `json-canonicalize` accepts lone surrogates | Exp. D | Rejected |
| L-11 | Moodle restore hash ignores structure | §5.6 | Do not copy |
| L-12 | qti3 trims choice text: `"5 "` and `"5"` parse to the same choice | §2.2, QE-093 | An interchange adapter must keep option text as written, or the import changes identity |
| L-13 | A QTI item has no time limit: `qti-time-limits` sits on tests and sections | §2.2, QE-097 | A required assessment constraint (D01) has no item-level QTI home; our contract keeps it |
| L-14 | qti3 accepts a single-option choice interaction and duplicate option text after NFC | §2.2, QE-074, QE-075 | Our validation must add TOO_FEW_OPTIONS and DUPLICATE_OPTION_CONTENT |

Threats to validity: the labels are PROPOSED, not approved, so "agreement" scores measure consistency with the draft policy, not correctness. The Cortex probes are hand-picked (22), not exhaustive. Timings come from one laptop, measured over a few thousand iterations, and are not SLO baselines. qti3 was tested at the npm release 0.13.4; the repository head (`cca6efa`) is newer. Sub-agent source reviews were spot-checked, not fully re-verified.

## 7. What must be custom (no candidate provides it)

| Concern | Why custom |
| --- | --- |
| MCQ prompt/answer domain contracts (Zod) incl. `optionOrder` tri-state and `solution: null` | No candidate represents UNSPECIFIED order (L-1). qti3 does not enforce non-empty keys (L-2). Question Commons cannot represent a missing key |
| Option-ID removal and answer-reference remapping | qti3 parses IDs but has no identity semantics. Moodle and Numbas use positions or rows |
| Invalid-input rules (duplicate text, blank stem, empty known key, bank scope, version ≥ 1) | qti3 covers 3 of 6 MCQ rules. The other 3 and both scope rules are ours |
| Body-kind policy (prose, code, math, mixed) and prose whitespace set | Policy choice. Native primitives suffice to implement it |
| Math-span delimiting and the allowed notation unification (no MATH body kind exists in v1; OD16, OD21) | Cortex parses whatever it is given (L-7) |
| Fingerprint projection (which fields, in which shape) | JCS/SHA-256 only serialize and digest what we hand them |
| Admission precedence (the ten-row table: invalid sides, version, undecidable, distinct, cross-bank, conflict, incomplete, restore, duplicate) | Educational lifecycle policy (D07, refined by D14) |
| Representation versioning and transactional uniqueness | PostgreSQL + TypeORM design (1.8/1.9) |
| Domain-specific fast-check generators | fast-check supplies primitives only |

## 8. Proposed adapter boundaries

Dependencies point inward. The domain owns the ports; adapters live at the edge. The names below are proposals for review, not an implemented API.

| Port (domain-owned) | Responsibility | Adapter (proposed) | Notes |
| --- | --- | --- | --- |
| `TextCanonicalizer` | NFC, prose whitespace, well-formedness check, by body kind | Pure domain function on native `String` APIs | No dependency, so no adapter needed. Keep it in the domain |
| `CanonicalSerializer` | `(plain JSON projection) → string` per RFC 8785 | `canonicalize` 5.1.0 wrapper | Input type restricted to a JSON-value type, so `Map` and `undefined` cannot reach it |
| `Digest` | `(canonical string) → { algorithm: 'sha256', hex }` | `node:crypto` `createHash` | The algorithm id is stored with the fingerprint so it can be versioned (1.9) |
| `MathNotationParser` (1.3, conditional) | `(delimited math span) → structural MathJSON \| ParseError` | Cortex 0.173.0, `canonical:false` only | The adapter must reject `InvisibleOperator` chains of letters and must never call `simplify`, `N`, `isEqual` or canonical parse. Pin exact; regression-test with Exp. C probes |
| `QuestionInterchange` (post-Engine-1) | QTI / Question Commons ↔ our contracts | qti3-core or Question Commons, later | Lossy-import rules: UNSPECIFIED order, null key |
| Test support | Domain generators + properties | fast-check + `@fast-check/vitest` (devDependencies) | Never in the production install |

## 9. Estimated integration effort

Unit: ideal engineer-days for one developer familiar with the codebase, including unit and property tests and review fixes. Basis: the adapter surface in §8 (functions and types touched) plus the defects Exps. A–E exposed. Confidence is **low to medium**: the designs for 1.2–1.9 do not exist yet.

| Work item | Library surface touched | Estimate | Justification |
| --- | --- | --- | --- |
| `CanonicalSerializer` + `Digest` adapters | 1 function (`canonicalize`), 1 API (`createHash`) | 0.5–1 d | Behavior verified. Mostly typing the JSON-value input and pinning tests to the digests in §5.4 |
| fast-check setup in the root Vitest config | `test.prop`, `fc.*` arbitraries | 0.5 d setup, then ~0.5 d per domain generator | Compatibility verified (Exp. E). Generators for valid and invalid MCQs are new work |
| `TextCanonicalizer` (custom, native) | `normalize`, `isWellFormed`, regex | 2–4 d | Logic is small. Cost is in the policy details (R-1, R-2) and boundary tests |
| MCQ contracts + validation + remap (custom; QTI vocabulary) | none (Zod already a dependency) | 3–5 d | Six invalid rules, the tri-state order and the null key are all ours (Exp. A) |
| `MathNotationParser` on Cortex (conditional) | `ComputeEngine`, `parse(…, {canonical:false})`, `.json` | 3–6 d **after** the math-syntax decision | Wrapper is small. Span delimiting, rejecting prose-as-math, notation rules and a version-pinning regression suite are not |
| QTI import/export via qti3 (deferred) | `parseQtiXml`, `validateAssessmentItem`, writer | 5–10 d when needed | Mapping table done. Lossy cases and XML round-trip testing remain |

## 10. Recommended dependencies per Engine 1 milestone

| Milestone | Runtime dependency | Dev dependency | Custom |
| --- | --- | --- | --- |
| 1.2 Text normalization | none (native) | `fast-check`, `@fast-check/vitest` | `TextCanonicalizer`, body-kind policy |
| 1.3 Limited math | none until R-4 is decided; then either `@cortex-js/compute-engine` **0.173.0 exact** (LaTeX) or `mathjs` **15.3.0 exact** (ASCII math) | same | span delimiting, notation rules |
| 1.4 Type-specific payload (MCQ) | none (Zod) | same | contracts, invalid rules, remap |
| 1.5 Tree representation | none | same | tree contract |
| 1.6 Solution representation | none | same | answer contract, null vs empty |
| 1.7 Fingerprinting | `canonicalize` **5.1.0 exact**; `node:crypto` | same | projection |
| 1.8 Exact detection and persistence | none new (TypeORM/pg already present) | Testcontainers (already present) | registry, transactions |
| 1.9 Representation versioning | none | same | version policy |

Findings for the 1.1 fixture review (not changed here, because fixtures are read-only in this task):

| # | Finding | Suggested action at 1.1 review | Status at `bf6e16d` |
| --- | --- | --- | --- |
| F-1 | QE-042's prompts are byte-identical; only the order of the answer set differs. The label `prompt: CANONICAL_EQUIVALENT` arguably should be `EXACT`, with the set ordering handled on the solution axis | Owner to confirm the label | Relabelled EXACT by the AI audit; awaits owner approval with the pair |
| F-2 | No prose fixture carries `bodyKind`. Only code fixtures do | Decide the default (R-1) and consider adding explicit kinds | Open: OD02 (labels) and OD17 (contract) |
| F-3 | MCQ fixtures do not represent selection cardinality (single vs multiple), which QTI treats as part of the item | Decide whether cardinality is a prompt constraint (R-3) | Proposed D11: explicit `selectionMode`; bounds are OD22 |

## 11. Remaining decisions requiring owner approval

The items were renamed from D-1..D-9 to R-1..R-9 so they do not collide with the policy's D01–D19. The owner rules on them through the single checklist in `docs/engine-01/1.1-owner-approval.md`; the last column says where.

| ID | Decision | Options | Recommendation | Ruled as (all APPROVED 2026-12-19, ★ option) |
| --- | --- | --- | --- | --- |
| R-1 | Default body kind when `bodyKind` is absent; handling of inline code or math spans inside prose | (a) default PROSE; (b) require an explicit kind; (c) default to no whitespace treatment | (b) require an explicit kind for new content. The safe fallback is (c) | OD02 (fallback, labels) and OD17 (contract) |
| R-2 | Which characters count as prose whitespace | `[ \t]` only; also NBSP; all of JS `\s` | `[ \t]` + CR/LF only for v1. Add others by explicit decision | D12 and OD08 (already the policy) |
| R-3 | Is selection cardinality / `max-choices` part of prompt identity? | yes / no | Yes. It changes the task (QTI agrees) | D11 (cardinality); OD22 (bounds) |
| R-4 | 1.3 math scope and syntax: delimited LaTeX via Cortex `canonical:false`, ASCII math via mathjs `parse`, or text-only identity | Cortex / mathjs / text-only v1 | Text-only for v1 unless a concrete fixture set needs structure | OD16 (labels) and OD21 (dependency) |
| R-5 | Project license and distribution model (no LICENSE file today) | proprietary / OSS license | Decide before the first runtime dependency ships (1.7). All recommended ones are MIT/Apache-2.0 | OD18 |
| R-6 | Node runtime path if Cortex is adopted | stay on Node 24 and pin 0.173.0 / move to Node 26 | Moot while the parser is deferred | OD21 |
| R-7 | Approve adding `canonicalize` (runtime) and `fast-check` + `@fast-check/vitest` (dev) to the root manifest at their milestones | approve / reject | Approve, exact-pinned. `@fast-check/vitest` 0.6.2 peers `vitest ^4.1.0 \|\| ^5.0.0`; the root has 4.1.12 | OD19 |
| R-8 | QTI posture | own contracts with QTI vocabulary / QTI as the domain model | Own contracts with QTI vocabulary; qti3 only for future interchange | OD20 |
| R-9 | QE-042 label (F-1) | keep / change to EXACT | Change to EXACT | Applied by the AI audit; owner approves it with the pair |
