// Disposable-database verification of the Engine 01 identity schema (independent review).
// Usage: ADMIN_URL=postgres://postgres:<pw>@127.0.0.1:<port>/postgres node verify.mjs
// Creates throwaway roles and a fresh database on that server, applies schema.sql, runs every
// check and writes results.json. Never point ADMIN_URL at staging or any shared database.
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const here = dirname(fileURLToPath(import.meta.url));
const ADMIN_URL = process.env.ADMIN_URL;
if (!ADMIN_URL) throw new Error('ADMIN_URL is required');
const admin = new URL(ADMIN_URL);
if (!['127.0.0.1', 'localhost'].includes(admin.hostname))
  throw new Error('refusing a non-local server');

const DB = `qe_verify_${Date.now()}`;
const PW = 'verify';
const GATE = 4201;
const results = [];

const fp = (s) => createHash('sha256').update(s, 'utf8').digest();
const urlFor = (user, db = DB) => {
  const u = new URL(ADMIN_URL);
  u.username = user;
  u.password = user === admin.username ? admin.password : PW;
  u.pathname = `/${db}`;
  return u.toString();
};
async function connect(user) {
  const c = new pg.Client({ connectionString: urlFor(user), statement_timeout: 2000 });
  await c.connect();
  c.pid = (await c.query('SELECT pg_backend_pid() AS p')).rows[0].p;
  return c;
}
function record(id, claim, ok, observed) {
  results.push({ id, claim, result: ok ? 'PASS' : 'FAIL', observed });
  console.log(`${ok ? 'PASS' : 'FAIL'} ${id} ${claim} :: ${JSON.stringify(observed)}`);
}
async function sqlstate(fn) {
  try {
    await fn();
    return { code: 'OK' };
  } catch (e) {
    return { code: e.code, constraint: e.constraint ?? null };
  }
}
async function expectErr(id, claim, code, constraint, fn) {
  const o = await sqlstate(fn);
  record(
    id,
    claim,
    o.code === code && (constraint === undefined || o.constraint === constraint),
    o,
  );
}
async function blocked(adminClient, pid) {
  for (let i = 0; i < 100; i++) {
    const r = await adminClient.query(
      'SELECT wait_event_type FROM pg_stat_activity WHERE pid = $1',
      [pid],
    );
    if (r.rows[0]?.wait_event_type === 'Lock') return true;
    await new Promise((res) => setTimeout(res, 20));
  }
  return false;
}
async function tx(c, fn) {
  await c.query('BEGIN');
  try {
    const out = await fn();
    await c.query('COMMIT');
    return out;
  } catch (e) {
    await c.query('ROLLBACK').catch(() => {});
    throw e;
  }
}

