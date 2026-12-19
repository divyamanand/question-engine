# Question Commons — source review for Engine 1

Sources (paths relative to `src/`):
- Library/spec: `question-commons` @ `15fb9b1630c487d728d1dbde0f1808d4bb095b54` (clone of `alisabzevari1359-prog/question-commons`; its own `package.json` `repository.url` = `github.com/teacherdotdev/question-commons`, so it looks like a mirror/fork of the canonical repo — the canonical URL 404s for us, so provenance is **medium confidence**).
- Site: `questioncommons-site` @ `4c6f4c9f909665f14dfaf36c8385056264b39deb` (teacherdotdev/questioncommons).

## 1. Licenses

| Repo | License | Evidence |
|---|---|---|
| question-commons | Apache-2.0 | `LICENSE:1-3`; `package.json` `"license": "Apache-2.0"` |
| questioncommons-site | **No LICENSE file, no `license` field** (`"private": true`). Page footer claims "Open source under Apache-2.0" (refers to the library) | `package.json`; `index.html:142` |
| Runtime deps | jszip ^3.10.1 (MIT/GPLv3 dual upstream), unpdf 1.8.1 (MIT upstream) — upstream licenses not verified from this tree | `package.json` dependencies |

## 2. Question Bank format (MCQ)

Schema: `schema/question-bank-1.0.0.schema.json` (JSON Schema 2020-12, `$id https://questioncommons.com/schema/question-bank-1.0.0.schema.json`); identical copy in `questioncommons-site/public/schema/`. TS types: `src/question-bank.ts`.

```ts
// src/question-bank.ts:80
export type Choice = { content: RichText; correct: boolean }
// src/question-bank.ts:99-102
export type Question = QuestionBase &
  ( | { type: 'multiple-choice'; choices: Choice[] }
    | { type: 'multiple-answer'; choices: Choice[] } | ... )
```
```json
// schema:76-81
"choice": { "required": ["content","correct"], "additionalProperties": false,
  "properties": { "content": {"$ref":"#/$defs/richText"}, "correct": {"type":"boolean"} } }
// schema:102
"choices": { "type": "array", "items": {"$ref":"#/$defs/choice"}, "minItems": 2 }
// schema:143-148 — MC/MA must contain at least one correct choice
"if": {"properties":{"type":{"enum":["multiple-choice","multiple-answer"]}}},
"then": {"required":["choices"],"properties":{"choices":{"contains":{"properties":{"correct":{"const":true}}}}}}
```

| Aspect | Representation | Evidence |
|---|---|---|
| Option identity | **None** — positional array, no option ID; correctness is inline `correct: boolean` | `question-bank.ts:80`, schema `:76-81` |
| Correct answer | Inline flag per choice (answer and prompt are not separated) | same |
| Multiple correct | Separate type `multiple-answer` (same shape); `multiple-choice` does not forbid >1 `correct:true` in schema | `question-bank.ts:101-102`, schema `:86-89` |
| Shuffle / order | **Not modelled.** No shuffle/fixed-order field; Moodle `<shuffleanswers>` in fixtures is not read (no `shuffle` in `src/` except a text2qti settings-name list) | grep `shuffle` → `src/formats/text2qti.ts:38` only; `test/fixtures/moodle-xml/every-type.xml:31` |
| Missing answer key | **Cannot exist**: schema requires ≥1 correct; reader drops such questions as Import Issue `no-correct-answer` | schema `:143-148`; `src/unify.ts:161-165`; ADR-0007 line 9 |
| True/false missing | `answer === null` → left out | `src/unify.ts:168` |
| Stem/rich text | Node tree (`paragraph`, `text`, `inline-math` with LaTeX `source`, `block-image` asset key, …) | `question-bank.ts:17-56` |
| Other types | true-false, matching, fill-in-the-blank, short-answer, numeric (value/tolerance strings), ordering | `question-bank.ts:103-113` |
| Provenance | Per question `{line?, number}`; per bank format, fileName, `readAt`, reader version | `question-bank.ts:64-78` |
| Spec drift | GLOSSARY lists a "Multipart" Question Type that the schema/types lack | `GLOSSARY.md` "Question Type"; schema `:86-89` |

