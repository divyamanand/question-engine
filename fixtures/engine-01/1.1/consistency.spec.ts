import { describe, expect, it } from 'vitest';
import { checkDataset, checkPair } from './consistency';
import type { Fixture } from './fixture.schema';

type Overrides = Omit<Partial<Fixture>, 'expected' | 'left' | 'right'> & {
  expected?: Partial<Fixture['expected']>;
  left?: Partial<Fixture['left']>;
  right?: Partial<Fixture['right']>;
};

const mcq = (options: [string, string][], order = 'IMMATERIAL') => ({
  type: 'MCQ', body: 'What is 2 + 3?', selectionMode: 'SINGLE', optionOrder: order,
  options: options.map(([id, text]) => ({ id, text })),
});

function pair(o: Overrides = {}): Fixture {
  return {
    id: 'QE-900', category: 'mcq', rationale: 'test', reviewStatus: 'PROPOSED',
    ...o,
    left: { bankId: 'bank-a', recordId: 'q-1', status: 'ACTIVE', representationVersion: 1,
      prompt: mcq([['a', '5'], ['b', '6']]), solution: { correctOptionIds: ['a'] }, ...o.left },
    right: { bankId: 'bank-a', recordId: 'q-2', status: 'ACTIVE', representationVersion: 1,
      prompt: mcq([['a', '5'], ['b', '6']]), solution: { correctOptionIds: ['a'] }, ...o.right },
    expected: { prompt: 'EXACT', solution: 'SAME', semantic: 'EQUIVALENT', action: 'DUPLICATE', ...o.expected },
  } as Fixture;
}

const reordered = mcq([['b', '6'], ['a', '5']]);
const distinctLabels = { prompt: 'DISTINCT', solution: 'NOT_COMPARABLE', semantic: 'RELATED', action: 'DISTINCT_PROMPT' } as const;

describe('checkPair: well-formed baseline', () => {
  it('accepts a consistent exact duplicate', () => {
    expect(checkPair(pair())).toEqual([]);
  });
});

describe('checkPair: prompt relation vs raw representation', () => {
  it('rejects EXACT when prompts differ', () => {
    expect(checkPair(pair({ right: { prompt: reordered } }))).toContain('EXACT requires identical prompt representations');
  });
  it('rejects CANONICAL_EQUIVALENT when prompts are identical', () => {
    expect(checkPair(pair({ expected: { prompt: 'CANONICAL_EQUIVALENT' } }))).toContain('identical prompt representations must be EXACT');
  });
  it('rejects DISTINCT when prompts are identical (reflexivity)', () => {
    expect(checkPair(pair({ expected: distinctLabels }))).toContain('identical prompt representations must be EXACT');
  });
  it('requires UNRESOLVED when representation versions differ', () => {
    expect(checkPair(pair({ right: { representationVersion: 2 } }))).toContain('different representation versions must be UNRESOLVED');
  });
});

describe('checkPair: semantic axis', () => {
  it('deterministic equivalence implies semantic EQUIVALENT', () => {
    expect(checkPair(pair({ expected: { semantic: 'RELATED' } }))).toContain('deterministically equal prompts must be semantically EQUIVALENT');
  });
  it('invalid input has UNKNOWN semantics', () => {
    const p = pair({ invalid: { side: 'RIGHT', reason: 'DANGLING_KEY' },
      expected: { prompt: 'INVALID', solution: 'NOT_COMPARABLE', semantic: 'EQUIVALENT', action: 'REJECT_INVALID' } });
    expect(checkPair(p)).toContain('INVALID pairs must have semantic UNKNOWN');
  });
});

describe('checkPair: solution axis', () => {
  it('NOT_COMPARABLE only when prompts are not equal', () => {
    expect(checkPair(pair({ expected: { solution: 'NOT_COMPARABLE' } }))).toContain('equal prompts need a comparable solution relation');
  });
  it('a missing solution is never SAME', () => {
    expect(checkPair(pair({ right: { solution: null } }))).toContain('a missing solution makes the solution relation UNKNOWN');
  });
  it('UNKNOWN needs a missing solution', () => {
    expect(checkPair(pair({ expected: { solution: 'UNKNOWN', action: 'INCOMPLETE' } }))).toContain('UNKNOWN requires at least one missing solution');
  });
  it('identical known solutions on identical prompts are SAME', () => {
    expect(checkPair(pair({ expected: { solution: 'DIFFERENT', action: 'ANSWER_CONFLICT' } }))).toContain('identical solutions on EXACT prompts must be SAME');
  });
  it('distinct prompts make solution NOT_COMPARABLE', () => {
    const p = pair({ right: { prompt: mcq([['a', '5'], ['b', '7']]) }, expected: { ...distinctLabels, solution: 'SAME' } });
    expect(checkPair(p)).toContain('non-equal prompts must have solution NOT_COMPARABLE');
  });
});