// --- service-shaped helpers (what the 1.8 adapter would do) --------------------------------
function candidate(promptText, solutionText, orderProbeText = null, policy = 1) {
  const sol =
    solutionText === null ? null : { canonical: solutionText, fp: fp(`s:${solutionText}`) };
  return {
    policy,
    promptCanonical: promptText,
    promptFp: fp(`p${policy}:${promptText}`),
    orderProbe: orderProbeText === null ? null : fp(`o${policy}:${orderProbeText}`),
    sol,
    contentFp: sol ? fp(`c:${promptText}|${solutionText}`) : null,
  };
}
async function insertIdentity(c, revId, cand) {
  await c.query(
    `INSERT INTO revision_identity (revision_id, representation_version, prompt_canonical, prompt_fingerprint, order_probe,
       solution_canonical, solution_fingerprint, content_fingerprint) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [
      revId,
      cand.policy,
      cand.promptCanonical,
      cand.promptFp,
      cand.orderProbe,
      cand.sol?.canonical ?? null,
      cand.sol?.fp ?? null,
      cand.contentFp,
    ],
  );
}
// Steps of admission up to (not including) COMMIT. Returns the registry insert result.
async function admitSteps(c, bankId, cands, { registry = true, gate = true } = {}) {
  const entryId = randomUUID();
  const revId = randomUUID();
  if (gate) await c.query('SELECT pg_advisory_xact_lock_shared($1)', [GATE]);
  await c.query(
    `INSERT INTO question_entry (id, bank_id, status, current_revision_id) VALUES ($1,$2,'ACTIVE',$3)`,
    [entryId, bankId, revId],
  );
  await c.query(
    `INSERT INTO question_revision (id, entry_id, revision_no, change_kind, question_type, content_schema_version, prompt, solution, source_kind, created_by)
     VALUES ($1,$2,1,'CREATED','MCQ',1,'{"stem":"x"}',$3,'AUTHORED','verify')`,
    [revId, entryId, cands[0].sol ? '{"key":["a"]}' : null],
  );
  for (const cand of cands) await insertIdentity(c, revId, cand);
  let won = true;
  if (registry) {
    for (const cand of cands) {
      const r = await c.query(
        `INSERT INTO question_identity_registry (bank_id, representation_version, prompt_fingerprint, entry_id, revision_id)
         VALUES ($1,$2,$3,$4,$5) ON CONFLICT (bank_id, representation_version, prompt_fingerprint) DO NOTHING RETURNING entry_id`,
        [bankId, cand.policy, cand.promptFp, entryId, revId],
      );
      if (r.rowCount === 0) won = false;
    }
  }
  return { entryId, revId, won };
}
async function admit(c, bankId, cand) {
  await c.query('BEGIN');
  const r = await admitSteps(c, bankId, [cand]);
  await c.query(r.won ? 'COMMIT' : 'ROLLBACK');
  return r;
}
async function reviseSteps(c, entryId, expectedNo, cands, kind = 'CONTENT_CHANGED') {
  await c.query('SELECT pg_advisory_xact_lock_shared($1)', [GATE]);
  await c.query('SELECT id FROM question_entry WHERE id = $1 FOR UPDATE', [entryId]);
  const cur = await c.query(
    `SELECT e.current_revision_id, r.revision_no FROM question_entry e JOIN question_revision r ON r.id = e.current_revision_id WHERE e.id = $1`,
    [entryId],
  );
  if (cur.rows[0].revision_no !== expectedNo)
    return { kind: 'STALE_REVISION', current: cur.rows[0].revision_no };
  const revId = randomUUID();
  await c.query(
    `INSERT INTO question_revision (id, entry_id, revision_no, parent_revision_id, change_kind, question_type, content_schema_version, prompt, solution, source_kind, created_by, change_reason)
     VALUES ($1,$2,$3,$4,$5,'MCQ',1,'{"stem":"y"}','{"key":["a"]}','AUTHORED','verify','edit')`,
    [revId, entryId, expectedNo + 1, cur.rows[0].current_revision_id, kind],
  );
  for (const cand of cands) await insertIdentity(c, revId, cand);
  await c.query(
    'UPDATE question_entry SET current_revision_id = $1, updated_at = now() WHERE id = $2',
    [revId, entryId],
  );
  await c.query('SAVEPOINT move');
  try {
    for (const cand of cands) {
      await c.query(
        `UPDATE question_identity_registry SET prompt_fingerprint = $1, revision_id = $2, updated_at = now()
         WHERE entry_id = $3 AND representation_version = $4`,
        [cand.promptFp, revId, entryId, cand.policy],
      );
    }
  } catch (e) {
    await c.query('ROLLBACK TO SAVEPOINT move');
    return { kind: 'MATCHED', code: e.code, constraint: e.constraint };
  }
  return { kind: 'REVISED', revId };
}
async function revise(c, entryId, expectedNo, cands, kind) {
  await c.query('BEGIN');
  const r = await reviseSteps(c, entryId, expectedNo, cands, kind);
  if (r.kind === 'REVISED') {
    try {
      await c.query('COMMIT');
    } catch (e) {
      return { kind: 'COMMIT_FAILED', code: e.code, constraint: e.constraint };
    }
  } else await c.query('ROLLBACK');
  return r;
}
// Order-insensitive review probe (E1-DB-015): current entries only, every step an index lookup.
const PROBE = `SELECT g.entry_id FROM revision_identity ri
  JOIN question_revision r ON r.id = ri.revision_id
  JOIN question_identity_registry g ON g.entry_id = r.entry_id AND g.representation_version = ri.representation_version AND g.revision_id = ri.revision_id
 WHERE ri.representation_version = 1 AND ri.order_probe = $1 AND g.bank_id = $2`;
const count = async (c, sql, p = []) => Number((await c.query(sql, p)).rows[0].n);

// --- D: the LLD and this harness test the same SQL --------------------------------------------
{
  const strip = (t) =>
    t
      .split('\n')
      .map((l) => l.replace(/--.*$/, '').trimEnd())
      .filter((l) => l.trim() !== '');
  const lld = readFileSync(join(here, '..', 'engine-01-database-lld.md'), 'utf8');
  const lldSql = strip(
    lld
      .slice(lld.indexOf('```sql'), lld.indexOf('```', lld.indexOf('```sql') + 6))
      .replace('```sql', ''),
  );
  const lldPriv = lld.slice(lld.indexOf('```sql', lld.indexOf('## 4. Privileges')));
  const lldGrants = strip(lldPriv.slice(6, lldPriv.indexOf('```', 6)));
  const schema = strip(readFileSync(join(here, 'schema.sql'), 'utf8'));
  const tables = schema.slice(
    0,
    schema.findIndex((l) => l.startsWith('REVOKE')),
  );
  const grants = schema.slice(
    schema.findIndex((l) => l.startsWith('REVOKE')),
    schema.findIndex((l) => l.startsWith('INSERT INTO identity_policy')),
  );
  const same = (a, b) => a.length === b.length && a.every((l, i) => l === b[i]);
  record(
    'D01',
    'schema.sql tables and privileges are identical (ignoring comments) to LLD §2 and §4',
    same(tables, lldSql) && same(grants, lldGrants),
    {
      tables: same(tables, lldSql),
      privileges: same(grants, lldGrants),
    },
  );
}

