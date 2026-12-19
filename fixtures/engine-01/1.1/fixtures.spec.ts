import { describe, expect, it } from 'vitest';
import { checkDataset, checkPair } from './consistency';
import { fixtureSchema } from './fixture.schema';
import pairs from './pairs.json';

const requiredCategories = [
  'mcq', 'metadata', 'scope', 'solution', 'prose', 'code', 'math', 'unicode', 'semantic', 'format', 'tree',
  'stimulus', 'invalid', 'uncertain', 'lifecycle', 'selection', 'rubric', 'option-reference', 'whitespace',
  'negation', 'case', 'transitivity',
];

describe('1.1 annotation dataset (not a classifier)', () => {
  it('contains at least 50 distinct fixture IDs', () => {
    expect(pairs.length).toBeGreaterThanOrEqual(50);
    expect(new Set(pairs.map(p => p.id)).size).toBe(pairs.length);
  });
  it('contains required categories and explicit uncertainty', () => {
    const categories = new Set(pairs.map(p => p.category));
    expect(requiredCategories.filter(c => !categories.has(c))).toEqual([]);
  });
  it('keeps every label at most PROPOSED or DISPUTED until a human approval is recorded', () => {
    for (const pair of pairs.map(p => fixtureSchema.parse(p))) {
      if (pair.reviewStatus === 'APPROVED') expect(pair.approval).toBeDefined();
    }
  });
  it('is frozen for 1.2: every pair is owner-approved and none is disputed', () => {
    const open = pairs.map(p => fixtureSchema.parse(p)).filter(p => p.reviewStatus !== 'APPROVED' || p.dispute);
    expect(open.map(p => p.id)).toEqual([]);
  });
  it.each(pairs)('$id: validates annotation envelope', (pair) => {
    const result = fixtureSchema.safeParse(pair);
    expect(result.error?.issues ?? []).toEqual([]);
  });
  it.each(pairs)('$id: annotation axes are internally consistent', (pair) => {
    expect(checkPair(fixtureSchema.parse(pair))).toEqual([]);
  });
  it('labels are symmetric, transitive and non-repeating across the dataset', () => {
    expect(checkDataset(pairs.map(p => fixtureSchema.parse(p)))).toEqual([]);
  });
});
