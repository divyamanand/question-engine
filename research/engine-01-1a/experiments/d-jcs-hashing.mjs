// Experiment D: RFC 8785 (JCS) serialization + node:crypto SHA-256, checked against independent vectors.
import { readFileSync, readdirSync } from 'node:fs';
import { createHash, webcrypto } from 'node:crypto';
import canonicalize from 'canonicalize';
import { canonicalize as jcsAlt } from 'json-canonicalize';
import { byId, environment, writeResult } from './lib.mjs';

const LIBS = { canonicalize, 'json-canonicalize': jcsAlt };
const vectorDir = new URL('../vectors/rfc8785/', import.meta.url);
const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex');

// 1. Upstream test vectors from the RFC author's repository (cyberphone/json-canonicalization @ 32a4819).
const vectorFiles = readdirSync(new URL('input/', vectorDir)).sort();
const vectors = vectorFiles.map((f) => {
  const input = JSON.parse(readFileSync(new URL(`input/${f}`, vectorDir), 'utf8'));
  const expected = readFileSync(new URL(`output/${f}`, vectorDir), 'utf8');
  return {
    file: f,
    ...Object.fromEntries(Object.entries(LIBS).map(([n, fn]) => [n, fn(input) === expected])),
  };
});

// 2. RFC 8785 Appendix B number samples (IEEE-754 hex -> expected JSON text; null = must be rejected).
const APPENDIX_B = [
  ['0000000000000000', '0'], ['8000000000000000', '0'], ['0000000000000001', '5e-324'],
  ['8000000000000001', '-5e-324'], ['7fefffffffffffff', '1.7976931348623157e+308'],
  ['ffefffffffffffff', '-1.7976931348623157e+308'], ['4340000000000000', '9007199254740992'],
  ['c340000000000000', '-9007199254740992'], ['4430000000000000', '295147905179352830000'],
  ['7fffffffffffffff', null], ['7ff0000000000000', null], ['44b52d02c7e14af5', '9.999999999999997e+22'],
  ['44b52d02c7e14af6', '1e+23'], ['44b52d02c7e14af7', '1.0000000000000001e+23'],
  ['444b1ae4d6e2ef4e', '999999999999999700000'], ['444b1ae4d6e2ef4f', '999999999999999900000'],
  ['444b1ae4d6e2ef50', '1e+21'], ['3eb0c6f7a0b5ed8c', '9.999999999999997e-7'],
  ['3eb0c6f7a0b5ed8d', '0.000001'], ['41b3de4355555553', '333333333.3333332'],
  ['41b3de4355555554', '333333333.33333325'], ['41b3de4355555555', '333333333.3333333'],
  ['41b3de4355555556', '333333333.3333334'], ['41b3de4355555557', '333333333.33333343'],
  ['becbf647612f3696', '-0.0000033333333333333333'], ['43143ff3c1cb0959', '1424953923781206.2'],
];
const fromHex = (hex) => Buffer.from(hex, 'hex').readDoubleBE(0);
const attempt = (fn) => {
  try {
    return { ok: true, value: fn() };
  } catch (e) {
    return { ok: false, error: e.message };
  }
};
const numbers = APPENDIX_B.map(([hex, expected]) => {
  const n = fromHex(hex);
  return {
    hex,
    expected,
    ...Object.fromEntries(
      Object.entries(LIBS).map(([name, fn]) => {
        const r = attempt(() => fn(n));
        const pass = expected === null ? !r.ok : r.ok && r.value === expected;
        return [name, { pass, got: r.ok ? r.value : `throws: ${r.error}` }];
      }),
    ),
  };
});

// 3. Edge probes where behaviour matters for identity input.
const EDGE = {
  'undefined object member': { a: 1, b: undefined },
  'undefined array element': [1, undefined],
  'lone surrogate string': { s: 'a\ud800' },
  'lone surrogate key': { ['\udc00']: 1 },
  'BigInt': { n: 10n },
  'Date (toJSON)': { d: new Date(0) },
  'Map (no enumerable keys)': { m: new Map([['k', 1]]) },
  'NFD vs NFC strings stay distinct': ['café'.normalize('NFD'), 'café'.normalize('NFC')],
  'UTF-16 key order (emoji before U+FB33)': { '\ufb33': 1, '\ud83d\ude02': 2 },
};
const edges = Object.fromEntries(
  Object.entries(EDGE).map(([k, v]) => [
    k,
    Object.fromEntries(Object.entries(LIBS).map(([n, fn]) => {
      const r = attempt(() => fn(v));
      return [n, r.ok ? (r.value === undefined ? '<undefined>' : r.value) : `throws: ${r.error}`];
    })),
  ]),
);