// --- setup ---------------------------------------------------------------------------------
const root = new pg.Client({ connectionString: ADMIN_URL });
await root.connect();
for (const role of ['qe_owner', 'qe_app']) {
  await root.query(`DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${role}') THEN
    CREATE ROLE ${role} LOGIN PASSWORD '${PW}' NOSUPERUSER NOCREATEDB NOCREATEROLE; END IF; END $$`);
}
await root.query(`CREATE DATABASE ${DB} OWNER qe_owner`);
const server = (await root.query('SHOW server_version')).rows[0].server_version;
await root.end();

const su = new pg.Client({ connectionString: urlFor(admin.username) });
await su.connect();
await su.query('ALTER SCHEMA public OWNER TO qe_owner');
await su.query('GRANT USAGE ON SCHEMA public TO qe_app');
await su.query(
  `ALTER DEFAULT PRIVILEGES FOR ROLE qe_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO qe_app`,
);
await su.query(
  `ALTER DEFAULT PRIVILEGES FOR ROLE qe_owner IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO qe_app`,
);

const owner = await connect('qe_owner');
await owner.query(readFileSync(join(here, 'schema.sql'), 'utf8'));
const app = await connect('qe_app');
const app2 = await connect('qe_app');
const watcher = su;

const bank = async (key, ownerRef = 'org-1') =>
  (
    await app.query(
      `INSERT INTO question_bank (owner_ref, bank_key, title) VALUES ($1,$2,$2) RETURNING id`,
      [ownerRef, key],
    )
  ).rows[0].id;
const B1 = await bank('bank-1');
const B2 = await bank('bank-2');

