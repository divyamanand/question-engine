export const REPRESENTATION_VERSION = 1;
export type RepresentationVersion = typeof REPRESENTATION_VERSION;

export const BODY_KINDS = ['PROSE', 'CODE'] as const;
export type BodyKind = (typeof BODY_KINDS)[number];
export type TextKind = BodyKind | 'UNDECLARED';

export const ILL_FORMED_TEXT = 'ILL_FORMED_TEXT';

export interface TextInput {
  readonly text: string;
  readonly kind: TextKind;
  readonly representationVersion: RepresentationVersion;
}

export type TextNormalizationResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: typeof ILL_FORMED_TEXT };

export function normalizeText(input: TextInput): TextNormalizationResult {
  if (input.representationVersion !== REPRESENTATION_VERSION) {
    throw new RangeError(`Unsupported representation version: ${input.representationVersion}`);
  }
  if (input.kind !== 'PROSE' && input.kind !== 'CODE' && input.kind !== 'UNDECLARED') {
    throw new TypeError(`Unknown text kind: ${String(input.kind)}`);
  }
  if (!input.text.isWellFormed()) {
    return Object.freeze({ ok: false, reason: ILL_FORMED_TEXT });
  }
  let text = input.text.normalize('NFC').replace(/\r\n?/g, '\n');
  if (input.kind === 'PROSE') {
    text = text
      .replace(/[ \t]+/g, ' ')
      .replace(/^ /, '')
      .replace(/ $/, '');
  }
  return Object.freeze({ ok: true, text });
}
