# Moodle core question bank + STACK — design-reference notes for Engine 1

Pins: Moodle `a8cfae9d7aa3eab9c4771e5f667eef0f60c92b2c`, STACK `db703707e3764620985ad06d006c07d7c3f63521`.
Paths are relative to each clone root. Files marked † are outside the Moodle sparse checkout; they were read with `git show HEAD:<path>` (not committed: GPL source). Line numbers refer to those blobs.

## 1. Moodle versioning, hidden/restore, idnumber, duplicate detection

### Data model (`public/lib/db/install.xml`†)

| Table | Role | Evidence |
|---|---|---|
| `question` | One row per *version* of a question's content (text, qtype, `stamp`) | :1452–1480 |
| `question_bank_entries` | Stable identity across versions: `questioncategoryid`, `idnumber`, `ownerid`, `nextversion` counter | :1481–1497 |
| `question_versions` | Join table: `(questionbankentryid, version, questionid, status)`. `status` is char(10) with default `ready`. **UNIQUE(questionbankentryid, version)** | :1498–1514 |
| `question_references` | A usage that pins an entry, with `version` NULL meaning "latest non-draft" | :1515–1533 |
| `question_categories` | UNIQUE(contextid, stamp) and **UNIQUE(contextid, idnumber)** | :1445–1449 |
| `question_bank_entries` idnumber | **UNIQUE(questioncategoryid, idnumber)**. NULL is allowed, so the constraint applies only when idnumber is set | :1494–1496 |

- Statuses: `ready` / `hidden` / `draft` in `public/question/classes/local/bank/question_version_status.php:32,37,42`.
- Every save inserts a new `question` row and a new `question_versions` row. There is no "unchanged, so skip" check. `stamp` is a random `make_unique_id_code()`, not a content hash. Evidence: `public/question/type/questiontypebase.php:441–511`. The version number comes from the `nextversion` counter (`public/question/classes/versions.php`, `get_next_version`).
- idnumber clashes are resolved silently. The save drops the idnumber when another entry in the category already has it (`questiontypebase.php:447–475`), and import does the same (`public/question/format.php:450–460`).

### Hidden (soft delete) and restore

| Behaviour | Evidence |
|---|---|
| Deleting a question that is still in use sets its version `status=hidden` instead (soft delete). Unused questions are hard-deleted | `public/lib/questionlib.php`† :341–376 |
| Bank filter hides `status <> hidden` by default | `public/question/bank/deletequestion/classes/hidden_condition.php:49–50` |
| Restore = `delete.php?unhide=<id>`, which sets status back to `ready` | `public/question/bank/deletequestion/delete.php:59–65`; action link `classes/delete_action.php:85` |
| Web service that sets any status per version | `public/question/bank/editquestion/classes/external/update_question_version_status.php:59–95` |

Status lives on the **version**, not the entry. Unhide is a status flip and does not create a new version.

### Content hashing / duplicate detection

- **Normal authoring (create, edit, import) does no content-hash or duplicate check.** A grep for md5/sha1/hash/duplicate in `public/question` finds only: the random-question filter cache key (`classes/local/bank/random_question_loader.php:112`, `sha1(json_encode($filters))`), file-path hashes, the "Duplicate" (copy) action, and a cleanup task for a multianswer bug (`type/multianswer/classes/task/cleanup_duplicate_subquestions.php`).
- **Backup restore is the exception: it has a question identity hash.**
  - `public/backup/util/helper/restore_questions_parser_processor.class.php`† :170–227, `generate_question_identity_hash()`:
    1. Remove the excluded fields.
    2. Flatten every value (`array_walk_recursive`).
    3. Cast each value to string. Numeric strings become float. `\r\n` becomes `\n`.
    4. **Sort the values** and join them with `|HASHDATA|`.
    5. Take the `sha1` of the result.
  - The default exclusions are ids, createdby and modifiedby (`public/backup/moodle2/restore_qtype_plugin.class.php`† :564–576). Answer ids are excluded too (:91–94). Each qtype adds its own exclusions through `define_excluded_identity_hash_fields()` (e.g. `public/question/type/truefalse/backup/moodle2/...:98`).
  - The hash is used in `public/backup/util/dbops/restore_dbops.class.php`† :708–745. If a backed-up question's hash matches an existing question in the matched category, restore reuses the existing question instead of creating a new one.
  - ⚠ Design caution: because the flattened values are sorted, keys and structure are lost. Swapping which option carries fraction 1.0 gives the *same* hash. So this hash cannot detect answer conflicts. Our design must keep separate, structured prompt and answer hashes.

## 2. Moodle multichoice