// --- S: schema and constraints -------------------------------------------------------------
{
  const a = await admit(app, B1, candidate('P-S02', 'k1'));
  record(
    'S01',
    'admission inserts entry, revision 1, identity, registry row (deferred cycle FK accepts the insert order)',
    a.won,
    a,
  );
  await expectErr(
    'S02',
    'second registry row for the same (bank, policy, fp) on another entry -> 23505 registry_pk',
    '23505',
    'question_identity_registry_pk',
    () =>
      tx(app, async () => {
        const r = await admitSteps(app, B1, [candidate('P-S02-other', 'k1')], { registry: false });
        await app.query(
          `INSERT INTO question_identity_registry (bank_id, representation_version, prompt_fingerprint, entry_id, revision_id)
         SELECT $1, 1, $2, $3, $4`,
          [B1, candidate('P-S02', 'k1').promptFp, r.entryId, r.revId],
        );
      }),
  );
  const b = await admit(app, B2, candidate('P-S02', 'k1'));
  record(
    'S03',
    'same fingerprint in another bank is admitted (SEPARATE_BANK -> CREATED)',
    b.won,
    b,
  );

  await expectErr(
    'S05',
    'registry naming a non-current revision fails at COMMIT -> 23503 current_fk',
    '23503',
    'question_identity_registry_current_fk',
    () =>
      tx(app, async () => {
        const r = await admitSteps(app, B1, [candidate('P-S05', 'k')], { registry: false });
        const other = randomUUID();
        await app.query(
          `INSERT INTO question_revision (id, entry_id, revision_no, parent_revision_id, change_kind, question_type, content_schema_version, prompt, source_kind, created_by, change_reason)
         VALUES ($1,$2,2,$3,'CONTENT_CHANGED','MCQ',1,'{}','AUTHORED','v','r')`,
          [other, r.entryId, r.revId],
        );
        await insertIdentity(app, other, candidate('P-S05b', 'k'));
        await app.query(
          `INSERT INTO question_identity_registry (bank_id, representation_version, prompt_fingerprint, entry_id, revision_id) VALUES ($1,1,$2,$3,$4)`,
          [B1, candidate('P-S05b', 'k').promptFp, r.entryId, other],
        );
      }),
  );
  await expectErr(
    'S06',
    'registry fingerprint differing from the computed one -> 23503 identity_fk',
    '23503',
    'question_identity_registry_identity_fk',
    () =>
      tx(app, async () => {
        const r = await admitSteps(app, B1, [candidate('P-S06', 'k')], { registry: false });
        await app.query(
          `INSERT INTO question_identity_registry (bank_id, representation_version, prompt_fingerprint, entry_id, revision_id) VALUES ($1,1,$2,$3,$4)`,
          [B1, fp('forged'), r.entryId, r.revId],
        );
      }),
  );
  await expectErr(
    'S07',
    'registry bank differing from the entry bank -> 23503 bank_fk',
    '23503',
    'question_identity_registry_bank_fk',
    () =>
      tx(app, async () => {
        const r = await admitSteps(app, B1, [candidate('P-S07', 'k')], { registry: false });
        await app.query(
          `INSERT INTO question_identity_registry (bank_id, representation_version, prompt_fingerprint, entry_id, revision_id) VALUES ($1,1,$2,$3,$4)`,
          [B2, candidate('P-S07', 'k').promptFp, r.entryId, r.revId],
        );
      }),
  );
  await expectErr(
    'S08',
    'entry whose current revision belongs to another entry fails at COMMIT -> 23503 entry_current_fk',
    '23503',
    'question_entry_current_fk',
    () =>
      tx(app, async () => {
        await app.query(
          `INSERT INTO question_entry (id, bank_id, status, current_revision_id) VALUES ($1,$2,'ACTIVE',$3)`,
          [randomUUID(), B1, a.revId],
        );
      }),
  );
  await expectErr(
    'S09a',
    'duplicate revision_no -> 23505 revision_no_uq',
    '23505',
    'question_revision_no_uq',
    () =>
      app.query(
        `INSERT INTO question_revision (entry_id, revision_no, parent_revision_id, change_kind, question_type, content_schema_version, prompt, source_kind, created_by, change_reason)
       VALUES ($1,1,NULL,'CREATED','MCQ',1,'{}','AUTHORED','v',NULL)`,
        [a.entryId],
      ),
  );
  await expectErr(
    'S09b',
    'revision 2 without parent -> 23514 root_ck',
    '23514',
    'question_revision_root_ck',
    () =>
      app.query(
        `INSERT INTO question_revision (entry_id, revision_no, change_kind, question_type, content_schema_version, prompt, source_kind, created_by, change_reason)
       VALUES ($1,2,'CONTENT_CHANGED','MCQ',1,'{}','AUTHORED','v','r')`,
        [a.entryId],
      ),
  );
  await expectErr(
    'S10',
    'solution fingerprint without content fingerprint -> 23514 solution_ck',
    '23514',
    'revision_identity_solution_ck',
    () =>
      app.query(
        `INSERT INTO revision_identity (revision_id, representation_version, prompt_canonical, prompt_fingerprint, solution_canonical, solution_fingerprint) VALUES ($1,1,'x',$2,'k',$3)`,
        [a.revId, fp('x'), fp('k')],
      ),
  );
  await expectErr('S11', '31-byte fingerprint -> 23514', '23514', undefined, () =>
    app.query(
      `INSERT INTO revision_identity (revision_id, representation_version, prompt_canonical, prompt_fingerprint) VALUES ($1,1,'x',$2)`,
      [a.revId, fp('x').subarray(0, 31)],
    ),
  );
  await expectErr(
    'S12',
    'second ADMITTING policy -> 23505 single_admitting_uq',
    '23505',
    'identity_policy_single_admitting_uq',
    () =>
      owner.query(
        `INSERT INTO identity_policy VALUES (2, 'qe-canonical-json-2', 'sha256', 'ADMITTING', 'x')`,
      ),
  );
  await expectErr(
    'S13',
    'ARCHIVED without archived_at -> 23514 archived_ck',
    '23514',
    'question_entry_archived_ck',
    () => app.query(`UPDATE question_entry SET status = 'ARCHIVED' WHERE id = $1`, [a.entryId]),
  );
  await expectErr('S14a', 'qe_app UPDATE on question_revision -> 42501', '42501', undefined, () =>
    app.query(`UPDATE question_revision SET created_by = 'x' WHERE id = $1`, [a.revId]),
  );
  await expectErr('S14b', 'qe_app DELETE on revision_identity -> 42501', '42501', undefined, () =>
    app.query(`DELETE FROM revision_identity WHERE revision_id = $1`, [a.revId]),
  );
  await expectErr('S14c', 'qe_app UPDATE question_entry.bank_id -> 42501', '42501', undefined, () =>
    app.query(`UPDATE question_entry SET bank_id = $1 WHERE id = $2`, [B2, a.entryId]),
  );
  await expectErr('S15', 'qe_app DELETE on registry -> 42501', '42501', undefined, () =>
    app.query(`DELETE FROM question_identity_registry WHERE entry_id = $1`, [a.entryId]),
  );
  await expectErr(
    'S16',
    'bank_key is unique per owner, not globally (same key, same owner) -> 23505',
    '23505',
    'question_bank_key_uq',
    () => bank('bank-1'),
  );
  const other = await sqlstate(() => bank('bank-1', 'org-2'));
  record('S17', 'same bank_key under another owner is accepted', other.code === 'OK', other);
}

// --- G: privileges the transaction design relies on ----------------------------------------
{
  const a = await admit(app, B1, candidate('P-G', 'k'));
  const g1 = await sqlstate(() =>
    tx(app, () => app.query('SELECT id FROM question_entry WHERE id = $1 FOR UPDATE', [a.entryId])),
  );
  record(
    'G01',
    'qe_app may SELECT ... FOR UPDATE on question_entry with column-level UPDATE only',
    g1.code === 'OK',
    g1,
  );
  await expectErr(
    'G02',
    'qe_app SELECT ... FOR SHARE on identity_policy -> 42501 (justifies the advisory gate)',
    '42501',
    undefined,
    () => tx(app, () => app.query('SELECT 1 FROM identity_policy FOR SHARE')),
  );
  record(
    'G03',
    'qe_app runs INSERT ... ON CONFLICT (pk) DO NOTHING RETURNING with INSERT+SELECT only',
    a.won,
    a,
  );
}

