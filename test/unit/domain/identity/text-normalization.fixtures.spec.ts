import { describe, expect, it } from 'vitest';
import pairs from '../../../../fixtures/engine-01/1.1/pairs.json';
import {
  normalizeText,
  type TextKind,
} from '../../../../src/domain/identity/text-normalization.js';

// The text layer decides only part of the policy; see docs/engine-01/1.2-text-normalization.md §5.

interface Prompt {
  readonly body: string;
  readonly bodyKind?: string;
  readonly options?: readonly { readonly id: string; readonly text: string }[];
  readonly [key: string]: unknown;
}
interface Pair {
  readonly id: string;
  readonly left: { readonly representationVersion: number; readonly prompt: Prompt };
  readonly right: { readonly representationVersion: number; readonly prompt: Prompt };
  readonly expected: { readonly prompt: string };
  readonly invalid?: { readonly side: string; readonly reason: string };
}

const dataset = pairs as readonly Pair[];

const kindOf = (prompt: Prompt): TextKind => {
  if (prompt.bodyKind === undefined) return 'UNDECLARED';
  if (prompt.bodyKind === 'PROSE' || prompt.bodyKind === 'CODE') return prompt.bodyKind;
  throw new Error(`unknown bodyKind in fixture: ${prompt.bodyKind}`);
};

const norm = (text: string, kind: TextKind): string => {
  const result = normalizeText({ text, kind, representationVersion: 1 });
  if (!result.ok) throw new Error(`fixture text rejected: ${result.reason}`);
  return result.text;
};

const texts = (prompt: Prompt, normalize: boolean): readonly string[] => {
  const options = (prompt.options ?? []).map((o) =>
    normalize ? norm(o.text, 'UNDECLARED') : o.text,
  );
  return [normalize ? norm(prompt.body, kindOf(prompt)) : prompt.body, ...options];
};

const withoutText = (prompt: Prompt) =>
  JSON.stringify({
    ...prompt,
    body: null,
    options: prompt.options?.map((o) => ({ ...o, text: null })),
  });

const isTextOnly = (pair: Pair) =>
  !['INVALID', 'UNRESOLVED'].includes(pair.expected.prompt) &&
  pair.left.representationVersion === pair.right.representationVersion &&
  withoutText(pair.left.prompt) === withoutText(pair.right.prompt);

const textOnly = dataset.filter(isTextOnly);
const merged = dataset.filter((p) => ['EXACT', 'CANONICAL_EQUIVALENT'].includes(p.expected.prompt));

const textLabel = (pair: Pair): string => {
  const same = (a: readonly string[], b: readonly string[]) =>
    JSON.stringify(a) === JSON.stringify(b);
  if (same(texts(pair.left.prompt, false), texts(pair.right.prompt, false))) return 'EXACT';
  if (same(texts(pair.left.prompt, true), texts(pair.right.prompt, true)))
    return 'CANONICAL_EQUIVALENT';
  return 'DISTINCT';
};

describe('1.2 text layer against the frozen 1.1 pairs (AC-012)', () => {
  it('selects the documented 57 text-only and 38 merged pairs', () => {
    expect(dataset).toHaveLength(97);
    expect(textOnly).toHaveLength(57);
    expect(merged).toHaveLength(38);
  });

  it('includes every pair that discriminates the text rules', () => {
    const ids = textOnly.map((p) => p.id);
    for (const id of [
      'QE-012',
      'QE-013',
      'QE-078',
      'QE-092',
      'QE-014',
      'QE-015',
      'QE-076',
      'QE-077',
      'QE-079',
      'QE-093',
      'QE-025',
      'QE-026',
      'QE-029',
    ]) {
      expect(ids).toContain(id);
    }
  });

  it.each(textOnly)('$id: text projection gives the frozen prompt label', (pair) => {
    expect(textLabel(pair)).toBe(pair.expected.prompt);
  });

  it.each(merged)('$id: text layer never splits a merged pair', (pair) => {
    const [leftBody, ...leftOptions] = texts(pair.left.prompt, true);
    const [rightBody, ...rightOptions] = texts(pair.right.prompt, true);
    expect(leftBody).toBe(rightBody);
    expect([...leftOptions].sort()).toEqual([...rightOptions].sort());
  });

  it('QE-074: duplicate option content is visible only after normalization', () => {
    const pair = dataset.find((p) => p.id === 'QE-074');
    expect(pair?.invalid).toEqual({ side: 'RIGHT', reason: 'DUPLICATE_OPTION_CONTENT' });
    const options = pair?.right.prompt.options ?? [];
    expect(options[0]?.text).not.toBe(options[1]?.text);
    expect(new Set(options.map((o) => norm(o.text, 'UNDECLARED'))).size).toBe(1);
  });
});
