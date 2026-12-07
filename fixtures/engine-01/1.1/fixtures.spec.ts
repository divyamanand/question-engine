import { describe, expect, it } from 'vitest';
import { fixtureSchema } from './fixture.schema';
import pairs from './pairs.json';

describe('1.1 annotation dataset (not a classifier)', () => {
  it('contains at least 50 distinct fixture IDs', () => {
    expect(pairs.length).toBeGreaterThanOrEqual(50);
    expect(new Set(pairs.map(p => p.id)).size).toBe(pairs.length);
  });
  it('contains required categories and explicit uncertainty', () => {
    const categories = new Set(pairs.map(p => p.category));
    for (const category of ['mcq','metadata','scope','solution','prose','code','math','unicode','semantic','format','tree','stimulus','invalid','uncertain','lifecycle']) {
      expect(categories.has(category)).toBe(true);
    }
  });
  it.each(pairs)('$id: validates annotation envelope', (pair) => {
    expect(fixtureSchema.safeParse(pair).success).toBe(true);
  });
  it.each(pairs)('$id: annotation axes are internally consistent', (pair) => {
    const {prompt, solution, action} = fixtureSchema.parse(pair).expected;
    if (prompt === 'INVALID') expect(action).toBe('REJECT_INVALID');
    if (prompt === 'UNRESOLVED') expect(action).toBe('REVIEW');
    if (prompt === 'DISTINCT') expect(action).toBe('DISTINCT_PROMPT');
    if (['INVALID','UNRESOLVED','DISTINCT'].includes(prompt)) expect(solution).toBe('NOT_COMPARABLE');
    if (action === 'DUPLICATE' || action === 'OFFER_RESTORE' || action === 'SEPARATE_BANK') {
      expect(['EXACT','CANONICAL_EQUIVALENT']).toContain(prompt);
      expect(solution).toBe('SAME');
    }
    if (action === 'ANSWER_CONFLICT') expect(solution).toBe('DIFFERENT');
    if (action === 'INCOMPLETE') expect(solution).toBe('UNKNOWN');
    if (action === 'SEPARATE_BANK') expect(pair.left.bankId).not.toBe(pair.right.bankId);
    if (action === 'OFFER_RESTORE') expect(pair.left.status).toBe('ARCHIVED');
  });
});