{
  // G04: cut-over's exclusive gate waits for an in-flight writer holding the shared gate.
  await app.query('BEGIN');
  await app.query('SELECT pg_advisory_xact_lock_shared($1)', [GATE]);
  await owner.query('BEGIN');
  const pc = owner.query('SELECT pg_advisory_xact_lock($1)', [GATE]);
  const waited = await blocked(watcher, owner.pid);
  await app.query('COMMIT');
  await pc;
  await owner.query('ROLLBACK');
  record(
    'G04',
    'cut-over exclusive advisory gate waits for a writer holding the shared gate',
    waited,
    { waited },
  );
}

// --- A: arbiter behaviour --------------------------------------------------------------------
{
  const a = await admit(app, B1, candidate('P-A', 'k'));
  // A01: ON CONFLICT DO NOTHING that finds a conflict does not abort the transaction.
  await app.query('BEGIN');
  const r = await admitSteps(app, B1, [candidate('P-A', 'k')]);
  const usable = await sqlstate(() => app.query('SELECT 1'));
  await app.query('ROLLBACK');
  record(
    'A01',
    'losing ON CONFLICT DO NOTHING returns 0 rows and leaves the transaction usable (create-path SAVEPOINT is redundant)',
    !r.won && usable.code === 'OK',
    { won: r.won, after: usable },
  );
  // A02: explicit target does not swallow entry_uq; target-less does.
  const explicitRes = await sqlstate(() =>
    app.query(
      `INSERT INTO question_identity_registry (bank_id, representation_version, prompt_fingerprint, entry_id, revision_id)
       VALUES ($1,1,$2,$3,$4) ON CONFLICT (bank_id, representation_version, prompt_fingerprint) DO NOTHING`,
      [B1, fp('fresh-A02'), a.entryId, a.revId],
    ),
  );
  record(
    'A02',
    'explicit conflict target still raises 23505 on registry_entry_uq',
    explicitRes.code === '23505' &&
      explicitRes.constraint === 'question_identity_registry_entry_uq',
    explicitRes,
  );
  const bare = await app.query(
    `INSERT INTO question_identity_registry (bank_id, representation_version, prompt_fingerprint, entry_id, revision_id)
     VALUES ($1,1,$2,$3,$4) ON CONFLICT DO NOTHING`,
    [B1, fp('fresh-A02'), a.entryId, a.revId],
  );
  record(
    'A03',
    'target-less ON CONFLICT DO NOTHING silently swallows the entry_uq violation (why orIgnore() is banned)',
    bare.rowCount === 0,
    { rowCount: bare.rowCount },
  );
}