// 4. Fixture hashes. Prompt projection here is illustrative ({type, body} only), not the 1.7 fingerprint design.
const projection = (record, normalize) => ({
  type: record.prompt.type,
  body: normalize ? record.prompt.body.normalize('NFC') : record.prompt.body,
});
const fixtureHashes = ['QE-001', 'QE-013', 'QE-029', 'QE-030'].map((id) => {
  const p = byId(id);
  const row = { id, expectedPrompt: p.expected.prompt };
  for (const nfc of [false, true]) {
    const l = canonicalize(projection(p.left, nfc));
    const r = canonicalize(projection(p.right, nfc));
    row[nfc ? 'nfc' : 'raw'] = { leftCanonical: l, leftSha256: sha256(l), rightSha256: sha256(r), equal: sha256(l) === sha256(r) };
  }
  return row;
});

// Key order independence + independent digest implementation (WebCrypto) cross-check.
const reordered = { body: 'What is 2 + 3?', type: 'SHORT_ANSWER' };
const ordered = { type: 'SHORT_ANSWER', body: 'What is 2 + 3?' };
const canonical = canonicalize(ordered);
const webDigest = Buffer.from(await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical))).toString('hex');
const keyOrder = {
  canonical,
  sameAcrossKeyOrder: canonicalize(reordered) === canonical,
  nodeCryptoSha256: sha256(canonical),
  webCryptoSha256: webDigest,
  digestsAgree: webDigest === sha256(canonical),
  shellCheck: `printf '%s' '${canonical}' | shasum -a 256`,
};

// 5. Differential check between the two JCS libraries on the 59 fixture records (both sides).
const diff = [];
for (const id of Array.from({ length: 59 }, (_, i) => `QE-${String(i + 1).padStart(3, '0')}`)) {
  const p = byId(id);
  for (const side of ['left', 'right']) {
    if (canonicalize(p[side]) !== jcsAlt(p[side])) diff.push(`${id}.${side}`);
  }
}

// 6. Throughput: canonicalize + sha256 of an MCQ-sized record.
const mcq = byId('QE-031').left;
const N = 50_000;
for (let i = 0; i < 2000; i++) sha256(canonicalize(mcq));
const t0 = process.hrtime.bigint();
for (let i = 0; i < N; i++) sha256(canonicalize(mcq));
const perOpMicros = Number(process.hrtime.bigint() - t0) / N / 1000;

const out = {
  environment: environment(['canonicalize', 'json-canonicalize']),
  vectorSource: 'https://github.com/cyberphone/json-canonicalization/tree/32a48195b9b20fe67b1795e39e4509f14d860b45/testdata (Apache-2.0)',
  vectors,
  appendixB: numbers,
  appendixBSummary: Object.fromEntries(Object.keys(LIBS).map((n) => [n, `${numbers.filter((x) => x[n].pass).length}/${numbers.length}`])),
  edges,
  fixtureHashes,
  keyOrder,
  differentialFixtureMismatches: diff,
  throughput: { record: 'QE-031.left', iterations: N, meanMicrosPerCanonicalizeAndSha256: +perOpMicros.toFixed(2) },
};
writeResult('d-jcs-hashing', out);

console.table(vectors);
console.log('Appendix B:', out.appendixBSummary);
console.table(numbers.filter((x) => Object.keys(LIBS).some((n) => !x[n].pass)).map((x) => ({ hex: x.hex, expected: x.expected, ...Object.fromEntries(Object.keys(LIBS).map((n) => [n, x[n].got])) })));
console.log(JSON.stringify(edges, null, 1));
console.table(fixtureHashes.map((f) => ({ id: f.id, expected: f.expectedPrompt, rawEqual: f.raw.equal, nfcEqual: f.nfc.equal })));
console.log(keyOrder, 'diff:', diff.length, 'throughput µs:', out.throughput.meanMicrosPerCanonicalizeAndSha256);