| Aspect | Representation | Evidence |
|---|---|---|
| Options | Rows in the generic `question_answers` table: `answer` text, `answerformat`, `fraction` NUMBER(12,7), `feedback` | `install.xml`† :1553–1567 |
| Canonical option order | Insertion order (`id ASC`). On edit, existing rows are reused positionally with `array_shift`, so an option's id is local and unstable | `type/multichoice/questiontype.php:130–131,152–158` |
| Single vs multiple | `qtype_multichoice_options.single`: 0 = checkboxes, otherwise radio buttons | `type/multichoice/db/install.xml:12` |
| Shuffle flag | `shuffleanswers` int, default 1, per question | `type/multichoice/db/install.xml:13` |
| Numbering style | `answernumbering`: abc, ABCD, 123, iii, IIII or none | `db/install.xml:20`; `questiontype.php:324` |
| Fraction rules | Single answer: max fraction must equal 1. Multiple answers: positive fractions must sum to 1 (rounded to 2 decimal places). Fractions may be negative (penalties) | `edit_multichoice_form.php:122–165` |
| Runtime order | `start_attempt` shuffles only if `shuffleanswers` is set, and stores the order as `_order` in attempt step data | `type/multichoice/question.php:62–71` |
| Caller can veto shuffle | `load_question($id, $allowshuffle=false)` forces `shuffleanswers=false` | `public/question/engine/bank.php:291–302` |

Option order is meaningful exactly when `shuffleanswers=0`, for example with "All of the above" options. This is a per-question flag, which matches our rule "reorder only when explicitly order-immaterial". Inferred, not verified: the quiz-level "shuffle within questions" setting is passed via `allowshuffle`. `mod/quiz` is not in the checkout.

## 3. STACK math comparison (Maxima CAS)

- All answer tests run in Maxima as `AT<Name>(SA, TA, [Opt], [Raw])` and return `[Errors, Result, FeedBack, Note]` (`doc/en/Authoring/Answer_Tests/index.md:6,91–93`).
- Inputs reach the tests unsimplified, "as typed" (`index.md:26`).
- The list of tests is grouped at `index.md:30–81`.
- The strictness ordering, from most to least restrictive, is at `doc/en/Authoring/Answer_Tests/Equivalence.md:9–19`.

| Test | What it treats as equal | 3+2 vs 2+3 | 2+3 vs 5 | Evidence |
|---|---|---|---|---|
| **CasEqual** | Identical parse trees with `simp:false`, i.e. Maxima `SA=TA` | ≠ (different trees) | ≠. Fixtures: `2^2`≠`4`, `0.5`≠`1/2`, `+1-2`≠`1-2` | `Equivalence.md:111–122`; `tests/fixtures/answertestfixtures.class.php:1386–1396`; Maxima `stack/maxima/stackmaxima.mac:2344` |
| **EqualComAss** | Equal up to commutativity and associativity of + and ×, with − and ÷ as their inverses. Operators are nouns, so no arithmetic is evaluated | = | ≠. Fixtures: `3^2`≠`9`, `2/4`≠`1/2`, `0.75`≠`3/4`, `x*x`≠`x^2`, `1+x+x`≠`2*x+1`; `1+2*x`=`x*2+1`, `(x+y)+z`=`z+x+y` | `Rule_based.md:5–20`; fixtures :954–990; `stack/maxima/noun_simp.mac:209` |
| **EqualComAssRules** | EqualComAss plus rule sets the author opts into: ID_TRANS (0+x→x, 1·x→x…), NEG_TRANS, DIV_TRANS, INT_ARITH (intAdd, intMul, intPow), ratLow, and others. Commutativity can be switched off (noncomAdd/Mul) | = (≠ with noncomAdd) | ≠ unless `intAdd`. Docs: "2×3≠6" without INT_ARITH | `Rule_based.md:31–94` |
| **AlgEquivNouns** | Like AlgEquiv but keeps noun forms such as `'diff` | = | = | `Equivalence.md:100–109` |
| **AlgEquiv** | `simplify(SA−TA)=0` with full simplification. Equations are equivalent if they have the same roots with multiplicity (ratio test). Sets are compared elementwise. Inequalities become real sets. Some true identities are missed (Cardano) and floats are unreliable | = | =. Fixtures: `0.5`=`1/2`, `(0.5+x)*2`=`2*x+1` | `Equivalence.md:21–91`; fixtures :102–122; `stackmaxima.mac:1219` |
| **SubstEquiv** | AlgEquiv up to renaming variables (at most 4 variables, factorial cost) | = | = | `Equivalence.md:124–135` |
| **SysEquiv** | Two lists of polynomial equations have the same solution set (ideal equality via Gröbner bases) | — | — | `Equivalence.md:138–147`; fixtures :1498–1501 (`[x^2=1]` ≡ `[(x-1)(x+1)=0]`); `stackmaxima.mac:2217` |
| SameType | Recursive type match only | — | — | `Equivalence.md:19` |

Takeaway: STACK formalises a **ladder of equivalence levels**: syntactic tree, then AC-normal form, then AC plus opt-in rewrite rules, then semantic (CAS). Our conservative policy sits *below* CasEqual: text level, with NFC and whitespace normalisation. If math levels are added later, use the EqualComAss and EqualComAssRules vocabulary of named opt-in rules. Never make AlgEquiv the identity: it is not decidable in general and depends on the Maxima version (`doc/en/Installation/index.md:57–65`).

## 4. STACK variants, seeds, hashing

