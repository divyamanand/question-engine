# 1.4 — Question payload contract proposal

Status: **PROPOSED, owner approval required**. This is a design, not a production schema or a change to approved 1.1 labels. U8, U15, the new decisions below and every 1.4 fixture require owner review. Starting baseline: `55cf2eceba5659cb4b74a22c69bf4f13b1773070`. See [decision packages](decisions.md) and [fixtures](../../../fixtures/engine-01/1.4/cases.json). The Decision Graph index is intentionally untouched for the integration session.

## Purpose and flow

A candidate describes what is presented, how to respond, and separately how it is graded. In “Which numbers are prime? 2, 3, 4”, MULTIPLE is stated before the key `[a,b]` is known. Changing the key to `[a,c]` must retain the same prompt and expose a solution conflict later; it must not produce a different prompt. A non-assessable explanation, topic, or imported source cannot alter either identity. QTI's choice/response vocabulary is useful, but QTI is not the internal model (OD20; research §QTI). There is no QTI runtime dependency.

`untrusted JSON → bounded structural decode → 1.2/1.3 normalization → domain invariants → validated payload + diagnostics → future prompt/solution projections`. These stages return data, never persist or fingerprint. A structurally valid payload does not imply factual correctness or publishability. Pairwise review/admission belongs to 1.8, not the 1.4 validator.

## Proposed TypeScript shape

These are illustrative contracts for *new input*, not executable code. Strict objects mean unlisted fields are unsupported; omission is distinct from null. One envelope can describe a candidate before an entry or revision exists. `revisionNo` is assigned by the revision service and is optional on an incoming candidate; it is required in a persisted revision snapshot. IDs are opaque local strings, not UUID assumptions. No defaults infer student-facing semantics.

```ts
type BodyKind = 'PROSE' | 'CODE';
type SelectionMode = 'SINGLE' | 'MULTIPLE';
type OptionOrder = 'MEANINGFUL' | 'IMMATERIAL' | 'UNSPECIFIED';
type MathMarkup = 'LATEX_INLINE';
interface QuestionEnvelope {
  bankId: string;                    // required scope, not content
  recordId?: string;                 // optional operational identifier
  revisionNo?: number;               // positive safe integer; required on persisted snapshots
  contentSchemaVersion: 1;           // required; input shape
  representationVersion: number;    // required positive safe integer; recipe selector
  prompt: McqPrompt;
  solution: McqSolution | null;      // required; null means unknown
  explanation?: { body: string };   // optional, non-assessable; never null
  metadata?: Metadata;              // optional, never null
}
interface McqPrompt {
  type: 'MCQ';
  body: string;                     // stem
  bodyKind: BodyKind;               // required on new stems, OD17
  mathMarkup?: MathMarkup;          // applies to stem AND all options, not explanation
  selectionMode: SelectionMode;     // required, independent of key
  optionOrder: OptionOrder;         // required, never inferred
  options: McqOption[];             // array order is display order
  assessmentConstraints?: { timeLimitSeconds?: number }; // strict; nonempty if present
}
interface McqOption { id: string; body: string }
interface McqSolution {
  correctOptionIds: string[];       // nonempty set, distinct local IDs
  scoring?: { kind: 'EXACT_MATCH' }; // explicit rubric; omission ≠ implicit rubric
}
interface Metadata {
  sourceRef?: string;
  displayLabel?: string;
  topics?: string[];
  objectiveRefs?: string[];
  externalDifficulty?: string;
}
```

`bodyKind` applies to the stem; legacy undeclared stems are handled by a separate legacy adapter, not accepted as new content. `UNDECLARED` is the 1.2 normalization kind for those records and for options, not a new-stem bodyKind; options follow the existing 1.2 option text rule, not an invented per-option kind. `mathMarkup` and its permitted combinations follow 1.3, including MD15: declared markup requires a PROSE stem. For c₁, markup is retained as input but has no c₁ meaning; text is processed by the unchanged c₁ recipe. c₂ represents the declaration as prompt identity. Unsupported c₂ is not silently executed. No per-option `fixed`, min/max choices, media, stimuli, children, short-answer, arbitrary nested JSON, custom rubrics or grading code are admitted by this initial proposed shape. Explicit EXACT_MATCH is a representation of an assessable rubric; omission is kept distinct from its explicit presence until 1.6 defines their canonical equivalence. If other scoring rules are required, owner approval and a concrete 1.6 contract precede their admission; D15's inclusion of assessable rubric is not waived.

