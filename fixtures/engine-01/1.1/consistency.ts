import { isDeepStrictEqual } from 'node:util';
import type { Fixture } from './fixture.schema';

// Annotation consistency only: every rule reads raw fixture fields and the labels.
// Nothing here canonicalizes or compares question content beyond raw deep equality.

type Action = Fixture['expected']['action'];

const isEqualPrompt = (p: Fixture['expected']['prompt']) => p === 'EXACT' || p === 'CANONICAL_EQUIVALENT';

export function expectedAction(pair: Fixture): Action | null {
  const { prompt, solution } = pair.expected;
  if (prompt === 'INVALID') return pair.invalid?.side === 'LEFT' ? 'REVIEW' : 'REJECT_INVALID';
  if (prompt === 'UNRESOLVED') return 'REVIEW';
  if (prompt === 'DISTINCT') return 'DISTINCT_PROMPT';
  if (pair.left.bankId !== pair.right.bankId) return 'SEPARATE_BANK';
  if (solution === 'DIFFERENT') return 'ANSWER_CONFLICT';
  if (solution === 'UNKNOWN') return 'INCOMPLETE';
  if (solution === 'SAME') return pair.left.status === 'ARCHIVED' ? 'OFFER_RESTORE' : 'DUPLICATE';
  return null;
}

export function checkPair(pair: Fixture): string[] {
  const errors: string[] = [];
  const fail = (cond: boolean, message: string) => { if (cond) errors.push(message); };
  const { left, right, expected: e } = pair;
  const identical = isDeepStrictEqual(left.prompt, right.prompt);
  const sameVersion = left.representationVersion === right.representationVersion;
  const equal = isEqualPrompt(e.prompt);
  const missing = left.solution === null || right.solution === null;

  fail(e.prompt === 'EXACT' && !identical, 'EXACT requires identical prompt representations');
  fail(e.prompt !== 'INVALID' && sameVersion && identical && e.prompt !== 'EXACT',
    'identical prompt representations must be EXACT');
  fail(e.prompt !== 'INVALID' && !sameVersion && e.prompt !== 'UNRESOLVED',
    'different representation versions must be UNRESOLVED');

  fail(equal && e.semantic !== 'EQUIVALENT', 'deterministically equal prompts must be semantically EQUIVALENT');
  fail(e.prompt === 'INVALID' && e.semantic !== 'UNKNOWN', 'INVALID pairs must have semantic UNKNOWN');

  fail(equal && e.solution === 'NOT_COMPARABLE', 'equal prompts need a comparable solution relation');
  fail(!equal && e.solution !== 'NOT_COMPARABLE', 'non-equal prompts must have solution NOT_COMPARABLE');
  if (equal) {
    fail(missing && e.solution !== 'UNKNOWN', 'a missing solution makes the solution relation UNKNOWN');
    fail(!missing && e.solution === 'UNKNOWN', 'UNKNOWN requires at least one missing solution');
    fail(e.prompt === 'EXACT' && !missing && isDeepStrictEqual(left.solution, right.solution) && e.solution !== 'SAME',
      'identical solutions on EXACT prompts must be SAME');
  }

  fail(e.prompt === 'INVALID' && !pair.invalid, 'INVALID requires an invalid side and reason');
  fail(e.prompt !== 'INVALID' && !!pair.invalid, 'only INVALID pairs carry an invalid annotation');
  const want = expectedAction(pair);
  fail(want !== null && want !== e.action, `decision table requires ${want}`);
  fail(right.status !== 'ACTIVE', 'the candidate (right) must be ACTIVE');

  const approved = pair.reviewStatus === 'APPROVED';
  fail(approved && !pair.approval, 'APPROVED requires approval.approvedBy and approval.approvedAt');
  fail(!approved && !!pair.approval, 'approval is only allowed when APPROVED');
  fail(pair.reviewStatus === 'DISPUTED' && !pair.dispute, 'DISPUTED requires a dispute note');
  fail(pair.reviewStatus !== 'DISPUTED' && !!pair.dispute, 'only DISPUTED pairs carry a dispute note');
  return errors;
}

const relationInputs = (r: Fixture['left']) =>
  ({ bankId: r.bankId, representationVersion: r.representationVersion, prompt: r.prompt, solution: r.solution });
const promptKey = (r: Fixture['left']) => ({ representationVersion: r.representationVersion, prompt: r.prompt });

export function checkDataset(pairs: Fixture[]): string[] {
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const p of pairs) {
    if (seen.has(p.id)) errors.push(`duplicate id ${p.id}`);
    seen.add(p.id);
  }

  pairs.forEach((b, j) => pairs.slice(0, j).forEach((a) => {
    if (isDeepStrictEqual([a.left, a.right], [b.left, b.right])) errors.push(`${b.id} repeats the records of ${a.id}`);
    const swapped = isDeepStrictEqual(relationInputs(a.left), relationInputs(b.right))
      && isDeepStrictEqual(relationInputs(a.right), relationInputs(b.left));
    const { prompt, solution, semantic } = a.expected;
    if (swapped && !isDeepStrictEqual({ prompt, solution, semantic },
      { prompt: b.expected.prompt, solution: b.expected.solution, semantic: b.expected.semantic })) {
      errors.push(`${b.id} and ${a.id} are swapped but disagree on prompt/solution/semantic`);
    }
  }));

  const nodes: ReturnType<typeof promptKey>[] = [];
  const parent: number[] = [];
  const node = (r: Fixture['left']) => {
    const key = promptKey(r);
    let i = nodes.findIndex((n) => isDeepStrictEqual(n, key));
    if (i < 0) { i = nodes.push(key) - 1; parent.push(i); }
    return i;
  };
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (const p of pairs) {
    const l = node(p.left), r = node(p.right);
    if (isEqualPrompt(p.expected.prompt)) parent[find(l)] = find(r);
  }
  for (const p of pairs) {
    const label = p.expected.prompt;
    if ((label === 'DISTINCT' || label === 'UNRESOLVED') && find(node(p.left)) === find(node(p.right))) {
      errors.push(`${p.id} is ${label} but its prompts are equivalent through other fixtures`);
    }
  }
  return errors;
}
