# Question Intelligence Engine

Standalone educational intelligence backend, independent of Memon. See the [product charter](docs/product-charter.md).

Current milestone: 00.1.2 — environment configuration. The Engine 01 [equivalence policy](docs/engine-01/1.1-equivalence-policy.md) and 59 proposed fixture pairs remain unchanged and require learner approval. No question algorithms, database or health endpoints are implemented.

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
cp .env.example .env
npm run start:local
```

The local example uses port 3000. An unregistered route such as `GET /` returns HTTP 404. Press Ctrl+C to shut down. Production uses injected environment variables and `npm start`; it does not automatically load a local file. Both `NODE_ENV` (development, test or production) and `PORT` (canonical decimal integer 1–65535) are mandatory. Invalid settings fail before the HTTP server is created. Keep .env private; commit only .env.example. Database connectivity and health routes arrive in subsequent milestones. To run only the original fixture suite:

```sh
npm test -- fixtures/engine-01/1.1/fixtures.spec.ts
```

See the [initialization decision record](docs/phase-00/00.1.1-backend-initialization.md) and [environment configuration record](docs/phase-00/00.1.2-environment-configuration.md). Follow RED → GREEN → REFACTOR. The learner implements core algorithms; the mentor prepares scaffolding, contracts, tests and reviews.
