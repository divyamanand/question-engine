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

// MD14 (revised): structural codes (stage 1) and construct-completeness codes (stage 3). Closed list.
export const malformedCodes = [
  'UNTERMINATED_SPAN', 'UNMATCHED_CLOSE', 'NESTED_SPAN', 'EMPTY_SPAN', 'INVALID_ESCAPE', 'UNBALANCED_BRACE',
  'MISSING_SCRIPT_ARGUMENT', 'DOUBLE_SCRIPT', 'MISSING_COMMAND_ARGUMENT',
] as const;

// Diagnostics for OPAQUE spans; never part of identity.
export const opaqueCauses = ['UNKNOWN_COMMAND', 'UNKNOWN_CONTROL_SYMBOL', 'UNKNOWN_CHARACTER', 'OUTSIDE_GRAMMAR'] as const;
export const outsideGrammarDetails = [
  'UNBRACED_COMMAND_ARGUMENT', 'UNBRACED_MULTI_DIGIT_SCRIPT', 'UNSUPPORTED_SCRIPT_ARGUMENT', 'MISSING_SCRIPT_BASE',
  'EMPTY_GROUP', 'EMPTY_SQRT_INDEX',
] as const;

export const decisionIds = Array.from({ length: 15 }, (_, i) => `MD${String(i + 1).padStart(2, '0')}`);

const c1Label = z.enum(['EXACT', 'CANONICAL_EQUIVALENT', 'DISTINCT']);
const c2Label = z.enum(['EXACT', 'CANONICAL_EQUIVALENT', 'DISTINCT', 'UNRESOLVED', 'INVALID']);
const invalid = z.object({
  side: z.enum(['LEFT', 'RIGHT', 'BOTH']),
  reason: z.enum(['MALFORMED_MATH', 'MATH_MARKUP_NOT_PROSE']),
  code: z.enum(malformedCodes).optional(),
}).strict();
const opaque = z.object({
  side: z.enum(['LEFT', 'RIGHT', 'BOTH']),
  cause: z.enum(opaqueCauses),
  detail: z.enum(outsideGrammarDetails).optional(),
}).strict();
const proposedC2 = z.object({
  prompt: c2Label,
  invalid: invalid.optional(),
  // Sides with at least one OPAQUE span, with the first diagnostic cause in scan order.
  opaque: z.array(opaque).nonempty().optional(),
}).strict();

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
  proposedC2,
  rationale: z.string().min(1),
  decisionRefs: z.array(z.enum(decisionIds as [string, ...string[]])).nonempty(),
  reviewStatus: z.literal('PROPOSED'),
  relatedFrozen: z.array(z.string().regex(/^QE-\d{3}$/)).nonempty().optional(),
  history: z.array(z.object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), by: z.string().min(1), change: z.string().min(1),
    // Previous labels may use sub-codes retired by a later revision, so the code is free text here.
    previousProposedC2: z.object({ prompt: c2Label, invalid: invalid.extend({ code: z.string().optional() }).optional() }).strict(),
    previousRationale: z.string().min(1),
  }).strict()).nonempty().optional(),
}).strict();

export type MnFixture = z.infer<typeof mnFixtureSchema>;
