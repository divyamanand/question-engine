# Numbas — source review for Engine 1

Source: `src/numbas` @ `2f3a0d33ead5b392626096f23fd2b887660d195f` (commit date 2026-12-09). Version 11.0 (`bin/numbas.py:37`, `CITATION.cff` v11.0, released 2026-06-23). Paths below are relative to `src/numbas`.

## 1. Licensing

| Component | License | Evidence |
|---|---|---|
| Numbas (runtime, compiler, schema) | Apache-2.0, © 2011-25 Newcastle University | `LICENSE:1-3`, `runtime/readme.txt`, `CITATION.cff` (`license: "Apache-2.0"`), `tests/package.json` (`"license": "Apache-2.0"`) |
| decimal.js v10.1.1 (bundled, minified) | MIT (refers to upstream LICENCE) | `runtime/scripts/decimal/decimal.js:2` |
| knockout.js v3.5.0 | MIT | `runtime/scripts/knockout/knockout.js:5` |
| seedrandom.js | BSD (© 2010 David Bau) | `runtime/scripts/seedrandom/seedrandom.js:66-73` |
| SCORM API wrapper v1.1.20121005 | MIT-style (© Philip Hutchison) | `runtime/scripts/SCORM_API_wrapper.js:7-8` |
| i18next, parsel | No header in the vendored file (upstream both MIT — not verified from this tree) | `runtime/scripts/i18next/i18next.js`, `runtime/scripts/parsel/parsel.js`; listed in `runtime/readme.txt` |
| unicode-mappings.js | Generated from numbas/unicode-math-normalization | `runtime/scripts/unicode-mappings.js` header |
| Font Awesome 3.0.2 (theme) | Font OFL; CSS MIT; pictograms CC BY 3.0 | `themes/default/files/resources/iconfont/font-awesome.min.css:8-13` |
| MathJax, es6-promise | Listed in readme, not vendored here | `runtime/readme.txt` |

All permissive. Apache-2.0 requires NOTICE/attribution if we copy code.

## 2. Question/part representation

| Aspect | How Numbas does it | Evidence |
|---|---|---|
| Format | JSON Schema 2020-12 "Numbas Exam" (v9.1, 10.0, 11.0) ; `.exam` source files are a relaxed JSON-like syntax parsed by Python `bin/examparser` | `schema/exam_schema.11.0.json:3-5`, `tests/stability-test.exam:1-20` |
| Question | `statement`, `advice`, `variables` (randomised JME definitions), `parts[]` | `schema/exam_schema.11.0.json:588-814` |
| 1_n_2 | Pick one. `choices` = array of HTML **or** a JME expression; `matrix` = marks per choice (array of JME or a JME string); `distractors` = per-choice feedback HTML; `shuffleChoices: bool`; `displayType: radiogroup|dropdownlist` | schema `:1694-1755`; runtime `runtime/scripts/parts/multipleresponse.js:19-24` |
| m_n_2 | Pick several; same fields + `minAnswers`/`maxAnswers`/`minMarks`/`markingMethod` | schema `:1758-1850`; runtime `:53-55` |
| m_n_x | Grid: `choices` (rows) × `answers` (columns), 2-D `matrix`, `shuffleChoices` + `shuffleAnswers`, `layout` | schema `:1863-1967`; runtime `:126-131, 183-212` |
| Option identity | **Positional only**. No option IDs; correctness is the per-position marks matrix. 1_n_2/m_n_2 are internally "flipped" (choices→answers) | `multipleresponse.js:45-49, 82-103` |
| Correct answer | Not a key; a **numeric score per option** (can be partial/negative, can be computed by JME) | `multipleresponse.js:85-97` |
| Order semantics | Only a boolean `shuffleChoices`; `false` ⇒ `math.range` (fixed), `true` ⇒ `math.deal` (random permutation). No "order-immaterial vs order-unknown" distinction, no per-option pinning | `multipleresponse.js:151-166` |
| Missing answer | Matrix is effectively required (`data.matrix.map` would throw if absent); no null-vs-empty concept | `multipleresponse.js:85-88` |

## 3. JME comparison / simplification

