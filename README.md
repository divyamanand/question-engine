# Question Intelligence Engine

Standalone backend, independent of Memon. Target stack: NestJS, TypeORM, PostgreSQL; pure TypeScript domain with Vitest and Zod.

Current milestone: Engine 1 / 1.1 — Question Equivalence Policy. Draft policy and fixture labels require learner approval. No question classifier, database, HTTP service, normalization, hashing, embeddings or AI integration is implemented in this milestone.

The learner implements core algorithms; the mentor prepares contracts, fixtures, tests, infrastructure and reviews. Follow Red → Green → Refactor.

See `docs/engine-01/1.1-equivalence-policy.md` when added. Run `npm install` and `npm test` once the fixture harness is committed.
