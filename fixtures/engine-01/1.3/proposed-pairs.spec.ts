import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import frozen from '../1.1/pairs.json';
import { malformedCodes, type MnFixture, mnFixtureSchema, outsideGrammarDetails } from './fixture.schema';
import raw from './proposed-pairs.json';

const FROZEN_SHA256 = '10a199a948d96411ea7992f553fae0b3f69224dff8c65b64cc465b1a1ceb26ab';
const requiredCategories = [
  'c1-compatibility', 'arithmetic', 'algebra', 'fractions', 'exponents', 'precedence', 'equations', 'symbols',
  'latex', 'mixed', 'escaping', 'malformed', 'unsupported', 'ambiguous', 'educational', 'options', 'code',
  'cross-version', 'nesting',
];

const pairs: MnFixture[] = raw.map(p => mnFixtureSchema.parse(p));
type Side = MnFixture['left'];

// Test oracle for the approved c_1 text rules (policy §3 T1–T3), not an implementation of c_2.
const t12 = (s: string) => s.normalize('NFC').replace(/\r\n?/g, '\n');
const t3 = (s: string) => s.replace(/^[ \t]+|[ \t]+$/g, '').replace(/[ \t]+/g, ' ');
const c1Fields = (s: Side) => ({ bodyKind: s.prompt.bodyKind, body: s.prompt.body, options: s.prompt.options });
const c1Form = (s: Side) => ({
  bodyKind: s.prompt.bodyKind,
  body: s.prompt.bodyKind === 'PROSE' ? t3(t12(s.prompt.body)) : t12(s.prompt.body),
  options: s.prompt.options?.map(t12),
});
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function deriveC1(p: MnFixture) {
  if (same(c1Fields(p.left), c1Fields(p.right))) return 'EXACT';
  return same(c1Form(p.left), c1Form(p.right)) ? 'CANONICAL_EQUIVALENT' : 'DISTINCT';
}
const frozenById = new Map(frozen.map(q => [q.id, q]));
const markupOnStem = (s: Side) => s.prompt.mathMarkup !== undefined && s.prompt.bodyKind !== 'PROSE';

describe('1.3 proposed math-normalization corpus (annotations only)', () => {
  it('leaves the frozen 1.1 dataset byte-identical', () => {
    const bytes = readFileSync(new URL('../1.1/pairs.json', import.meta.url));
    expect(createHash('sha256').update(bytes).digest('hex')).toBe(FROZEN_SHA256);
  });
  it('has unique sequential IDs and covers every required category', () => {
    expect(pairs.map(p => p.id)).toEqual(pairs.map((_, i) => `MN-${String(i + 1).padStart(3, '0')}`));
    const categories = new Set(pairs.map(p => p.category));
    expect(requiredCategories.filter(c => !categories.has(c))).toEqual([]);
  });
  it.each(raw)('$id: validates the annotation envelope', (p) => {
    expect(mnFixtureSchema.safeParse(p).error?.issues ?? []).toEqual([]);
  });
  it.each(pairs)('$id: c_1 label is the frozen label or follows from the approved T1–T3', (p) => {
    expect(p.c1.prompt).toBe(deriveC1(p));
    if (p.c1.basis === 'FROZEN') {
      const q = frozenById.get(p.c1.ref);
      expect(q).toBeDefined();
      expect([p.left.prompt.body, p.right.prompt.body]).toEqual([q!.left.prompt.body, q!.right.prompt.body]);
      expect(p.left.prompt.mathMarkup ?? p.right.prompt.mathMarkup).toBeUndefined();
      expect(p.c1.prompt).toBe(q!.expected.prompt);
    }
  });
  it.each(pairs)('$id: proposed c_2 label respects the approved couplings', (p) => {
    const c2 = p.proposedC2;
    expect(c2.prompt === 'INVALID').toBe(c2.invalid !== undefined);
    if (c2.invalid?.reason === 'MALFORMED_MATH') expect(c2.invalid.code).toBeDefined();
    if (c2.invalid?.reason === 'MATH_MARKUP_NOT_PROSE') {
      const sides = { LEFT: [p.left], RIGHT: [p.right], BOTH: [p.left, p.right] }[c2.invalid.side];
      expect(sides.every(markupOnStem)).toBe(true);
    }
    if (p.left.representationVersion !== p.right.representationVersion) expect(c2.prompt).toBe('UNRESOLVED');
    else expect(p.left.representationVersion).toBe(2);
    if (c2.prompt === 'EXACT') expect(p.left).toEqual(p.right);
    const declared = [p.left, p.right].filter(s => s.prompt.mathMarkup).length;
    // R-2: undeclared text has the same form under c_2 as under c_1.
    if (declared === 0 && c2.prompt !== 'UNRESOLVED') expect(c2.prompt).toBe(deriveC1(p));
    // R-4: mathMarkup is part of prompt identity.
    if (declared === 1 && c2.prompt !== 'UNRESOLVED') expect(['DISTINCT', 'INVALID']).toContain(c2.prompt);
  });
  it.each(pairs.filter(p => p.proposedC2.opaque))('$id: OPAQUE annotations are coherent', (p) => {
    const invalidSide = p.proposedC2.invalid?.side;
    for (const o of p.proposedC2.opaque!) {
      expect(o.detail !== undefined).toBe(o.cause === 'OUTSIDE_GRAMMAR');
      const sides = { LEFT: [p.left], RIGHT: [p.right], BOTH: [p.left, p.right] }[o.side];
      expect(sides.every(s => s.prompt.mathMarkup)).toBe(true);
      const overlaps = invalidSide !== undefined && (invalidSide === 'BOTH' || o.side === 'BOTH' || invalidSide === o.side);
      expect(overlaps).toBe(false);
    }
  });
  it('covers every MALFORMED_MATH code and every OUTSIDE_GRAMMAR detail (AC-06, AC-07)', () => {
    const codes = new Set(pairs.map(p => p.proposedC2.invalid?.code));
    const details = new Set(pairs.flatMap(p => p.proposedC2.opaque ?? []).map(o => o.detail));
    expect(malformedCodes.filter(c => !codes.has(c))).toEqual([]);
    expect(outsideGrammarDetails.filter(d => !details.has(d))).toEqual([]);
  });
  it.each(pairs.filter(p => p.relatedFrozen))('$id: related frozen pairs exist', (p) => {
    for (const id of p.relatedFrozen!) expect(frozenById.has(id)).toBe(true);
  });
});
