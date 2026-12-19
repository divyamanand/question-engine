import { fc, test } from '@fast-check/vitest';
import { describe, expect } from 'vitest';
import {
  ILL_FORMED_TEXT,
  normalizeText,
  type TextInput,
  type TextKind,
} from '../../../../src/domain/identity/text-normalization.js';

// Fixed seed so any counterexample can be replayed; fast-check also prints seed and path on failure.
const params = { seed: 20261219, numRuns: 1000 } as const;

const PROTECTED = [
  '\u00a0', // NBSP
  '\u202f', // narrow NBSP
  '\u200b', // zero-width space
  '\u200c', // ZWNJ
  '\u200d', // ZWJ
  '\ufeff', // BOM
  '\u0085', // NEL
  '\u2028',
  '\u2029',
  '\u3000',
  '\u2003',
  '\u000b',
  '\u000c',
] as const;

const kind = fc.constantFrom<TextKind>('PROSE', 'CODE', 'UNDECLARED');
const verbatimKind = fc.constantFrom<TextKind>('CODE', 'UNDECLARED');

// Bias generation towards the characters the transformations touch.
const interesting = fc.constantFrom(
  ' ',
  '\t',
  '\r',
  '\n',
  '\r\n',
  'e\u0301',
  '\u00e9',
  'a\u0307\u0323',
  '\u1100\u1161',
  '\u212b',
  '  ',
  ' \n',
  '\n ',
  '\t \t',
  'A',
  'a',
  ...PROTECTED,
);
const wellFormed = fc.oneof(
  fc.string({ unit: 'grapheme' }),
  fc.string({ unit: fc.oneof(interesting, fc.string({ unit: 'grapheme', maxLength: 1 })) }),
);
const binary = fc.string({ unit: 'binary' });
const loneSurrogate = fc.oneof(
  fc.integer({ min: 0xd800, max: 0xdbff }),
  fc.integer({ min: 0xdc00, max: 0xdfff }),
);
const illFormed = fc
  .tuple(binary, loneSurrogate, binary)
  .map(([before, unit, after]) => before + String.fromCharCode(unit) + after)
  .filter((text) => !text.isWellFormed());

const normalize = (text: string, k: TextKind) =>
  normalizeText({ text, kind: k, representationVersion: 1 });

const textOf = (text: string, k: TextKind): string => {
  const result = normalize(text, k);
  if (!result.ok) throw new Error(`unexpected ${result.reason}`);
  return result.text;
};

const count = (text: string, char: string) => text.split(char).length - 1;

describe('normalizeText properties (fast-check, seed 20261219)', () => {
  test.prop([wellFormed, kind], params)('AC-007 determinism', (text, k) => {
    expect(normalize(text, k)).toEqual(normalize(text, k));
  });

  test.prop([wellFormed, kind], params)('AC-008 idempotence', (text, k) => {
    const once = textOf(text, k);
    expect(textOf(once, k)).toBe(once);
  });

  test.prop([wellFormed, kind], params)('AC-009 closure: well-formed, NFC, no CR', (text, k) => {
    const out = textOf(text, k);
    expect(out.isWellFormed()).toBe(true);
    expect(out.normalize('NFC')).toBe(out);
    expect(out).not.toContain('\r');
  });

  test.prop([wellFormed, kind], params)('AC-001 canonical invariance (NFD, NFC)', (text, k) => {
    const out = textOf(text, k);
    expect(textOf(text.normalize('NFD'), k)).toBe(out);
    expect(textOf(text.normalize('NFC'), k)).toBe(out);
  });

  test.prop([binary, kind], params)('AC-009 valid binary input never fails', (text, k) => {
    fc.pre(text.isWellFormed());
    expect(normalize(text, k).ok).toBe(true);
  });

  test.prop([illFormed, kind], params)('AC-005 ill-formed input is rejected', (text, k) => {
    expect(normalize(text, k)).toEqual({ ok: false, reason: ILL_FORMED_TEXT });
  });

  test.prop([wellFormed, verbatimKind], params)(
    'AC-004 CODE and UNDECLARED: exactly T1 then T2',
    (text, k) => {
      expect(textOf(text, k)).toBe(text.normalize('NFC').replace(/\r\n?/g, '\n'));
    },
  );

  test.prop([wellFormed], params)(
    'AC-003 PROSE shape: no tab, no [ \\t] at ends or in runs',
    (text) => {
      const out = textOf(text, 'PROSE');
      expect(out).not.toContain('\t');
      expect(out).not.toContain('  ');
      expect(out.startsWith(' ')).toBe(false);
      expect(out.endsWith(' ')).toBe(false);
    },
  );

  test.prop([wellFormed], params)(
    'AC-003 PROSE changes nothing but [ \\t] runs: removing them gives T1+T2',
    (text) => {
      const strip = (s: string) => s.replace(/[ \t]+/g, '');
      expect(strip(textOf(text, 'PROSE'))).toBe(strip(textOf(text, 'UNDECLARED')));
    },
  );

  test.prop([wellFormed], params)('AC-003 PROSE equals T3 applied to the T1+T2 output', (text) => {
    const t1t2 = textOf(text, 'UNDECLARED');
    expect(textOf(text, 'PROSE')).toBe(t1t2.replace(/[ \t]+/g, ' ').replace(/^ | $/g, ''));
  });

  test.prop([wellFormed], params)('AC-003 PROSE refines UNDECLARED', (text) => {
    expect(textOf(textOf(text, 'UNDECLARED'), 'PROSE')).toBe(textOf(text, 'PROSE'));
  });

  test.prop([wellFormed, kind], params)('AC-006 protected code points survive', (text, k) => {
    const out = textOf(text, k);
    const nfc = text.normalize('NFC');
    for (const char of PROTECTED) expect(count(out, char)).toBe(count(nfc, char));
  });

  test.prop([wellFormed, kind], params)(
    'AC-006 case and non-whitespace content survive',
    (text, k) => {
      const visible = (s: string) => s.normalize('NFC').replace(/[ \t\r\n]+/g, '');
      expect(visible(textOf(text, k))).toBe(visible(text));
    },
  );

  test.prop([wellFormed, kind], params)('AC-010 no mutation of a frozen input', (text, k) => {
    const input: TextInput = Object.freeze({ text, kind: k, representationVersion: 1 });
    const snapshot = { ...input };
    normalizeText(input);
    expect(input).toEqual(snapshot);
  });
});
