import { z } from 'zod';

// Annotation envelope for the proposed 1.3 corpus. Records are illustrative, not the 1.3 domain contract.
const side = z.object({
  representationVersion: z.union([z.literal(1), z.literal(2)]),
  prompt: z.object({
    bodyKind: z.enum(['PROSE', 'CODE']).optional(),
    mathMarkup: z.literal('LATEX_INLINE').optional(),
    body: z.string(),
    options: z.array(z.string()).min(2).optional(),
  }).strict(),
}).strict();

export const malformedCodes = [
  'UNTERMINATED_SPAN', 'UNMATCHED_CLOSE', 'NESTED_SPAN', 'EMPTY_SPAN', 'INVALID_ESCAPE', 'UNBALANCED_BRACE',
  'MISSING_SCRIPT_ARGUMENT', 'AMBIGUOUS_SCRIPT_ARGUMENT', 'MISSING_SCRIPT_BASE', 'DOUBLE_SCRIPT',
  'MISSING_COMMAND_ARGUMENT', 'EMPTY_GROUP',
] as const;

export const decisionIds = Array.from({ length: 15 }, (_, i) => `MD${String(i + 1).padStart(2, '0')}`);

const c1Label = z.enum(['EXACT', 'CANONICAL_EQUIVALENT', 'DISTINCT']);

export const mnFixtureSchema = z.object({
  id: z.string().regex(/^MN-\d{3}$/),
  category: z.string().min(1),
  left: side,
  right: side,
  // c1 compares only c_1 fields (bodyKind, body, options); mathMarkup has no c_1 meaning.
  // Approved basis only when FROZEN (a 1.1 pair); DERIVED labels follow from the approved T1–T3 and are not separately approved.
  c1: z.discriminatedUnion('basis', [
    z.object({ prompt: c1Label, basis: z.literal('FROZEN'), ref: z.string().regex(/^QE-\d{3}$/) }).strict(),
    z.object({ prompt: c1Label, basis: z.literal('DERIVED') }).strict(),
  ]),
  proposedC2: z.object({
    prompt: z.enum(['EXACT', 'CANONICAL_EQUIVALENT', 'DISTINCT', 'UNRESOLVED', 'INVALID']),
    invalid: z.object({
      side: z.enum(['LEFT', 'RIGHT', 'BOTH']),
      reason: z.enum(['MALFORMED_MATH', 'MATH_MARKUP_NOT_PROSE']),
      code: z.enum(malformedCodes).optional(),
    }).strict().optional(),
  }).strict(),
  rationale: z.string().min(1),
  decisionRefs: z.array(z.enum(decisionIds as [string, ...string[]])).nonempty(),
  reviewStatus: z.literal('PROPOSED'),
  relatedFrozen: z.array(z.string().regex(/^QE-\d{3}$/)).nonempty().optional(),
}).strict();

export type MnFixture = z.infer<typeof mnFixtureSchema>;
