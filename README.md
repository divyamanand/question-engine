# Question Intelligence Engine

Standalone educational intelligence backend, independent of Memon. See the [product charter](docs/product-charter.md).

Phase 00.1 provides the backend foundation: validated configuration, PostgreSQL connectivity, health endpoints, tests, containers and CI. See the [final handoff](docs/phase-00/final-handoff.md) for its status. The Engine 01 [equivalence policy](docs/engine-01/1.1-equivalence-policy.md) and its 59 proposed fixture pairs are unchanged and still need learner approval. No question algorithms are implemented.

## Run the whole stack

Requires Docker with Compose v2.

```sh
docker compose up -d --build --wait
curl -i http://127.0.0.1:3000/health/ready
docker compose down
```

If port 3000 or 15432 is taken, set `QE_APP_PORT` or `QE_DB_PORT`. `docker compose down --volumes` also deletes the local data. If `docker compose` is not recognised but `docker-compose` is installed, use that.

## Run the application on the host

Requires Node.js 24 LTS.

```sh
nvm use
npm ci
cp -n .env.example .env
docker compose up -d --wait db
npm run build
npm run start:local
```

| Endpoint            | Meaning                                                     |
| ------------------- | ----------------------------------------------------------- |
| `GET /health/live`  | 200 while the process runs, whatever the database state     |
| `GET /health/ready` | 200 when the database answers a query, 503 when it does not |

Configuration is validated before the server starts, and errors name the variable but never its value. Every variable is documented in the [database record](docs/phase-00/00.1.3-database.md#configuration). Production injects the environment and runs `npm start`; it does not read `.env`. Keep `.env` private.

Migrations are always explicit: `npm run migration:show`, `migration:run`, `migration:revert`. None exist yet.

## Add a feature

1. Branch from `main` and write the failing tests first.
2. If the schema changes: add the entity to `entities` in `src/database/database.options.ts`, then generate a migration against your local database and list its class in `src/database/migrations/index.ts`:

   ```sh
   npm run migration:run
   node --env-file=.env node_modules/typeorm/cli.js migration:generate --esm -d dist/database/data-source.js src/database/migrations/<Name>
   npm run format
   npm run migration:run
   ```

   Review the generated SQL and make sure `down` reverses `up`. The tests fail if a migration cannot be applied and reverted, or if entities and migrations disagree.

3. Open a pull request. CI runs every check.
4. Merge. GitHub Actions then migrates the staging database, deploys that commit and verifies the live service. See [staging](docs/phase-00/00.1.8-staging.md).

Migrations run before the new version starts, so each one must also work with the version still running. Add columns or tables first; remove old ones in a later release.

## Test

Tests start disposable PostgreSQL containers, so Docker must be running. Without it they fail; they are never skipped.

| Command                       | Covers                                              |
| ----------------------------- | --------------------------------------------------- |
| `npm test`                    | Everything below except the smoke scripts           |
| `npm run test:fixtures`       | The 120 Engine 01 annotation checks (no Docker)     |
| `npm run test:unit`           | Configuration and probe policy (no Docker)          |
| `npm run test:integration`    | Pool, timeouts and failures against real PostgreSQL |
| `npm run test:e2e`            | HTTP, outages, migrations and the compiled process  |
| `scripts/smoke-production.sh` | Compiled output with production dependencies only   |
| `scripts/smoke-compose.sh`    | Image and Compose stack, outage and persistence     |

With Colima, point Testcontainers at its socket first:

```sh
export DOCKER_HOST="unix://$HOME/.colima/default/docker.sock"
export TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE=/var/run/docker.sock
```

Also run `npm run format:check`, `npm run lint` and `npm run typecheck`. Follow RED → GREEN → REFACTOR. The learner implements core algorithms; the mentor prepares scaffolding, contracts, tests and reviews. Decisions and evidence for each milestone are in [docs/phase-00](docs/phase-00).