// --- C: concurrency (two connections, lock wait proven through pg_stat_activity) -------------
{
  // C01: same prompt, A commits.
  await app.query('BEGIN');
  const ra = await admitSteps(app, B1, [candidate('P-C01', 'k')]);
  await app2.query('BEGIN');
  const pb = admitSteps(app2, B1, [candidate('P-C01', 'k')]);
  const waited = await blocked(watcher, app2.pid);
  await app.query('COMMIT');
  const rb = await pb;
  const winner = await app2.query(
    `SELECT entry_id FROM question_identity_registry WHERE bank_id = $1 AND prompt_fingerprint = $2`,
    [B1, candidate('P-C01', 'k').promptFp],
  );
  await app2.query('ROLLBACK');
  const n = await count(
    app,
    `SELECT count(*) n FROM question_identity_registry WHERE prompt_fingerprint = $1`,
    [candidate('P-C01', 'k').promptFp],
  );
  record(
    'C01',
    'concurrent equal admissions: B waits on A, then gets 0 rows and reads A as winner in the same transaction',
    waited && ra.won && !rb.won && winner.rows[0]?.entry_id === ra.entryId && n === 1,
    {
      waited,
      aWon: ra.won,
      bWon: rb.won,
      bSeesWinner: winner.rows[0]?.entry_id === ra.entryId,
      registryRows: n,
    },
  );

  // C02: A rolls back.
  await app.query('BEGIN');
  await admitSteps(app, B1, [candidate('P-C02', 'k')]);
  await app2.query('BEGIN');
  const pb2 = admitSteps(app2, B1, [candidate('P-C02', 'k')]);
  const waited2 = await blocked(watcher, app2.pid);
  await app.query('ROLLBACK');
  const rb2 = await pb2;
  await app2.query(rb2.won ? 'COMMIT' : 'ROLLBACK');
  record('C02', 'A rolls back: B inserts and commits', waited2 && rb2.won, {
    waited: waited2,
    bWon: rb2.won,
  });

  // C03: content change of entry E into X racing a new admission of X (edit first).
  const e = await admit(app, B1, candidate('P-C03-old', 'k'));
  await app.query('BEGIN');
  const re = await reviseSteps(app, e.entryId, 1, [candidate('P-C03-X', 'k')]);
  await app2.query('BEGIN');
  const pn = admitSteps(app2, B1, [candidate('P-C03-X', 'k')]);
  const waited3 = await blocked(watcher, app2.pid);
  await app.query('COMMIT');
  const rn = await pn;
  await app2.query(rn.won ? 'COMMIT' : 'ROLLBACK');
  record(
    'C03',
    'edit into X then admission of X: admission waits and loses; one owner of X',
    re.kind === 'REVISED' && waited3 && !rn.won,
    { edit: re.kind, waited: waited3, admissionWon: rn.won },
  );

  // C04: admission of Y first, then an edit into Y.
  const e4 = await admit(app, B1, candidate('P-C04-old', 'k'));
  await app.query('BEGIN');
  await admitSteps(app, B1, [candidate('P-C04-Y', 'k')]);
  await app2.query('BEGIN');
  const pe = reviseSteps(app2, e4.entryId, 1, [candidate('P-C04-Y', 'k')]);
  const waited4 = await blocked(watcher, app2.pid);
  await app.query('COMMIT');
  const re4 = await pe;
  await app2.query('ROLLBACK');
  record(
    'C04',
    'admission of Y then edit into Y: edit waits, gets 23505 registry_pk inside the savepoint -> MATCHED',
    waited4 && re4.kind === 'MATCHED' && re4.constraint === 'question_identity_registry_pk',
    { waited: waited4, ...re4 },
  );

  // C05: the old fingerprint is released by an edit and can be re-admitted while the edit is in flight.
  const e5 = await admit(app, B1, candidate('P-C05-old', 'k'));
  await app.query('BEGIN');
  await reviseSteps(app, e5.entryId, 1, [candidate('P-C05-new', 'k')]);
  await app2.query('BEGIN');
  const p5 = admitSteps(app2, B1, [candidate('P-C05-old', 'k')]);
  const waited5 = await blocked(watcher, app2.pid);
  await app.query('COMMIT');
  const r5 = await p5;
  await app2.query(r5.won ? 'COMMIT' : 'ROLLBACK');
  record(
    'C05',
    'admission of the old prompt waits for the in-flight edit that frees it, then succeeds',
    waited5 && r5.won,
    { waited: waited5, admissionWon: r5.won },
  );

  // C06: two edits with the same expected revision_no.
  const e6 = await admit(app, B1, candidate('P-C06', 'k'));
  await app.query('BEGIN');
  await reviseSteps(app, e6.entryId, 1, [candidate('P-C06', 'k2')], 'ANSWER_CORRECTED');
  await app2.query('BEGIN');
  const p6 = reviseSteps(app2, e6.entryId, 1, [candidate('P-C06', 'k3')], 'ANSWER_CORRECTED');
  const waited6 = await blocked(watcher, app2.pid);
  await app.query('COMMIT');
  const r6 = await p6;
  await app2.query('ROLLBACK');
  const revs = (
    await app.query(
      `SELECT array_agg(revision_no ORDER BY revision_no) a FROM question_revision WHERE entry_id = $1`,
      [e6.entryId],
    )
  ).rows[0].a;
  record(
    'C06',
    'two edits at the same expected revision: second waits on FOR UPDATE, then STALE_REVISION; history dense',
    waited6 && r6.kind === 'STALE_REVISION' && revs.join() === '1,2',
    {
      waited: waited6,
      second: r6.kind,
      revisions: revs,
    },
  );

  // C08: locking the entry in a JOIN with its current revision returns no row after a concurrent edit.
  const e8 = await admit(app, B1, candidate('P-C08', 'k'));
  await app.query('BEGIN');
  await reviseSteps(app, e8.entryId, 1, [candidate('P-C08', 'k2')], 'ANSWER_CORRECTED');
  await app2.query('BEGIN');
  const p8 = app2.query(
    `SELECT e.id, r.revision_no FROM question_entry e JOIN question_revision r ON r.id = e.current_revision_id WHERE e.id = $1 FOR UPDATE OF e`,
    [e8.entryId],
  );
  const waited8 = await blocked(watcher, app2.pid);
  await app.query('COMMIT');
  const r8 = await p8;
  await app2.query('ROLLBACK');
  record(
    'C08',
    'pitfall: FOR UPDATE OF e joined to the current revision returns 0 rows after a concurrent edit (lock the entry alone, then read)',
    waited8 && r8.rowCount === 0,
    {
      waited: waited8,
      rows: r8.rowCount,
    },
  );

  // C07: lock wait longer than statement_timeout -> 57014, connection reusable after ROLLBACK.
  await app.query('BEGIN');
  await admitSteps(app, B1, [candidate('P-C07', 'k')]);
  await app2.query('BEGIN');
  await app2.query(`SET LOCAL statement_timeout = 300`);
  const t = await sqlstate(() => admitSteps(app2, B1, [candidate('P-C07', 'k')]));
  await app2.query('ROLLBACK');
  await app.query('ROLLBACK');
  const reuse = await sqlstate(() => app2.query('SELECT 1'));
  record(
    'C07',
    'lock wait beyond statement_timeout -> 57014; connection reusable after ROLLBACK',
    t.code === '57014' && reuse.code === 'OK',
    { timeout: t, reuse },
  );
}

