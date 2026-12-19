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
  void input;
  throw new Error('normalizeText: not implemented (1.2 RED)');
}
