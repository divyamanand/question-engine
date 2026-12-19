import { z } from 'zod';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const record = z.object({
  bankId: z.string(), recordId: z.string(), status: z.enum(['ACTIVE','ARCHIVED']),
  representationVersion: z.number().int(),
  prompt: z.object({ type: z.string(), body: z.string() }).passthrough(),
  solution: z.record(z.string(), z.unknown()).nullable(),
}).passthrough();

const expected = z.object({
  prompt: z.enum(['EXACT','CANONICAL_EQUIVALENT','DISTINCT','UNRESOLVED','INVALID']),
  solution: z.enum(['SAME','DIFFERENT','UNKNOWN','NOT_COMPARABLE']),
  semantic: z.enum(['EQUIVALENT','FORMAT_VARIANT','NUMERICAL_VARIANT','RELATED','DISTINCT','UNKNOWN']),
  action: z.enum(['DUPLICATE','ANSWER_CONFLICT','INCOMPLETE','DISTINCT_PROMPT','SEPARATE_BANK','OFFER_RESTORE','REVIEW','REJECT_INVALID']),
}).strict();

export const invalidReasons = [
  'DUPLICATE_OPTION_ID', 'DANGLING_KEY', 'EMPTY_KEY', 'NO_OPTIONS', 'TOO_FEW_OPTIONS', 'BLANK_STEM',
  'DUPLICATE_OPTION_CONTENT', 'MISSING_BANK', 'INVALID_VERSION', 'KEY_CARDINALITY', 'DUPLICATE_KEY', 'EMPTY_SOLUTION',
] as const;

// This validates the annotation envelope, not the question domain payload.
// left = the stored record, right = the incoming candidate; only `action` is directional.
export const fixtureSchema = z.object({
  id: z.string().regex(/^QE-\d{3}$/),
  category: z.string().min(1), left: record, right: record,
  expected,
  rationale: z.string().min(1),
  reviewStatus: z.enum(['PROPOSED','APPROVED','DISPUTED']),
  invalid: z.object({ side: z.enum(['LEFT','RIGHT','BOTH']), reason: z.enum(invalidReasons) }).strict().optional(),
  policyRefs: z.array(z.string().regex(/^(D|OD)\d{2}$/)).nonempty().optional(),
  dispute: z.string().min(1).optional(),
  approval: z.object({ approvedBy: z.string().min(1), approvedAt: isoDate }).strict().optional(),
  history: z.array(z.object({
    date: isoDate, by: z.string().min(1), change: z.string().min(1),
    previousExpected: expected.partial().optional(),
    previousRationale: z.string().optional(),
  }).strict()).nonempty().optional(),
}).strict();

export type Fixture = z.infer<typeof fixtureSchema>;
