import { describe, expect, it } from 'vitest';
import {
  ILL_FORMED_TEXT,
  normalizeText,
  type TextInput,
  type TextKind,
} from '../../../../src/domain/identity/text-normalization.js';

const KINDS: readonly TextKind[] = ['PROSE', 'CODE', 'UNDECLARED'];
const VERBATIM_KINDS: readonly TextKind[] = ['CODE', 'UNDECLARED'];

const normalize = (text: string, kind: TextKind) =>
  normalizeText({ text, kind, representationVersion: 1 });

const ok = (text: string) => ({ ok: true, text });

type Case = readonly [name: string, input: string, expected: string];

describe('normalizeText (1.2, representation version 1)', () => {
  describe('T1: Unicode NFC, every kind (AC-001)', () => {
    const cases: readonly Case[] = [
      ['decomposed e + acute', 'cafe\u0301', 'caf\u00e9'],
      ['already composed', 'caf\u00e9', 'caf\u00e9'],
      ['Hangul jamo compose', '\u1100\u1161', '\uac00'],
      ['combining marks reorder (dot below before dot above)', 'a\u0307\u0323', '\u1ea1\u0307'],
      ['canonical singleton OHM SIGN', '\u2126', '\u03a9'],
      ['canonical singleton KELVIN SIGN', '\u212a', 'K'],
      ['canonical singleton ANGSTROM SIGN', '\u212b', '\u00c5'],
      ['GREEK QUESTION MARK is canonically ;', '\u037e', ';'],
    ];
    for (const kind of KINDS) {
      it.each(cases)(`${kind}: %s`, (_name, input, expected) => {
        expect(normalize(input, kind)).toEqual(ok(expected));
      });
    }

    it('makes both combining-mark orders identical', () => {
      expect(normalize('a\u0323\u0307', 'CODE')).toEqual(normalize('a\u0307\u0323', 'CODE'));
    });
  });

  describe('T2: CRLF and CR become LF, every kind (AC-002)', () => {
    const cases: readonly Case[] = [
      ['CRLF', 'a\r\nb', 'a\nb'],
      ['lone CR', 'a\rb', 'a\nb'],
      ['CR CR LF is two breaks', 'a\r\r\nb', 'a\n\nb'],
      ['LF CR is two breaks', 'a\n\rb', 'a\n\nb'],
      ['trailing CR', 'a\r', 'a\n'],
      ['leading CRLF', '\r\na', '\na'],
      ['LF untouched', 'a\nb', 'a\nb'],
    ];
    for (const kind of KINDS) {
      it.each(cases)(`${kind}: %s`, (_name, input, expected) => {
        expect(normalize(input, kind)).toEqual(ok(expected));
      });
    }

    it('CODE keeps indentation after converting CRLF (QE-078)', () => {
      expect(normalize('if x:\r\n    print(1)', 'CODE')).toEqual(ok('if x:\n    print(1)'));
    });
  });

  describe('T3: PROSE whitespace (AC-003)', () => {
    const cases: readonly Case[] = [
      ['leading and trailing spaces', '  Define deadlock.  ', 'Define deadlock.'],
      ['inner run of spaces', 'Define  deadlock.', 'Define deadlock.'],
      ['inner run of tabs', 'Define\t\tdeadlock.', 'Define deadlock.'],
      ['a single tab becomes a space', 'a\tb', 'a b'],
      ['mixed space and tab run', 'a \t \tb', 'a b'],
      ['tabs at the ends', '\ta\t', 'a'],
      ['single inner space untouched', 'a b', 'a b'],
      ['spaces around LF collapse but are not stripped', 'a  \n  b', 'a \n b'],
      ['single spaces around LF survive', 'a \n b', 'a \n b'],
      ['leading LF survives', '\nA', '\nA'],
      ['trailing LF survives', 'A\n', 'A\n'],
      ['space before a trailing LF survives', 'A \n', 'A \n'],
      ['trim stops at LF', ' \n A ', '\n A'],
      ['blank text becomes empty', ' \t ', ''],
      ['empty text', '', ''],
      ['CRLF then trim', '  a\r\n  ', 'a\n'],
    ];
    it.each(cases)('%s', (_name, input, expected) => {
      expect(normalize(input, 'PROSE')).toEqual(ok(expected));
    });
  });

  describe('CODE and UNDECLARED get T1 and T2 only (AC-004)', () => {
    const verbatim = [
      '  Define deadlock.  ',
      'Define  deadlock.',
      'if x:\n    print(1)',
      "print('a  b')",
      '\tindented\t',
      'a \n b',
      ' \t ',
      '5 ',
    ];
    for (const kind of VERBATIM_KINDS) {
      it.each(verbatim)(`${kind}: keeps %j`, (input) => {
        expect(normalize(input, kind)).toEqual(ok(input));
      });
    }
  });

  describe('protected differences survive in every kind (AC-006)', () => {
    const protectedTexts: readonly (readonly [string, string])[] = [
      ['upper case', 'What does US stand for?'],
      ['lower case', 'What does us stand for?'],
      ['punctuation', 'Explain the operator !=.'],
      ['math notation', 'Evaluate 2*(3+4).'],
      ['superscript two', 'What is 10\u00b2?'],
      ['vulgar fraction', 'Evaluate \u00bd + \u00bd.'],
      ['fi ligature', '\ufb01le'],
      ['full-width A', '\uff21'],
      ['Cyrillic a', 'Identify variable \u0430.'],
      ['Greek omicron', '\u03bf'],
      ['NBSP', 'Convert 10\u00a0km to m.'],
      ['narrow NBSP', '10\u202fkm'],
      ['zero-width space', 'Define dead\u200block.'],
      ['zero-width non-joiner', 'a\u200cb'],
      ['zero-width joiner', 'a\u200db'],
      ['leading BOM', '\ufeffDefine deadlock.'],
      ['trailing BOM', 'Define deadlock.\ufeff'],
      ['NEL', 'a\u0085b'],
      ['line separator', 'a\u2028b'],
      ['paragraph separator', 'a\u2029b'],
      ['ideographic space', 'a\u3000b'],
      ['em space', 'a\u2003b'],
      ['vertical tab', 'a\u000bb'],
      ['form feed', 'a\u000cb'],
      ['NBSP at the ends', '\u00a0a\u00a0'],
      ['ideographic space at the ends', '\u3000a\u3000'],
    ];
    for (const kind of KINDS) {
      it.each(protectedTexts)(`${kind}: %s`, (_name, input) => {
        expect(normalize(input, kind)).toEqual(ok(input));
      });
    }

    it('keeps distinct inputs distinct', () => {
      const pairs: readonly (readonly [string, string])[] = [
        ['US', 'us'],
        ['!', '!='],
        ['10\u00b2', '102'],
        ['\u00bd', '1/2'],
        ['a', '\u0430'],
        ['10\u00a0km', '10 km'],
        ['dead\u200block', 'deadlock'],
        ['\ufeffa', 'a'],
        ['2+3', '2 + 3'],
      ];
      for (const kind of KINDS) {
        for (const [left, right] of pairs) {
          expect(normalize(left, kind)).not.toEqual(normalize(right, kind));
        }
      }
    });
  });

  describe('ILL_FORMED_TEXT before T1 (AC-005)', () => {
    const illFormed: readonly (readonly [string, string])[] = [
      ['lone high surrogate', '\ud800'],
      ['lone low surrogate', '\udc00'],
      ['reversed pair', '\udc00\ud800'],
      ['high surrogate at the end', 'abc\ud83d'],
      ['surrogate inside prose', 'Define \udfff deadlock.'],
      ['surrogate next to a combining mark', 'e\u0301\ud800'],
      ['surrogate in otherwise dirty prose', '  a\r\n\ud800  '],
    ];
    for (const kind of KINDS) {
      it.each(illFormed)(`${kind}: %s`, (_name, input) => {
        expect(normalize(input, kind)).toEqual({ ok: false, reason: ILL_FORMED_TEXT });
      });
    }

    it.each(KINDS)('%s: a valid astral pair passes', (kind) => {
      expect(normalize('\ud83d\ude00', kind)).toEqual(ok('\ud83d\ude00'));
    });

    it('names the reason exactly as the 1.2 contract does', () => {
      expect(ILL_FORMED_TEXT).toBe('ILL_FORMED_TEXT');
    });
  });

  describe('determinism and idempotence on examples (AC-007, AC-008)', () => {
    const samples = ['  cafe\u0301\r\n\tx  ', 'a\u0307\u0323', '\u212b\r', 'Define  deadlock.'];
    for (const kind of KINDS) {
      it.each(samples)(`${kind}: %j`, (input) => {
        const first = normalize(input, kind);
        expect(normalize(input, kind)).toEqual(first);
        if (!first.ok) throw new Error('expected a valid sample');
        expect(normalize(first.text, kind)).toEqual(first);
      });
    }
  });

  describe('immutability (AC-010)', () => {
    it('does not mutate a frozen input and returns a frozen result', () => {
      const input: TextInput = Object.freeze({
        text: '  a  ',
        kind: 'PROSE',
        representationVersion: 1,
      });
      const result = normalizeText(input);
      expect(input).toEqual({ text: '  a  ', kind: 'PROSE', representationVersion: 1 });
      expect(result).toEqual(ok('a'));
      expect(Object.isFrozen(result)).toBe(true);
    });

    it('returns a frozen rejection', () => {
      expect(Object.isFrozen(normalize('\ud800', 'PROSE'))).toBe(true);
    });
  });

  describe('version and kind guards (AC-011)', () => {
    it.each([0, 2, 1.5, Number.NaN, -1])('rejects representation version %s', (version) => {
      expect(() =>
        normalizeText({ text: 'a', kind: 'PROSE', representationVersion: version as 1 }),
      ).toThrow(RangeError);
    });

    it.each(['MATH', 'prose', 'MIXED', '', undefined])('rejects kind %j', (kind) => {
      expect(() =>
        normalizeText({ text: 'a', kind: kind as TextKind, representationVersion: 1 }),
      ).toThrow(TypeError);
    });

    it('checks the kind before well-formedness', () => {
      expect(() =>
        normalizeText({ text: '\ud800', kind: 'MATH' as TextKind, representationVersion: 1 }),
      ).toThrow(TypeError);
    });

    it('checks the version before the kind', () => {
      expect(() =>
        normalizeText({ text: 'a', kind: 'MATH' as TextKind, representationVersion: 2 as 1 }),
      ).toThrow(RangeError);
    });

    it('checks the version before well-formedness', () => {
      expect(() =>
        normalizeText({ text: '\ud800', kind: 'PROSE', representationVersion: 2 as 1 }),
      ).toThrow(RangeError);
    });
  });
});
