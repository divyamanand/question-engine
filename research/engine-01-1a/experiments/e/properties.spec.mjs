import { afterAll, describe, expect } from 'vitest';
import { test, fc } from '@fast-check/vitest';
import canonicalize from 'canonicalize';
import { writeFileSync } from 'node:fs';
import { canonicalBody, mcqKeys, naiveBody } from './toy-identity.mjs';

const SEED = 20261219;
fc.configureGlobal({ seed: SEED, numRuns: 500 });
const record = {};

// Distinct, non-empty option texts so the toy's duplicate-text assumption holds.
const optionTexts = fc.uniqueArray(fc.string({ unit: 'grapheme', minLength: 1, maxLength: 8 }), {
  minLength: 2,
  maxLength: 6,
  selector: (s) => canonicalBody(s),
}).filter((xs) => xs.every((s) => canonicalBody(s).length > 0));

const mcq = (order) =>
  optionTexts.chain((texts) =>
    fc.record({
      texts: fc.constant(texts),
      correct: fc.subarray(texts.map((_, i) => i), { minLength: 1 }),
      perm: fc.shuffledSubarray(texts.map((_, i) => i), { minLength: texts.length, maxLength: texts.length }),
      body: fc.string({ unit: 'grapheme', minLength: 1, maxLength: 20 }),
      order: fc.constant(order),
    }),
  );

function build({ texts, correct, body, order }, perm, prefix) {
  const ids = perm.map((_, j) => `${prefix}${j}`);
  const options = perm.map((i, j) => ({ id: ids[j], text: texts[i] }));
  const idOf = new Map(perm.map((i, j) => [i, ids[j]]));
  return [
    { type: 'MCQ', body, options, optionOrder: order },
    { correctOptionIds: correct.map((i) => idOf.get(i)) },
  ];
}

describe('E. fast-check on a research-only toy identity', () => {
  test.prop([fc.string({ unit: 'grapheme' })])('NFC is idempotent (invariant)', (s) => {
    expect(s.normalize('NFC').normalize('NFC')).toBe(s.normalize('NFC'));
  });

  test.prop([fc.string({ unit: 'binary' })])('NFC never changes well-formedness (boundary)', (s) => {
    expect(s.normalize('NFC').isWellFormed()).toBe(s.isWellFormed());
  });

  test.prop([mcq('IMMATERIAL')])('metamorphic: permuting + renaming IMMATERIAL options keeps prompt and answer keys', (q) => {
    const identity = q.texts.map((_, i) => i);
    const a = mcqKeys(...build(q, identity, 'a'));
    const b = mcqKeys(...build(q, q.perm, 'x'));
    expect(b).toEqual(a);
  });

  test.prop([mcq('MEANINGFUL')])('metamorphic: permuting MEANINGFUL options changes the prompt key unless the order is unchanged', (q) => {
    const identity = q.texts.map((_, i) => i);
    const a = mcqKeys(...build(q, identity, 'a'));
    const b = mcqKeys(...build(q, q.perm, 'a'));
    const unchanged = q.perm.every((v, i) => v === i);
    expect(a.promptKey === b.promptKey).toBe(unchanged);
  });

  test.prop([fc.jsonValue()])('JCS output is a fixed point of parse + canonicalize', (v) => {
    const c = canonicalize(v);
    expect(canonicalize(JSON.parse(c))).toBe(c);
  });

  test.prop([fc.dictionary(fc.string(), fc.jsonValue())])('JCS output is independent of key insertion order', (o) => {
    const reversed = Object.fromEntries(Object.entries(o).reverse());
    expect(canonicalize(reversed)).toBe(canonicalize(o));
  });

  // Boundary/regression demo: fast-check must find and shrink a counterexample for a wrong canonicalizer.
  test('naive whitespace collapse on CODE bodies is caught and shrunk', async () => {
    const codeChar = fc.constantFrom('a', 'b', ' ', '\t', '\n', '(', ')', "'");
    const property = fc.property(
      fc.string({ unit: codeChar, minLength: 1, maxLength: 12 }),
      fc.string({ unit: codeChar, minLength: 1, maxLength: 12 }),
      (l, r) => (l === r) === (naiveBody(l, 'CODE') === naiveBody(r, 'CODE')),
    );
    // fast-check 5 exports no fc.check; fc.assert throws a report carrying seed, path, shrinks and counterexample.
    let report = null;
    try {
      await fc.assert(property, { seed: SEED, numRuns: 2000 });
    } catch (e) {
      report = e.message.split('\n').filter(Boolean).slice(0, 4);
    }
    record.naiveCodeCollapse = { failed: report !== null, report };
    expect(report).not.toBeNull();

    await fc.assert(
      fc.property(fc.string({ unit: codeChar, minLength: 1, maxLength: 12 }), fc.string({ unit: codeChar, minLength: 1, maxLength: 12 }),
        (l, r) => (l === r) === (canonicalBody(l, 'CODE') === canonicalBody(r, 'CODE'))),
      { seed: SEED, numRuns: 2000 },
    );
    record.codeAwareCanonicalizer = { failed: false, numRuns: 2000 };
  });
});

afterAll(() => {
  writeFileSync(
    new URL(`../../${process.env.RESULTS_DIR ?? 'results'}/e-fast-check.json`, import.meta.url),
    JSON.stringify({ seed: SEED, node: process.versions.node, ...record }, null, 2) + '\n',
  );
});
