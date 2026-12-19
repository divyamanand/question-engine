// Experiment B: native JavaScript Unicode/whitespace capabilities against the text fixtures.
import { byId, codepoints, environment, pairs, writeResult } from './lib.mjs';

// Pairs whose prompts differ only in `body` (plus bodyKind for code). Expected labels come from pairs.json.
// Selected structurally: same type, valid, and the prompts differ at most in `body`/`bodyKind` (21 in the baseline).
const withoutBody = ({ body, bodyKind, ...rest }) => JSON.stringify(rest);
const IDS = pairs
  .filter((p) => p.expected.prompt !== 'INVALID' && p.left.prompt.type === p.right.prompt.type)
  .filter((p) => p.left.prompt.body !== p.right.prompt.body || p.left.prompt.bodyKind !== p.right.prompt.bodyKind)
  .filter((p) => withoutBody(p.left.prompt) === withoutBody(p.right.prompt))
  .filter((p) => p.left.prompt.type !== 'MCQ' || JSON.stringify(p.left.solution) === JSON.stringify(p.right.solution))
  .map((p) => p.id);
// Pairs that differ only in MCQ option text. Options carry no bodyKind, so they are undeclared text under D12.
const OPTION_IDS = pairs
  .filter((p) => p.expected.prompt !== 'INVALID' && p.left.prompt.type === 'MCQ' && p.right.prompt.type === 'MCQ')
  .filter((p) => p.left.prompt.body === p.right.prompt.body && p.left.prompt.options?.length === p.right.prompt.options?.length)
  .filter((p) => p.left.prompt.options.some((o, i) => o.text !== p.right.prompt.options[i].text))
  .filter((p) => {
    const strip = (q) => JSON.stringify({ ...q, options: q.options.map((o) => o.id) });
    return strip(p.left.prompt) === strip(p.right.prompt);
  })
  .map((p) => p.id);

const proseWhitespace = (s) => s.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();
// Policy draft v2 as written: T1 NFC and T2 line endings on all text; T3 trim + collapse [ \t] only for declared PROSE.
const lineEndings = (s) => s.replace(/\r\n?/g, '\n');
const t3 = (s) => s.replace(/[ \t]+/g, ' ').trim();

// Candidate policies. Each maps (body, bodyKind) -> canonical string.
const POLICIES = {
  raw: (s) => s,
  nfc: (s) => s.normalize('NFC'),
  nfkc: (s) => s.normalize('NFKC'),
  'nfc+ws(all)': (s) => proseWhitespace(s.normalize('NFC')),
  'nfkc+ws(all)': (s) => proseWhitespace(s.normalize('NFKC')),
  // Proposed D04 reading: whitespace treatment only for plain prose; code bodies get NFC only.
  'nfc+ws(prose only)': (s, kind) => (kind === 'CODE' ? s.normalize('NFC') : proseWhitespace(s.normalize('NFC'))),
  'D12 (T1+T2 all; T3 declared PROSE only)': (s, kind) => {
    const base = lineEndings(s.normalize('NFC'));
    return kind === 'PROSE' ? t3(base) : base;
  },
  'D12 + strip spaces around LF (PROSE only)': (s, kind) => {
    const base = lineEndings(s.normalize('NFC'));
    return kind === 'PROSE' ? t3(base).replace(/ *\n */g, '\n') : base;
  },
};

function relation(policy, l, r) {
  if (l.body === r.body && l.bodyKind === r.bodyKind) return 'EXACT';
  const f = POLICIES[policy];
  return f(l.body, l.bodyKind) === f(r.body, r.bodyKind) && l.bodyKind === r.bodyKind ? 'CANONICAL_EQUIVALENT' : 'DISTINCT';
}

// Map expected labels onto the text-only question "should these bodies be deterministically identical?"
const expectedTextRelation = (e) => (e.prompt === 'UNRESOLVED' ? 'NOT_EQUAL(UNRESOLVED)' : e.prompt);
const agrees = (got, expected) =>
  got === expected || (expected === 'NOT_EQUAL(UNRESOLVED)' && got !== 'CANONICAL_EQUIVALENT' && got !== 'EXACT');

const rows = IDS.map((id) => {
  const p = byId(id);
  const l = p.left.prompt;
  const r = p.right.prompt;
  const expected = expectedTextRelation(p.expected);
  const results = Object.fromEntries(Object.keys(POLICIES).map((k) => [k, relation(k, l, r)]));
  return {
    id,
    category: p.category,
    bodyKind: [l.bodyKind ?? null, r.bodyKind ?? null],
    expected,
    results,
    agreement: Object.fromEntries(Object.keys(POLICIES).map((k) => [k, agrees(results[k], expected)])),
    leftCodepoints: codepoints(l.body),
    rightCodepoints: codepoints(r.body),
  };
});

