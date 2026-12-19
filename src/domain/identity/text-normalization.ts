export const REPRESENTATION_VERSION = 1;
export type RepresentationVersion = typeof REPRESENTATION_VERSION;

export const BODY_KINDS = ['PROSE', 'CODE'] as const;
export type BodyKind = (typeof BODY_KINDS)[number];
export type TextKind = BodyKind | 'UNDECLARED';
const TEXT_KINDS: readonly string[] = [...BODY_KINDS, 'UNDECLARED'];

export const ILL_FORMED_TEXT = 'ILL_FORMED_TEXT';

export interface TextInput {
  readonly text: string;
  readonly kind: TextKind;
  readonly representationVersion: RepresentationVersion;
}

export type TextNormalizationResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: typeof ILL_FORMED_TEXT };

const LINE_ENDING = /\r\n?/g;
// Only U+0020 and U+0009 are whitespace in v1 (D12). Do not use trim() or \s:
// they also match NBSP, BOM, U+2028 and other characters OD08 keeps distinct.
const PROSE_WHITESPACE_RUN = /[ \t]+/g;

export function normalizeText(input: TextInput): TextNormalizationResult {
  if (input.representationVersion !== REPRESENTATION_VERSION) {
    throw new RangeError(`Unsupported representation version: ${input.representationVersion}`);
  }
  if (!TEXT_KINDS.includes(input.kind)) {
    throw new TypeError(`Unknown text kind: ${String(input.kind)}`);
  }
  if (!input.text.isWellFormed()) {
    return Object.freeze({ ok: false, reason: ILL_FORMED_TEXT });
  }
  const text = input.text.normalize('NFC').replace(LINE_ENDING, '\n');
  return Object.freeze({
    ok: true,
    text: input.kind === 'PROSE' ? collapseProseWhitespace(text) : text,
  });
}

function collapseProseWhitespace(text: string): string {
  return text.replace(PROSE_WHITESPACE_RUN, ' ').replace(/^ | $/g, '');
}