describe('checkPair: persistence decision table', () => {
  it.each([
    ['DUPLICATE for ARCHIVED stored record', { left: { status: 'ARCHIVED' } }, 'OFFER_RESTORE'],
    ['OFFER_RESTORE for ACTIVE stored record', { expected: { action: 'OFFER_RESTORE' } }, 'DUPLICATE'],
    ['DUPLICATE across banks', { right: { bankId: 'bank-b' } }, 'SEPARATE_BANK'],
    ['INCOMPLETE beaten by conflict', { right: { solution: { correctOptionIds: ['b'] } }, expected: { solution: 'DIFFERENT', action: 'INCOMPLETE' } }, 'ANSWER_CONFLICT'],
    ['restore beaten by incomplete', { left: { status: 'ARCHIVED' }, right: { solution: null }, expected: { solution: 'UNKNOWN', action: 'OFFER_RESTORE' } }, 'INCOMPLETE'],
    ['REVIEW for unresolved', { right: { representationVersion: 2 }, expected: { prompt: 'UNRESOLVED', solution: 'NOT_COMPARABLE', action: 'DUPLICATE' } }, 'REVIEW'],
  ] as [string, Overrides, string][])('rejects %s', (_name, o, want) => {
    expect(checkPair(pair(o))).toContain(`decision table requires ${want}`);
  });
  it('rejects a valid candidate when only the stored record is invalid', () => {
    const p = pair({ invalid: { side: 'LEFT', reason: 'BLANK_STEM' },
      expected: { prompt: 'INVALID', solution: 'NOT_COMPARABLE', semantic: 'UNKNOWN', action: 'REJECT_INVALID' } });
    expect(checkPair(p)).toContain('decision table requires REVIEW');
  });
  it('INVALID needs an invalid annotation and vice versa', () => {
    const p = pair({ expected: { prompt: 'INVALID', solution: 'NOT_COMPARABLE', semantic: 'UNKNOWN', action: 'REJECT_INVALID' } });
    expect(checkPair(p)).toContain('INVALID requires an invalid side and reason');
    expect(checkPair(pair({ invalid: { side: 'RIGHT', reason: 'BLANK_STEM' } }))).toContain('only INVALID pairs carry an invalid annotation');
  });
  it('the candidate is ACTIVE', () => {
    expect(checkPair(pair({ right: { status: 'ARCHIVED' } }))).toContain('the candidate (right) must be ACTIVE');
  });
});

describe('checkPair: review provenance', () => {
  it('APPROVED requires a named human approval', () => {
    expect(checkPair(pair({ reviewStatus: 'APPROVED' }))).toContain('APPROVED requires approval.approvedBy and approval.approvedAt');
  });
  it('approval is only recorded on APPROVED pairs', () => {
    expect(checkPair(pair({ approval: { approvedBy: 'owner', approvedAt: '2026-12-19' } }))).toContain('approval is only allowed when APPROVED');
  });
  it('DISPUTED requires a dispute note and only DISPUTED has one', () => {
    expect(checkPair(pair({ reviewStatus: 'DISPUTED' }))).toContain('DISPUTED requires a dispute note');
    expect(checkPair(pair({ dispute: 'x' }))).toContain('only DISPUTED pairs carry a dispute note');
  });
});

describe('checkDataset', () => {
  const a = mcq([['a', '5'], ['b', '6']]);
  const b = reordered;
  const c = mcq([['x', '5'], ['y', '6']]);
  const canon = { prompt: 'CANONICAL_EQUIVALENT' } as const;

  it('accepts distinct IDs and contents', () => {
    expect(checkDataset([pair({ id: 'QE-901' }), pair({ id: 'QE-902', right: { prompt: b }, expected: canon })])).toEqual([]);
  });
  it('rejects duplicate IDs', () => {
    expect(checkDataset([pair(), pair({ right: { prompt: b }, expected: canon })])).toContain('duplicate id QE-900');
  });
  it('rejects repeated pair content', () => {
    expect(checkDataset([pair({ id: 'QE-901' }), pair({ id: 'QE-902', rationale: 'again' })])).toContain('QE-902 repeats the records of QE-901');
  });
  it('rejects asymmetric relation labels on swapped pairs', () => {
    const fwd = pair({ id: 'QE-901', right: { prompt: b }, expected: canon });
    const back = pair({ id: 'QE-902', left: { prompt: b }, right: { prompt: a }, expected: { ...distinctLabels } });
    expect(checkDataset([fwd, back])).toContain('QE-902 and QE-901 are swapped but disagree on prompt/solution/semantic');
  });
  it('rejects labels that break transitivity', () => {
    const ab = pair({ id: 'QE-901', right: { prompt: b }, expected: canon });
    const ac = pair({ id: 'QE-902', right: { prompt: c, solution: { correctOptionIds: ['x'] } }, expected: canon });
    const bc = pair({ id: 'QE-903', left: { prompt: b }, right: { prompt: c, solution: { correctOptionIds: ['x'] } }, expected: { ...distinctLabels } });
    expect(checkDataset([ab, ac, bc])).toContain('QE-903 is DISTINCT but its prompts are equivalent through other fixtures');
  });
});
