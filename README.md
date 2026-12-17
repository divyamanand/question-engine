# Question Intelligence Engine

Standalone educational intelligence backend, independent of Memon. See the [product charter](docs/product-charter.md).

Current milestone: 00.1.1 — backend initialization. The Engine 01 [equivalence policy](docs/engine-01/1.1-equivalence-policy.md) and 59 proposed fixture pairs remain unchanged and require learner approval. No question algorithms, database or health endpoints are implemented.

## Local development

Use Node.js 24 LTS and npm.

```sh
nvm use
npm ci
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
npm start
```

The application listens on port 3000. An unregistered route such as `GET /` returns HTTP 404. Press Ctrl+C to shut down. Configuration, database connectivity and health routes arrive in subsequent milestones. To run only the original fixture suite:

```sh
npm test -- fixtures/engine-01/1.1/fixtures.spec.ts
```

See the [initialization decision record](docs/phase-00/00.1.1-backend-initialization.md). Follow RED → GREEN → REFACTOR. The learner implements core algorithms; the mentor prepares scaffolding, contracts, tests and reviews.