| Question | Finding | Evidence |
|---|---|---|
| Equivalence method | **Numerical, randomised**: pick random values for free vars in `[vsetRangeStart,vsetRangeEnd]`, evaluate both, compare with `checkingType` (`absdiff`, `reldiff`, `dp`, `sigfig`) at `checkingAccuracy`; equal if fails < `failureRate` | `runtime/scripts/jme.js:327-396`, checking fns `jme.js:4713-4790`, `resultsEqual` `jme.js:4937`; marking script `marking_scripts/jme.jme:195-250` |
| Part defaults | `checkingType: 'RelDiff'`, `vsetRangePoints` etc. | `runtime/scripts/parts/jme.js:44-46, 146-151` |
| No free vars | Single evaluation ⇒ `2+3` vs `3+2` are equal; `2*(3+4)` vs `14` are equal (both evaluate to 14) | `jme.js:380-382` (`numRuns = hasNames ? … : 1`) |
| Simplification | Rule-based rewriting (`basic`, `collectNumbers`, `zeroTerm`, …). `collectNumbers` folds `2+3`→`5`, `n*m`→`eval(n*m)`; `canonicalOrder` (opt-in, conflicting set) sorts `x+y`/`x*y` via `canonical_compare`; `expandBrackets` opt-in | `runtime/scripts/jme-rules.js:2118-2125, 2166-2171, 2244-2250, 2301` |
| Default answer simplification | `basic,unitFactor,…,collectNumbers,…` applied to correct answer display | `runtime/scripts/parts/jme.js:76-77` |
| Structural equality | `treesSame` (exact tree, type-cast leaves); `compareTrees` (ordering heuristic) | `jme.js:5118-5140, 5159` |

Conclusion: JME **does** merge `2+3`/`3+2` and `2*(3+4)`/`14` — numerically and (with `collectNumbers`) symbolically. This is general math equivalence, and probabilistic — explicitly against our policy.

## 4. Usability as a Node library

| Check | Finding | Evidence |
|---|---|---|
| Root package.json | **None**. Only `tests/package.json` (`numbas-runtime-tests`, deps jsdom + qunit) | `find` result; `tests/package.json` |
| Module format | Custom `Numbas.queueScript(name, deps, fn)` loader setting globals; not ESM/CJS exports | `runtime/scripts/numbas.js:147-150, 187` |
| Node use | Possible only via Makefile-concatenated bundles `tests/numbas-runtime.js` / `tests/jme-runtime.js` loaded by `require` for side effects (`headless`, `eval-jme` scripts); tests need JSDOM globals | `Makefile:33-48`, `headless:3-5`, `eval-jme:11-13`, `tests/headless.mjs:1-14` |
| Types | No `.d.ts`; JSDoc only | `find -name '*.d.ts'` → none |
| Compiler | Python 3 (`bin/numbas.py`, `bin/examparser`), `pip install -r requirements.txt` | `README.md` "Installation" |
| Tests | QUnit (`qunit headless.mjs`): JME, parts, answer widgets | `tests/package.json`, `tests/jme/`, `tests/parts/` |

It is a browser runtime + Python compiler, not an npm library.

## 5. Hashing / dedup

| Item | Finding | Evidence |
|---|---|---|
| `util.hashCode` | Java-style 32-bit string hash, not used for content identity | `runtime/scripts/util.js:1063-1085` |
| SHA-256 | Only as PBKDF2 param for download encryption | `runtime/scripts/download.js:55-70` |
| Question dedup | None found | grep for hash/dedup/duplicate |

## 6. Verdict: **Reference-only**

| Reason | |
|---|---|
| Model mismatch | Positional options, score matrix instead of answer key, boolean shuffle only, no null/empty key distinction |
| Policy conflict | JME equivalence is numerical/probabilistic and simplification folds arithmetic — exactly the "general math equivalence" we exclude |
| Packaging | No npm package, globals-based loader, no TS types, needs JSDOM; Python compiler |
| Useful ideas | `shuffleChoices`/`shuffleAnswers` as explicit assessment constraints; m_n_x grid as a future type; `unicode-mappings.js` (math Unicode normalisation) as a reference if we ever go beyond NFC — not for Engine 1 |
| License | Apache-2.0 + permissive bundled libs: copying is legal with attribution, but nothing is worth copying |

Confidence: high (all claims from source in this commit).