| Mechanism | Evidence |
|---|---|
| `qtype_stack_deployed_seeds` table with UNIQUE(questionid, seed) | `db/install.xml:207–218` |
| `variantsselectionseed` option, for deterministic shared randomness across questions | `db/install.xml:39` |
| **Variant dedup by question note.** "Two question variants are equal if and only if the question notes are equal." When STACK deploys N variants it generates random seeds and skips any seed whose rendered note matches one already deployed. A single deploy or an import is not checked | `doc/en/Authoring/Question_note.md:3–5,19–23`; `deploy.php:272–318` (`get_question_summary()` comparison :301–304); `question.php:842–852` |
| Question-test results keyed by seed: UNIQUE(questionid, testcase, seed) | `db/install.xml:190–204` |
| Only hash: SHA1 of the CAS command, used as a key for the Maxima result cache | `db/install.xml:128–139`; `stack/cas/connector.dbcache.class.php:200` |
| No content hash of the question itself. Other sha256 uses are library/manifest path ids (`stack/questionlibrary.class.php:76`, `api/private-demo/build_manifest.php:102`). Separately, `adminui/questionxmlcompare.php` is a manual tool that diffs two XML files | grep |

Takeaway: STACK's variant identity is a **declared rendered fingerprint** written by the author, not one computed from content. The docs say plainly that "this cannot be automated" (`Question_note.md:8`).

## 5. Licenses

| Item | License | Evidence |
|---|---|---|
| Moodle code | GPL v3 (`COPYING.txt`, "Version 3, 29 June 2007"). File headers say "either version 3 … or (at your option) any later version", i.e. GPL-3.0-or-later | `COPYING.txt:1–2`; e.g. `public/question/type/multichoice/questiontype.php:1–15`; `@license … GNU GPL v3 or later` in `question_version_status.php` |
| STACK code | GPL v3, with the same "or later" headers | `COPYING.txt:1–2`; `question.php:1–15`; `Readme.md:24` |
| STACK docs (`doc/`) | CC BY-SA 4.0 | `doc/COPYING.txt:1`; `Readme.md:26` |
| STACK sample questions | CC BY-SA 4.0 | `Readme.md:28` |

Implication: do not copy code or verbatim doc text into our (presumably non-GPL) codebase. Use them for concepts only. Quoting the docs would require CC BY-SA attribution and share-alike.

## 6. STACK runtime footprint

- Requires **Maxima** (recommended 5.43.0 or later; tested on 5.48/5.49), plus gcc, gnuplot and `maxima-share`. Maxima 5.47 from Debian lacks the Gröbner package, so it must be compiled from source. Evidence: `doc/en/Installation/index.md:47–65`.
- Maxima can instead run remotely via GoeMaxima (Docker) or MaximaPool, and on Windows it must (`index.md:10,55`).
- See also `doc/en/Installation/Maxima_installation.md` and `Optimising_Maxima.md`.
- Our policy forbids general math equivalence, so a CAS dependency is unjustified for Engine 1.

## 7. Conclusions for Engine 1

| Borrow (concept only) | Why |
|---|---|
| Split **entry (stable identity)** from **version (immutable content row)** and keep a monotonic per-entry counter, with UNIQUE(entry, version) | Matches "versions representations". Moodle's `nextversion` counter avoids max+1 races |
| **Status on the version** (ready/draft/hidden). Soft delete (hide) when the question is referenced. Restore by flipping status back without a new version | Maps to archived-match restore. A dedup match against a hidden version should offer an unhide, not a new insert |
| Per-scope uniqueness with a nullable external id, UNIQUE(bank, idnumber) | Same shape as our "bank" scope |
| Identity hash with **explicit excluded-field lists** per type (ids, authorship, local option ids) | Good pattern for "option IDs are local" |
| **Avoid** Moodle's sorted-flattened-values hash | It loses structure, so moving the correct answer to a different option gives the same hash. Keep a structured canonical serialisation and separate prompt and answer hashes |
| Per-question explicit `shuffleanswers` flag, default order = authored order | Directly supports "reorder only when explicitly order-immaterial". Don't sort options when shuffle is off |
| Fractions as decimals in [−1,1] plus validation rules for single vs multi | Useful answer-identity normalisation: canonical fixed precision, answer refs remapped by option position |
| STACK's **ladder of equivalence levels** with named opt-in rules (CasEqual < EqualComAss < EqualComAssRules < AlgEquiv) | Vocabulary for future "levels of math equivalence". Version each level so hashes stay stable |
| STACK question note = declared variant fingerprint. Deploy-time dedup is skipped for single/import paths | Shows the gap to avoid: enforce dedup on every write path, not only batch generation |

| Irrelevant / avoid | Why |
|---|---|
| Moodle `stamp` (random uid) | Not content-derived. Useful only as a provenance id |
| Maxima/CAS runtime, answer-test feedback/notes, PRTs | Grading machinery. Excluded by our "no general math equivalence" policy |
| Quiz attempt `_order` storage, question_references/set_references | Attempt/usage concerns, outside Engine 1 |
| Any GPL code | License incompatibility. Reference only |