// --- L: lifecycle ----------------------------------------------------------------------------
{
  const a = await admit(app, B1, candidate('P-L', 'k'));
  await tx(app, () =>
    app.query(
      `UPDATE question_entry SET status = 'ARCHIVED', archived_at = now() WHERE id = $1 AND status = 'ACTIVE'`,
      [a.entryId],
    ),
  );
  const again = await admit(app, B1, candidate('P-L', 'k'));
  record(
    'L01',
    'archived entry keeps its registry row: equal prompt is MATCHED (OFFER_RESTORE), no second row',
    !again.won,
    { won: again.won },
  );
  const ed = await revise(app, a.entryId, 1, [candidate('P-L-edit', 'k')]);
  record(
    'L02',
    'the schema does NOT stop edits of an ARCHIVED entry (service rule needed, finding F-06)',
    ed.kind === 'REVISED',
    ed,
  );
}

// --- R: review findings that the schema alone cannot settle -------------------------------------
{
  // R01: policy §6 row 4. Same options, UNSPECIFIED order, permuted: prompt canonical forms differ.
  const left = candidate('mcq|UNSPECIFIED|A,B,C', 'k', 'mcq|A,B,C');
  const right = candidate('mcq|UNSPECIFIED|B,A,C', 'k', 'mcq|A,B,C');
  const l = await admit(app, B1, left);
  const exactProbe = await app.query(
    `SELECT entry_id FROM question_identity_registry WHERE bank_id = $1 AND representation_version = 1 AND prompt_fingerprint = $2`,
    [B1, right.promptFp],
  );
  const r = await admit(app, B1, right);
  record(
    'R01',
    'QE-055 gap: exact-key lookup misses an UNSPECIFIED-order permutation, so it is CREATED instead of REVIEW',
    l.won && exactProbe.rowCount === 0 && r.won,
    {
      exactLookupHits: exactProbe.rowCount,
      secondCreated: r.won,
    },
  );
  const probe = await app.query(`${PROBE} AND g.prompt_fingerprint <> $3`, [
    right.orderProbe,
    B1,
    right.promptFp,
  ]);
  await app.query('BEGIN');
  await app.query('SET LOCAL enable_seqscan = off');
  const plan = (await app.query(`EXPLAIN (COSTS OFF) ${PROBE}`, [right.orderProbe, B1])).rows
    .map((x) => x['QUERY PLAN'].trim())
    .join(' / ');
  await app.query('ROLLBACK');
  record(
    'R02',
    'proposed order_probe lookup finds the current permuted entry (and only current ones) in the bank',
    probe.rowCount === 1 && probe.rows[0].entry_id === l.entryId,
    {
      matches: probe.rowCount,
      plan,
    },
  );

  // R03: archive does not resolve a policy-upgrade collision.
  const p1 = candidate('U-1', 'k');
  const p2 = candidate('U-2', 'k');
  const e1 = await admit(app, B1, p1);
  const e2 = await admit(app, B1, p2);
  await owner.query(
    `INSERT INTO identity_policy VALUES (2, 'qe-canonical-json-2', 'sha256', 'BACKFILLING', 'v2')`,
  );
  const v2 = candidate('U-merged', 'k', null, 2); // both prompts canonicalize equal under v2
  const backfill = async (entry, revId) => {
    await owner.query('BEGIN');
    await owner.query('SELECT id FROM question_entry WHERE id = $1 FOR UPDATE', [entry]);
    await owner.query(
      `INSERT INTO revision_identity (revision_id, representation_version, prompt_canonical, prompt_fingerprint) VALUES ($1,2,$2,$3) ON CONFLICT (revision_id, representation_version) DO NOTHING`,
      [revId, v2.promptCanonical, v2.promptFp],
    );
    const r = await owner.query(
      `INSERT INTO question_identity_registry (bank_id, representation_version, prompt_fingerprint, entry_id, revision_id) VALUES ($1,2,$2,$3,$4)
       ON CONFLICT (bank_id, representation_version, prompt_fingerprint) DO NOTHING RETURNING entry_id`,
      [B1, v2.promptFp, entry, revId],
    );
    await owner.query('COMMIT');
    return r.rowCount === 1;
  };
  const b1 = await backfill(e1.entryId, e1.revId);
  const b2 = await backfill(e2.entryId, e2.revId);
  await tx(app, () =>
    app.query(`UPDATE question_entry SET status = 'ARCHIVED', archived_at = now() WHERE id = $1`, [
      e1.entryId,
    ]),
  );
  const b2again = await backfill(e2.entryId, e2.revId);
  record(
    'R03',
    'archiving one side of a v2 collision does not free the v2 key (LLD §5.8 "archive one" cannot resolve it)',
    b1 && !b2 && !b2again,
    {
      firstBackfilled: b1,
      secondBackfilled: b2,
      afterArchiveBackfilled: b2again,
    },
  );

  // R04: cut-over that keeps v1 registry rows blocks the next edit at COMMIT.
  await owner.query(`DELETE FROM question_identity_registry WHERE representation_version = 2`);
  await owner.query(`UPDATE identity_policy SET state = 'RETIRED' WHERE representation_version = 2`);
  const e3 = await admit(app, B1, candidate('R04', 'k'));
  await owner.query(
    `INSERT INTO identity_policy VALUES (3, 'qe-canonical-json-3', 'sha256', 'BACKFILLING', 'v3')`,
  );
  const v3 = candidate('R04', 'k', null, 3);
  await owner.query('BEGIN');
  await insertIdentity(owner, e3.revId, v3);
  await owner.query(
    `INSERT INTO question_identity_registry (bank_id, representation_version, prompt_fingerprint, entry_id, revision_id) VALUES ($1,3,$2,$3,$4)`,
    [B1, v3.promptFp, e3.entryId, e3.revId],
  );
  await owner.query('COMMIT');
  await owner.query(`UPDATE identity_policy SET state = 'RETIRED' WHERE representation_version = 1`);
  await owner.query(`UPDATE identity_policy SET state = 'ADMITTING' WHERE representation_version = 3`);
  const edit = await revise(app, e3.entryId, 1, [candidate('R04-edit', 'k', null, 3)]);
  record(
    'R04',
    'retired-policy registry rows left in place make the next edit fail at COMMIT (23503 current_fk), as LLD §5.8 claims',
    edit.kind === 'COMMIT_FAILED' && edit.constraint === 'question_identity_registry_current_fk',
    edit,
  );
  await owner.query(`UPDATE identity_policy SET state = 'RETIRED' WHERE representation_version = 3`);
  await owner.query(`UPDATE identity_policy SET state = 'ADMITTING' WHERE representation_version = 1`);
}

