// Experiment B: native JavaScript Unicode/whitespace capabilities against the text fixtures.
import { byId, codepoints, environment, writeResult } from './lib.mjs';

// Pairs whose prompts differ only in `body` (plus bodyKind for code). Expected labels come from pairs.json.
const IDS = [
  'QE-012', 'QE-013', 'QE-014', 'QE-015', 'QE-016', 'QE-017', 'QE-018', 'QE-019', 'QE-020', 'QE-021', 'QE-022',
  'QE-023', 'QE-024', 'QE-025', 'QE-026', 'QE-027', 'QE-028', 'QE-029', 'QE-030', 'QE-056', 'QE-058',
];

const proseWhitespace = (s) => s.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();

// Candidate policies. Each maps (body, bodyKind) -> canonical string.
const POLICIES = {
  raw: (s) => s,
  nfc: (s) => s.normalize('NFC'),
  nfkc: (s) => s.normalize('NFKC'),
  'nfc+ws(all)': (s) => proseWhitespace(s.normalize('NFC')),
  'nfkc+ws(all)': (s) => proseWhitespace(s.normalize('NFKC')),
  // Proposed D04 reading: whitespace treatment only for plain prose; code bodies get NFC only.
  'nfc+ws(prose only)': (s, kind) => (kind === 'CODE' ? s.normalize('NFC') : proseWhitespace(s.normalize('NFC'))),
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
  probes,
});

console.table(rows.map((r) => ({ id: r.id, expected: r.expected, ...Object.fromEntries(Object.entries(r.agreement).map(([k, v]) => [k, v ? 'ok' : `FAIL(${r.results[k]})`])) })));
console.log(Object.fromEntries(Object.keys(POLICIES).map((k) => [k, `${rows.filter((r) => r.agreement[k]).length}/${rows.length}`])));
console.log(JSON.stringify(probes, null, 1));
