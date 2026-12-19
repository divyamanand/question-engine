import { z } from 'zod';

const record = z.object({
  bankId: z.string(), recordId: z.string(), status: z.enum(['ACTIVE','ARCHIVED']),
  representationVersion: z.number().int(),
  prompt: z.object({ type: z.string(), body: z.string() }).passthrough(),
  solution: z.record(z.string(), z.unknown()).nullable(),
}).passthrough();

// This validates the annotation envelope, not the question domain payload.
export const fixtureSchema = z.object({
  id: z.string().regex(/^QE-\d{3}$/),
  category: z.string().min(1), left: record, right: record,
  expected: z.object({
    prompt: z.enum(['EXACT','CANONICAL_EQUIVALENT','DISTINCT','UNRESOLVED','INVALID']),
    solution: z.enum(['SAME','DIFFERENT','UNKNOWN','NOT_COMPARABLE']),
    semantic: z.enum(['EQUIVALENT','FORMAT_VARIANT','NUMERICAL_VARIANT','RELATED','DISTINCT','UNKNOWN']),
    action: z.enum(['DUPLICATE','ANSWER_CONFLICT','INCOMPLETE','DISTINCT_PROMPT','SEPARATE_BANK','OFFER_RESTORE','REVIEW','REJECT_INVALID']),
  }).strict(),
  rationale: z.string().min(1),
  reviewStatus: z.enum(['PROPOSED','APPROVED','DISPUTED']),
}).strict();