For a known key, SINGLE requires exactly one distinct valid ID; MULTIPLE requires any nonempty subset including one or all choices (OD22). `null` alone denotes unknown. Missing `solution`, `{}`, `""`, and `[]` are not unknown. Option IDs are unique; option bodies are unique after the applicable version's normalization, not raw comparison (D18). `MEANINGFUL` retains array order; only `IMMATERIAL` permits canonical sorting; a permutation under `UNSPECIFIED`, contradictory declarations, and the OD06 lint are pairwise unresolved triggers. IDs remap with option content, and key order has no meaning (D05). No meaning is inferred from an option label.

## Zod design, not implementation

Use the existing Zod 4 dependency: strict `z.object` for envelope and each nested object; literals/enums for supported `type`, kinds, ordering and markup; `z.string`, safe positive integer numbers, bounded arrays, `nullable()` only for required `solution`, and `optional()` only where shown. Do not use coercion, `passthrough`, implicit defaults, generic `unknown`, or broad recursive JSON. Decode unknown positive representation versions as a structurally valid selector, then dispatch by supported/admitting recipe; unknown or not-admitting versions lead to REVIEW under OD09, not `INVALID_VERSION`. Zero, negative, fractional, unsafe and wrong-type version values are INVALID. Unsupported content schema is a separate `UNSUPPORTED_CONTENT_SCHEMA` outcome: do not attempt to interpret its payload or claim it is invalid; route to REVIEW. An unsupported type in recognized schema 1 is `UNSUPPORTED_QUESTION_TYPE` and cannot be admitted; proposed mapping to INVALID requires owner confirmation. Strict-key failures and unsupported values in an otherwise recognized optional sub-contract, such as a scoring kind, are `UNSUPPORTED_FIELD`; wrong primitive types remain `INVALID_FIELD_TYPE`. Keep raw input untouched and report paths; avoid echoing untrusted content.

Do not put the key/option joins or duplicate normalized-body checks inside Zod refinements. Decode `solution` separately enough to distinguish `EMPTY_SOLUTION`, `EMPTY_KEY` and type failures without coercion. On multiple violations return a deterministic **list** in stage order and stable field/index order; never invent an approved single-reason precedence (OD23). Tests requiring exactly one reason use isolated violations. Structural parsing must return bounded errors, not throw. The typed domain result is proposed as:

```ts
type Reason = 'MISSING_BANK' | 'INVALID_VERSION' | 'BLANK_STEM' | 'NO_OPTIONS' | 'TOO_FEW_OPTIONS'
  | 'DUPLICATE_OPTION_ID' | 'DUPLICATE_OPTION_CONTENT' | 'DANGLING_KEY' | 'EMPTY_KEY'
  | 'DUPLICATE_KEY' | 'KEY_CARDINALITY' | 'EMPTY_SOLUTION' | 'ILL_FORMED_TEXT'
  | 'MATH_MARKUP_NOT_PROSE' | 'MALFORMED_MATH'
  | 'INVALID_FIELD_TYPE' | 'UNSUPPORTED_FIELD' | 'UNSUPPORTED_QUESTION_TYPE'
  | 'CONTENT_LIMIT_EXCEEDED' | 'BLANK_OPTION' | 'INVALID_CONSTRAINT';
type ValidationResult =
  | { kind: 'VALID'; diagnostics: readonly Diagnostic[] }
  | { kind: 'INVALID'; issues: readonly { reason: Reason; path: readonly (string | number)[]; detail?: string }[] }
  | { kind: 'REVIEW'; reason: 'UNSUPPORTED_CONTENT_SCHEMA' | 'UNSUPPORTED_REPRESENTATION_VERSION' };
type Diagnostic = { kind: 'POSITIONAL_REFERENCE'; pattern: string; path: readonly (string | number)[] }
  | { kind: 'OPAQUE_MATH'; path: readonly (string | number)[]; detail: string };
```

The 1.1 and 1.2 reasons are approved; new names and mapping are **proposed**, not new policy approval. Math diagnostics and error subcodes/offsets must pass through 1.3 unchanged; they are not identity. A lint finding is a diagnostic on one payload, not its `ValidationResult.REVIEW` in isolation.

## Responsibility matrix