const optionRows = OPTION_IDS.map((id) => {
  const p = byId(id);
  const expected = expectedTextRelation(p.expected);
  const results = Object.fromEntries(
    Object.keys(POLICIES).map((k) => {
      const texts = (q) => q.prompt.options.map((o) => ({ body: o.text }));
      const [l, r] = [texts(p.left), texts(p.right)];
      const rel = l.map((o, i) => relation(k, o, r[i]));
      return [k, rel.every((x) => x === 'EXACT') ? 'EXACT' : rel.includes('DISTINCT') ? 'DISTINCT' : 'CANONICAL_EQUIVALENT'];
    }),
  );
  return { id, category: p.category, expected, results, agreement: Object.fromEntries(Object.keys(POLICIES).map((k) => [k, agrees(results[k], expected)])) };
});

// Focused probes the policy cares about.
const probes = {
  'QE-013 NFD->NFC': { input: codepoints('café'.normalize('NFD')), nfc: codepoints('café'.normalize('NFD').normalize('NFC')) },
  'QE-029 superscript two under NFKC': { input: '10²', nfkc: '10²'.normalize('NFKC'), nfc: '10²'.normalize('NFC') },
  'QE-056 vulgar half under NFKC': {
    input: '½',
    nfkc: '½'.normalize('NFKC'),
    nfkcCodepoints: codepoints('½'.normalize('NFKC')),
    note: 'NFKC yields U+2044 FRACTION SLASH, not U+002F SOLIDUS, so NFKC still would not equate "½" with "1/2".',
    nfkcEqualsAsciiHalf: '½'.normalize('NFKC') === '1/2',
  },
  'QE-030 Latin a vs Cyrillic a': {
    nfkcEqual: 'a'.normalize('NFKC') === '\u0430'.normalize('NFKC'),
    note: 'No normalization form folds confusables; UTS #39 skeletons are not available natively.',
  },
  'NBSP U+00A0 in prose': {
    nfc: codepoints('a\u00a0b'.normalize('NFC')),
    nfkc: codepoints('a\u00a0b'.normalize('NFKC')),
    jsWhitespaceClass: /\s/.test('\u00a0'),
    note: 'JS \\s matches NBSP; [ \\t] does not. Which whitespace set counts as prose whitespace is a policy choice.',
  },
  'ZWJ / ZWSP survive NFC': {
    zwsp: codepoints('a\u200bb'.normalize('NFC')),
    zwspMatchedByJsWhitespace: /\s/.test('\u200b'),
  },
  'Fullwidth digit under NFKC': { input: '１２', nfkc: '１２'.normalize('NFKC') },
  'Ligature fi under NFKC': { input: 'ﬁ', nfkc: 'ﬁ'.normalize('NFKC') },
  'Lone surrogate': {
    isWellFormed: 'a\ud800'.isWellFormed(),
    toWellFormed: codepoints('a\ud800'.toWellFormed()),
    note: 'String.prototype.isWellFormed lets validation reject ill-formed UTF-16 before hashing.',
  },
  'NFC idempotence sample': {
    idempotent: ['café', 'ﬁ', '10²', 'Å', 'Ω'].every((s) => s.normalize('NFC') === s.normalize('NFC').normalize('NFC')),
  },
  'Locale-insensitive case folding hazard': {
    turkishUpper: 'i'.toLocaleUpperCase('tr'),
    defaultUpper: 'i'.toUpperCase(),
    note: 'Not used (D04 forbids blanket lowercasing); recorded to show case operations are locale-dependent.',
  },
};

writeResult('b-unicode-text', {
  environment: environment([]),
  policies: {
    proseWhitespace:
      "CRLF/CR -> LF; runs of [ \\t] -> one space; spaces around LF removed; trim. Does NOT touch NBSP/ZWSP or other Unicode spaces.",
  },
  rows,
  summary: Object.fromEntries(
    Object.keys(POLICIES).map((k) => [k, `${rows.filter((r) => r.agreement[k]).length}/${rows.length}`]),
  ),
  ...(optionRows.length
    ? {
        optionRows,
        optionSummary: Object.fromEntries(
          Object.keys(POLICIES).map((k) => [k, `${optionRows.filter((r) => r.agreement[k]).length}/${optionRows.length}`]),
        ),
      }
    : {}),
  probes,
});

console.table(rows.map((r) => ({ id: r.id, expected: r.expected, ...Object.fromEntries(Object.entries(r.agreement).map(([k, v]) => [k, v ? 'ok' : `FAIL(${r.results[k]})`])) })));
console.log(Object.fromEntries(Object.keys(POLICIES).map((k) => [k, `${rows.filter((r) => r.agreement[k]).length}/${rows.length}`])));
if (optionRows.length) console.table(optionRows.map((r) => ({ id: r.id, expected: r.expected, ...Object.fromEntries(Object.entries(r.agreement).map(([k, v]) => [k, v ? 'ok' : `FAIL(${r.results[k]})`])) })));
console.log(JSON.stringify(probes, null, 1));