// --- T: TypeORM 1.1.4 behaviour the LLD relies on ----------------------------------------------
{
  const { DataSource, QueryFailedError } = await import('typeorm');
  const ds = new DataSource({ type: 'postgres', url: urlFor('qe_app'), synchronize: false });
  const seen = [];
  await ds.initialize();
  const qr = ds.createQueryRunner();
  const origQuery = qr.query.bind(qr);
  qr.query = (sql, params, ...rest) => {
    seen.push(sql);
    return origQuery(sql, params, ...rest);
  };
  await qr.startTransaction();
  await qr.startTransaction();
  await qr.rollbackTransaction();
  await qr.rollbackTransaction();
  record(
    'T01',
    'TypeORM nested transaction emits SAVEPOINT / ROLLBACK TO SAVEPOINT',
    seen.some((s) => s.startsWith('SAVEPOINT')) &&
      seen.some((s) => s.startsWith('ROLLBACK TO SAVEPOINT')),
    seen,
  );
  let err;
  try {
    await ds.query(
      `INSERT INTO question_identity_registry (bank_id, representation_version, prompt_fingerprint, entry_id, revision_id) VALUES ($1,1,$2,$3,$4)`,
      [B1, candidate('P-S02', 'k1').promptFp, randomUUID(), randomUUID()],
    );
  } catch (e) {
    err = e;
  }
  record(
    'T02',
    'QueryFailedError exposes driverError.code and driverError.constraint for error mapping',
    err instanceof QueryFailedError &&
      err.driverError?.code === '23505' &&
      err.driverError?.constraint === 'question_identity_registry_pk',
    {
      code: err?.driverError?.code,
      constraint: err?.driverError?.constraint,
    },
  );
  const sqlOrIgnore = ds
    .createQueryBuilder()
    .insert()
    .into('question_identity_registry')
    .values({ bank_id: B1 })
    .orIgnore()
    .getQuery();
  record(
    'T03',
    'TypeORM orIgnore() emits a target-less ON CONFLICT DO NOTHING',
    /ON CONFLICT DO NOTHING/.test(sqlOrIgnore),
    sqlOrIgnore,
  );
  await qr.release();
  await ds.destroy();
}

// --- K, X: final design review (verify-final.mjs) ----------------------------------------------
const final = await import('./verify-final.mjs');
await final.run({
  ...{ app, app2, owner, watcher, connect, record, sqlstate, blocked, admitSteps },
  ...{ insertIdentity, candidate, count, fp, PROBE, B1, B2 },
});

await Promise.all([app.end(), app2.end(), owner.end()]);
await su.end();
const dropper = new pg.Client({ connectionString: ADMIN_URL });
await dropper.connect();
await dropper.query(`DROP DATABASE ${DB} WITH (FORCE)`);
await dropper.end();

const summary = {
  server,
  node: process.version,
  database: DB,
  pass: results.filter((r) => r.result === 'PASS').length,
  fail: results.filter((r) => r.result === 'FAIL').length,
};
writeFileSync(join(here, 'results.json'), JSON.stringify({ summary, results }, null, 2) + '\n');
console.log(summary);
process.exitCode = summary.fail ? 1 : 0;