## 3. Importers, tests, packaging

| Item | Finding | Evidence |
|---|---|---|
| Formats | 19 readers: QTI XML/package (Canvas, Brightspace, Blackboard), Moodle XML, GIFT, Aiken, Blackboard pool/TSV/package/generator, D2L CSV, Respondus text/CSV, Kahoot, Blooket, Class Gauntlet, Quizlet, Anki, text2qti, Google Forms PDF printouts | `src/catalog.ts:26-44`, `src/formats/*.ts` |
| Tests | 20 `*.test.ts` files, ~109 `test(`/`it(` calls; fixtures include real-shaped Canvas export, QTI 2.1/3.0, Moodle XML, Blackboard `.dat`, Google Forms PDFs; schema test with ajv | `test/`, `test/fixtures/qti/canvas-export/`, `test/schema.test.ts` |
| Runtime/tooling | **Bun** (`bun test`, `bun build --target browser --format esm`), `tsc --noEmit`; CI: bun 1.3.14 + Node 24 | `package.json` scripts; `.github/workflows/ci.yml` |
| Module | ESM, `exports` with `types` (`dist/index.d.ts`), plus `./schema.json` export | `package.json` |
| Node usability | Likely fine: own XML parser (no DOMParser) with XXE/billion-laughs protection; API `readQuestionFile({name, bytes: Uint8Array})` | `src/xml.ts:5-12`; `src/index.ts:134-137` |
| npm | Published as `@teacherdotdev/question-commons` (not private; `publishConfig.access: public`, provenance); CI auto-publishes on version bump. Site depends on `0.3.0` | `package.json`; `ci.yml`; site `package.json` |
| Size | ~7.2k LOC in `src/` | `wc -l` |

## 4. Maturity

| Signal | Value |
|---|---|
| Version | 0.3.1 (`package.json`, `src/question-bank.ts:15`) |
| Spec version | Question Bank 1.0.0 (`question-bank.ts:11`) |
| README | "v0.1, in development: the spec and API may still change before 1.0." (`README.md:17`) — stale vs 0.3.1 |
| CHANGELOG | None |
| Last commit | 2026-10-12 (lib "Release 0.3.1…"); site 2026-10-12 |
| ADRs | 7, all `status: accepted` (`docs/adr/0001…0007`) |
| Users | Built for teacher.dev apps (Test Parrot, Class Gauntlet) per `GLOSSARY.md` |

Early-stage, single-vendor, but disciplined (ADRs, schema test, CI publish with provenance).

## 5. Hashing / identity

None. "A Question Bank is plain JSON-ready data with no identity or storage of its own: an app that keeps one gives it both" (`src/question-bank.ts:4-7`; `GLOSSARY.md` "Question Bank"). No hash/dedup/fingerprint code in `src/`.

## 6. Verdict: **Reference-only for Engine 1** (possible **Adopt as upstream importer** later, outside Engine 1)

| Reason | |
|---|---|
| No identity concept | Nothing to reuse for prompt/answer identity |
| Model conflicts with our policy | No option IDs (we need local IDs + remapped answer refs); answer mixed into choices (we need prompt vs answer split — trivially derivable though); no order semantics at all (we must treat its MCQs as **order-unknown ⇒ never auto-merge on reorder**); missing answer key unrepresentable (dropped), so null-vs-empty is lost |
| Good fit as ingestion | Apache-2.0, typed ESM, Node-compatible, tested importers for Canvas/Moodle/QTI; could feed an adapter that maps `Choice[]` → our options with generated IDs and `orderSemantics: 'unknown'` |
| Risks | 0.x API, README says spec may change, Bun-first toolchain (consumers only need the built ESM), provenance of the clone vs canonical repo unconfirmed, upstream licenses of jszip/unpdf to confirm before shipping |

Confidence: high for schema/code facts; medium for repo provenance and npm publication state (no network check).