| Layer | Owns | Does not own |
| --- | --- | --- |
| Structural decode | exact shape, types, supported schema/type/fields, null vs omission, positive/safe numeric forms, raw size caps; map empty object/key distinctly | normalization, semantic correctness, joins, comparison |
| 1.2/1.3 normalization | well-formed UTF-16, T1–T3, 1.3 markup/segmentation/malformed/opaque rules when selected | MCQ cardinality, identity or admission |
| Domain invariants | blank stem/option, option count, duplicate IDs and normalized content, references, key cardinality, assessment constraint, positional lint facts | choose solutions, infer mode/order, compare records |
| Future identity projection (1.5/1.6) | separate prompt and solution projections; local-ID mapping; order-specific rules; key set and rubric | metadata/explanation; review/admission or hashes |
| Pairwise integration (1.8) | relevant authorized stored match, lint/order triggers, precedence and REVIEW | changing 1.4 validation or c₂ activation |

A blank is empty after removing only U+0020, U+0009, LF and CR for the **validity check**; this does not change canonical text. NBSP/ZWSP are not stripped or folded (OD08). Blank options are proposed invalid to prevent unrenderable choices; this is a new owner decision. Domain checks need a successful normalized form; no guessed fallback if normalization fails. For unsupported representation, do not run version-specific duplicate checks. `NO_OPTIONS` means an empty options array; one means `TOO_FEW_OPTIONS`; absent/wrong type is structural.

## Projection boundary

| Field | Prompt identity | Solution identity | Other |
| --- | --- | --- | --- |
| type, body, bodyKind, selectionMode, optionOrder, options' normalized bodies, time limit | yes | no | time limit only when specified; presence is significant |
| option IDs | local mapping only, not identity values | remap referenced IDs through option mapping | ID strings may change without changing content |
| mathMarkup | c₂: yes; c₁: no | no | 1.3 MD03, c₁ preserved |
| correctOptionIds, scoring | no | yes (set and assessable rubric) | null is UNKNOWN, even versus null |
| explanation, metadata, recordId, revisionNo | no | no | stored operational/descriptive information |
| bankId | no | no | authorization and uniqueness scope |
| contentSchemaVersion | no | no | decoder selection |
| representationVersion | recipe selector, not prompt content | recipe selector | compare only same supported version |

Required time limit is an assessment constraint, not metadata (D03). Omitting it and specifying a value are distinct. No other assessment constraint is admitted without a separately designed identity contract. Schema version, revision number and representation version are independent (E1-DB-021): editing a revision increments revisionNo, changing the JSON shape requires its schema version, and changing the identity recipe requires its representation version. Do not assert that one version increments another. c₂ is a design target, not an admitting version; `representationVersion: 2` yields REVIEW while inactive. A future explicitly enabled c₂ implementation uses 1.3 unchanged; no cross-version comparison or upgrade execution is designed here.

## Handoffs and acceptance

* **1.3:** provide pure c₂ text normalization for declared stem and options, typed `C2Text`, OPAQUE diagnostics, stable offsets and `MATH_MARKUP_NOT_PROSE`/`MALFORMED_MATH`; follow 1.3's segment boundaries, text-kind rules and stage precedence exactly. MD14's revised malformed list and MN fixtures remain proposed. 1.4 never edits its source. 1.3's 100,000-deep robustness requirement is a normalizer unit contract; U8 limits input *at the payload boundary*, not the standalone normalizer. c₁ stays unchanged.
* **1.5:** consume only validated prompt and version-specific normalized text; implement explicit field projection, identity-preserving option mapping and order handling, including an order-insensitive advisory probe as required by E1-DB-015. Pass positional lint facts to later pairwise orchestration; do not include explanations or answers.
* **1.6:** consume validated known keys plus 1.5 mapping, canonicalize the key as a set, include every supported assessable scoring rule, distinguish unknown from known. Resolve omitted vs explicit rubric and support for richer rules with owner approval before asserting equality. A change in explanation alone does not alter solution identity.
* **1.7:** consume explicitly versioned prompt/solution projections; collision verification, reproducible Unicode/runtime behavior, canonical serialization, size and depth tests are its responsibility. Unknown solution must not yield an ordinary content identity. No fingerprinting in 1.4.

Acceptance before implementation: owner signs off U8, U15, ADRs, new error mappings and fixture labels; integration confirms Graph coordination; 1.3 delivers the dependency before any c₂-dependent behavior runs. Readiness today: **design ready for review, not implementation approval**. See [TDD plan](tdd.md).
