# Engine 01 database design: verification harness

This harness backs the claims in [engine-01-database-review.md](../engine-01-database-review.md) (checks D01–T03) and [engine-01-database-final-review.md](../engine-01-database-final-review.md) (K01, X01–X16). It is not a migration, not application code and not part of any test suite. It runs only against a throwaway PostgreSQL server.

| File | Content |
| --- | --- |
| `schema.sql` | The revised LLD §2 tables and §4 privileges, verbatim, plus a v1 policy seed row |
| `verify.mjs` | Creates `qe_owner` and `qe_app` roles and a fresh database, applies `schema.sql` as `qe_owner`, runs the original 44 checks (the first compares this file with the LLD SQL), mostly as `qe_app` (two connections for races), then the final-review checks, and drops the database |
| `verify-final.mjs` | The final review's 17 checks (K01, X01–X16), called by `verify.mjs`. They follow the 1.8 single-policy path (E1-DB-017): no advisory policy gate, unlike the original admission helper |
| `results.json` | Output of the last run. UUIDs, database names and fingerprints differ on every run; codes, constraint names and PASS/FAIL do not |

## Run it

```sh
docker run --rm -d --name qe-dbverify -e POSTGRES_PASSWORD=verify -p 127.0.0.1:55432:5432 \
  postgres:18.7-bookworm@sha256:d61945156bb80d74caf2b77220d826eca2c1bc4e28fc8d9a4b3b7addd490ad3d
# from the repository root, after npm ci (uses the project's pg 8.23.1 and typeorm 1.1.4)
ADMIN_URL=postgres://postgres:verify@127.0.0.1:55432/postgres node docs/architecture/engine-01-database-verification/verify.mjs
docker stop qe-dbverify
```

The script refuses any host other than `127.0.0.1` or `localhost`. It exits 1 if any check fails.

Why not Vitest or Playwright: Playwright has no role here (no UI or HTTP API), and the schema is a design proposal, not code under the project's Vitest projects. The 1.8 implementation turns these checks into the Testcontainers suites listed in LLD §8.

## How races are forced

Each race uses two separate `pg` clients. Transaction A does its write and stops before `COMMIT`. Transaction B issues its write. The script then polls `pg_stat_activity` until B's backend shows `wait_event_type = 'Lock'`, and only then commits or rolls back A. A check passes only if the wait was observed, so a race that did not happen cannot pass.

## Last run

PostgreSQL 18.7 (Debian 18.7-1.pgdg12+5, the digest pinned in `docker-compose.yml`), Node 24.22.2, 2026-12-19: **61 PASS, 0 FAIL** (the original 44, reproduced unchanged first, plus 17 from the final review).

X07 is a forced race on a microsecond window: both editors are released together, and the loop repeats (at most 300 times) until PostgreSQL reports a deadlock. The check proves the deadlock can happen; it does not measure how often.

| Group | Checks | What they show |
| --- | --- | --- |
| D | D01 | `schema.sql` matches LLD §2 and §4 line for line, ignoring comments, so the harness tests what the LLD specifies |
| S | S01–S17 | Every named constraint fires with the stated SQLSTATE and constraint name. Privileges block `UPDATE`/`DELETE` of history and moving an entry between banks. `bank_key` is unique per owner |
| G | G01–G04 | Column-level `UPDATE` is enough for `FOR UPDATE` on `question_entry`. `FOR SHARE` on `identity_policy` is denied (42501), which is why the policy gate is an advisory lock. `ON CONFLICT … DO NOTHING RETURNING` needs only `INSERT` and `SELECT`. The exclusive gate waits for a shared holder |
| A | A01–A03 | A losing `ON CONFLICT DO NOTHING` leaves the transaction usable, so the create-path savepoint is redundant. An explicit target still raises other unique violations; a target-less one swallows them |
| C | C01–C08 | Equal admissions, rollback of the winner, edit-versus-admission in both orders, releasing a fingerprint, stale edits, `statement_timeout` during a lock wait, and the `FOR UPDATE OF` join pitfall |
| L | L01–L02 | An archived entry keeps its key. The schema does not stop edits of archived entries |
| R | R01–R04 | Review findings F-01 and F-02, and the cut-over claim in LLD §5.8 |
| T | T01–T03 | TypeORM 1.1.4 nested transactions emit savepoints; `QueryFailedError.driverError` carries `code` and `constraint`; `orIgnore()` emits a target-less `ON CONFLICT DO NOTHING` |
| K | K01 | The registry primary key is D08's `(bank_id, representation_version, prompt_fingerprint)`, in that order; no `policy_version` column; no unique index on content, solution or probe hashes |
| X | X01–X16 | Final review: F-10 moving winner and retry; archive, restore and edit races; answer correction racing a duplicate; swap-edit deadlock (40P01); concurrent row-4 permutations; forked and backward revision chains; REPEATABLE READ breaking the arbiter (40001); bank isolation of reads and the probe; future FKs to the entry waiting on edits; a 20-way admission burst; entry-lock timeout |
