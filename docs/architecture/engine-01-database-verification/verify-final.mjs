// Final design review (review/01-db-final-approval): checks K01 and X01–X16, run by verify.mjs
// after the original 44. Every X check follows the 1.8 single-policy path of E1-DB-017 (no
// advisory policy gate). Same rules as verify.mjs: disposable database only, races proven by
// observing a lock wait in pg_stat_activity.
import { randomUUID } from 'node:crypto';

export async function run(h) {
  const { app, app2, owner, watcher, connect, record, sqlstate, blocked, admitSteps } = h;
  const { insertIdentity, candidate, count, PROBE, B1, B2 } = h;
  const app3 = await connect('qe_app');

  const admit = async (c, bankId, cand) => {
    await c.query('BEGIN');
    const r = await admitSteps(c, bankId, [cand], { gate: false });
    await c.query(r.won ? 'COMMIT' : 'ROLLBACK');
    return r;
  };
  // The LLD §5.5/§5.6 edit path: lock the entry alone, re-read status and revision, write, move
  // the registry row inside a savepoint. `registry: 'revision'` is the answer-correction update.
  const editSteps = async (c, entryId, expectedNo, cand, kind = 'CONTENT_CHANGED', opt = {}) => {
    await c.query('SELECT id FROM question_entry WHERE id = $1 FOR UPDATE', [entryId]);
    const cur = (
      await c.query(
        `SELECT e.status, e.current_revision_id, r.revision_no FROM question_entry e
         JOIN question_revision r ON r.id = e.current_revision_id WHERE e.id = $1`,
        [entryId],
      )
    ).rows[0];
    if (cur.status !== 'ACTIVE') return { kind: 'ENTRY_ARCHIVED' };
    if (cur.revision_no !== expectedNo) return { kind: 'STALE_REVISION', current: cur.revision_no };
    const revId = randomUUID();
    await c.query(
      `INSERT INTO question_revision (id, entry_id, revision_no, parent_revision_id, change_kind, question_type,
         content_schema_version, prompt, solution, source_kind, created_by, change_reason)
       VALUES ($1,$2,$3,$4,$5,'MCQ',1,'{"stem":"e"}',$6,'AUTHORED','verify','edit')`,
      [
        revId,
        entryId,
        cur.revision_no + 1,
        cur.current_revision_id,
        kind,
        cand.sol ? '{"key":["a"]}' : null,
      ],
    );
    await insertIdentity(c, revId, cand);
    await c.query(
      'UPDATE question_entry SET current_revision_id = $1, updated_at = now() WHERE id = $2',
      [revId, entryId],
    );
    await c.query('SAVEPOINT move');
    if (opt.barrier) await opt.barrier();
    try {
      if (opt.registry === 'revision')
        await c.query(
          `UPDATE question_identity_registry SET revision_id = $1, updated_at = now()
           WHERE entry_id = $2 AND representation_version = 1`,
          [revId, entryId],
        );
      else
        await c.query(
          `UPDATE question_identity_registry SET prompt_fingerprint = $1, revision_id = $2, updated_at = now()
           WHERE entry_id = $3 AND representation_version = 1`,
          [cand.promptFp, revId, entryId],
        );
    } catch (e) {
      await c.query('ROLLBACK TO SAVEPOINT move');
      return { kind: 'REGISTRY_ERROR', code: e.code, constraint: e.constraint ?? null };
    }
    return { kind: 'REVISED', revId };
  };
  const edit = async (c, entryId, expectedNo, cand, kind, opt) => {
    await c.query('BEGIN');
    const r = await editSteps(c, entryId, expectedNo, cand, kind, opt);
    await c.query(r.kind === 'REVISED' ? 'COMMIT' : 'ROLLBACK');
    return r;
  };
  const ownerOf = async (c, cand) =>
    (
      await c.query(
        `SELECT entry_id FROM question_identity_registry
         WHERE bank_id = $1 AND representation_version = 1 AND prompt_fingerprint = $2`,
        [B1, cand.promptFp],
      )
    ).rows[0]?.entry_id ?? null;
  const archive = (c, id) =>
    c.query(
      `UPDATE question_entry SET status = 'ARCHIVED', archived_at = now(), updated_at = now()
       WHERE id = $1 AND status = 'ACTIVE'`,
      [id],
    );
  const restore = (c, id) =>
    c.query(
      `UPDATE question_entry SET status = 'ACTIVE', archived_at = NULL, updated_at = now()
       WHERE id = $1 AND status = 'ARCHIVED'`,
      [id],
    );
  const lockEntry = (c, id) =>
    c.query('SELECT id FROM question_entry WHERE id = $1 FOR UPDATE', [id]);

  // --- K01: the registry key is approved D08 exactly (E1-DB-021) ------------------------------
  {
    const pk = (
      await app.query(
        `SELECT array_agg(a.attname::text ORDER BY k.ord) AS cols FROM pg_constraint c
         CROSS JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
         JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
         WHERE c.conname = 'question_identity_registry_pk' AND c.contype = 'p'`,
      )
    ).rows[0].cols;
    const legacy = await count(
      app,
      `SELECT count(*) n FROM information_schema.columns WHERE table_schema = 'public' AND column_name = 'policy_version'`,
    );
    const contentUnique = await count(
      app,
      `SELECT count(*) n FROM pg_index i JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = ANY (i.indkey)
       WHERE i.indisunique AND a.attname IN ('content_fingerprint', 'solution_fingerprint', 'order_probe')`,
    );
    record(
      'K01',
      'registry PK is (bank_id, representation_version, prompt_fingerprint) in that order; no policy_version column; no unique index on content, solution or probe hashes',
      pk.join() === 'bank_id,representation_version,prompt_fingerprint' &&
        legacy === 0 &&
        contentUnique === 0,
      { pk, policyVersionColumns: legacy, uniqueOnNonPromptHashes: contentUnique },
    );
  }

  // --- X01: F-10, a lost admission whose winner moves away; one retry wins ----------------------
  {
    const X = candidate('P-X01-X', 'k');
    await app.query('BEGIN');
    const ra = await admitSteps(app, B1, [X], { gate: false });
    await app2.query('BEGIN');
    const pb = admitSteps(app2, B1, [X], { gate: false });
    const waited = await blocked(watcher, app2.pid);
    await app.query('COMMIT');
    const rb = await pb;
    const moved = await edit(app3, ra.entryId, 1, candidate('P-X01-Z', 'k'));
    const read = await ownerOf(app2, X);
    await app2.query('ROLLBACK');
    const retry = await admit(app2, B1, X);
    record(
      'X01',
      'F-10: B loses the arbiter, the winner edits its prompt away before B reads, B finds no winner; one retry is CREATED',
      waited && !rb.won && moved.kind === 'REVISED' && read === null && retry.won,
      { waited, bWon: rb.won, winnerMoved: moved.kind, bReadsWinner: read, retryWon: retry.won },
    );
  }

  // --- X02/X03: archive and edit serialize on the entry lock (DB-C06, E1-DB-016) ----------------
  {
    const e = await admit(app, B1, candidate('P-X02', 'k'));
    await app.query('BEGIN');
    await lockEntry(app, e.entryId);
    await archive(app, e.entryId);
    await app2.query('BEGIN');
    const p = editSteps(app2, e.entryId, 1, candidate('P-X02-new', 'k'));
    const waited = await blocked(watcher, app2.pid);
    await app.query('COMMIT');
    const r = await p;
    await app2.query('ROLLBACK');
    const revs = await count(app, 'SELECT count(*) n FROM question_revision WHERE entry_id = $1', [
      e.entryId,
    ]);
    record(
      'X02',
      'archive commits while an editor waits on the entry lock: the editor re-reads status and returns ENTRY_ARCHIVED; no revision written',
      waited && r.kind === 'ENTRY_ARCHIVED' && revs === 1,
      { waited, editor: r.kind, revisions: revs },
    );

    const f = await admit(app, B1, candidate('P-X03', 'k1'));
    await app.query('BEGIN');
    await editSteps(app, f.entryId, 1, candidate('P-X03', 'k2'), 'ANSWER_CORRECTED', {
      registry: 'revision',
    });
    await app2.query('BEGIN');
    const pa = lockEntry(app2, f.entryId).then(() => archive(app2, f.entryId));
    const waited3 = await blocked(watcher, app2.pid);
    await app.query('COMMIT');
    const ra = await pa;
    await app2.query('COMMIT');
    const st = (
      await app.query(
        `SELECT e.status, r.revision_no FROM question_entry e JOIN question_revision r ON r.id = e.current_revision_id WHERE e.id = $1`,
        [f.entryId],
      )
    ).rows[0];
    record(
      'X03',
      'archive waits for an in-flight answer correction, then archives the corrected revision',
      waited3 && ra.rowCount === 1 && st.status === 'ARCHIVED' && st.revision_no === 2,
      { waited: waited3, archived: ra.rowCount, final: st },
    );
  }

  // --- X04: two concurrent restores ---------------------------------------------------------------
  {
    const e = await admit(app, B1, candidate('P-X04', 'k'));
    await archive(app, e.entryId);
    await app.query('BEGIN');
    await lockEntry(app, e.entryId);
    const r1 = await restore(app, e.entryId);
    await app2.query('BEGIN');
    const p = lockEntry(app2, e.entryId).then(() => restore(app2, e.entryId));
    const waited = await blocked(watcher, app2.pid);
    await app.query('COMMIT');
    const r2 = await p;
    await app2.query('COMMIT');
    record(
      'X04',
      'two concurrent restores: the second waits, then updates 0 rows (WRONG_STATE); the registry row never moved',
      waited &&
        r1.rowCount === 1 &&
        r2.rowCount === 0 &&
        (await ownerOf(app, candidate('P-X04', 'k'))) === e.entryId,
      { waited, first: r1.rowCount, second: r2.rowCount },
    );
  }

  // --- X05: an edit that would free X rolls back while an admission of X waits -------------------
  {
    const X = candidate('P-X05-X', 'k');
    const e = await admit(app, B1, X);
    await app.query('BEGIN');
    await editSteps(app, e.entryId, 1, candidate('P-X05-Z', 'k'));
    await app2.query('BEGIN');
    const p = admitSteps(app2, B1, [X], { gate: false });
    const waited = await blocked(watcher, app2.pid);
    await app.query('ROLLBACK');
    const r = await p;
    await app2.query('ROLLBACK');
    record(
      'X05',
      'edit freeing X rolls back while an admission of X waits: the admission loses (MATCHED) and the entry still owns X',
      waited && !r.won && (await ownerOf(app, X)) === e.entryId,
      { waited, admissionWon: r.won },
    );
  }

  // --- X06: answer correction racing a duplicate admission ---------------------------------------
  {
    const e = await admit(app, B1, candidate('P-X06', 'k1'));
    const corrected = candidate('P-X06', 'k2');
    await app.query('BEGIN');
    await editSteps(app, e.entryId, 1, corrected, 'ANSWER_CORRECTED', { registry: 'revision' });
    await app2.query('BEGIN');
    const p = admitSteps(app2, B1, [corrected], { gate: false });
    const waited = await blocked(watcher, app2.pid);
    await app.query('COMMIT');
    const r = await p;
    const w = (
      await app2.query(
        `SELECT r.revision_no, ri.solution_fingerprint FROM question_identity_registry g
         JOIN question_revision r ON r.id = g.revision_id
         JOIN revision_identity ri ON ri.revision_id = g.revision_id AND ri.representation_version = g.representation_version
         WHERE g.bank_id = $1 AND g.representation_version = 1 AND g.prompt_fingerprint = $2`,
        [B1, corrected.promptFp],
      )
    ).rows[0];
    await app2.query('ROLLBACK');
    record(
      'X06',
      'admission waits on an in-flight answer correction of the same prompt, loses, and is classified against the corrected revision (DUPLICATE, not ANSWER_CONFLICT)',
      waited &&
        !r.won &&
        w.revision_no === 2 &&
        Buffer.compare(w.solution_fingerprint, corrected.sol.fp) === 0,
      { waited, admissionWon: r.won, winnerRevision: w.revision_no },
    );
  }

  // --- X07: two editors swap prompts (E1 X->Y, E2 Y->X) ------------------------------------------
  {
    const tally = {};
    let deadlock = false;
    let ownersIntact = true;
    for (let i = 0; i < 300 && !deadlock; i++) {
      const X = candidate(`P-X07-X-${i}`, 'k');
      const Y = candidate(`P-X07-Y-${i}`, 'k');
      const e1 = await admit(app, B1, X);
      const e2 = await admit(app, B1, Y);
      let arrived = 0;
      let release;
      const gate = new Promise((res) => (release = res));
      const barrier = () => (++arrived === 2 && release(), gate);
      await app.query('BEGIN');
      await app2.query('BEGIN');
      const out = await Promise.all([
        editSteps(app, e1.entryId, 1, Y, 'CONTENT_CHANGED', { barrier }),
        editSteps(app2, e2.entryId, 1, X, 'CONTENT_CHANGED', { barrier }),
      ]);
      await app.query('ROLLBACK');
      await app2.query('ROLLBACK');
      const key = out
        .map((o) => o.code ?? o.kind)
        .sort()
        .join('+');
      tally[key] = (tally[key] ?? 0) + 1;
      if (key.includes('40P01')) deadlock = true;
      if ((await ownerOf(app, X)) !== e1.entryId || (await ownerOf(app, Y)) !== e2.entryId)
        ownersIntact = false;
    }
    const unexpected = Object.keys(tally).filter(
      (k) => !['23505+23505', '23505+40P01'].includes(k),
    );
    record(
      'X07',
      'swap edits can deadlock: one side gets 40P01, which LLD §5.1 does not map (only 23505 and 57014); keys never change hands',
      deadlock && unexpected.length === 0 && ownersIntact,
      { outcomes: tally, ownersIntact },
    );
  }

  // --- X08: two concurrent row-4 permutations are both CREATED (documented limit) -----------------
  {
    const L = candidate('mcq|UNSPECIFIED|A,B,C#X08', 'k', 'mcq|A,B,C#X08');
    const R = candidate('mcq|UNSPECIFIED|B,A,C#X08', 'k', 'mcq|A,B,C#X08');
    const before = (await app.query(PROBE, [L.orderProbe, B1])).rowCount;
    await app.query('BEGIN');
    const rl = await admitSteps(app, B1, [L], { gate: false });
    await app2.query('BEGIN');
    const rr = await admitSteps(app2, B1, [R], { gate: false });
    await app.query('COMMIT');
    await app2.query('COMMIT');
    const after = await app.query(`${PROBE} AND g.prompt_fingerprint <> $3`, [
      R.orderProbe,
      B1,
      R.promptFp,
    ]);
    record(
      'X08',
      'concurrent UNSPECIFIED-order permutations are both CREATED (probe is advisory); the next probe from either side finds the other',
      before === 0 &&
        rl.won &&
        rr.won &&
        after.rowCount === 1 &&
        after.rows[0].entry_id === rl.entryId,
      { probeBefore: before, bothCreated: rl.won && rr.won, probeAfter: after.rowCount },
    );
  }

  // --- X09/X10: history rules the schema leaves to the service -----------------------------------
  {
    const e = await admit(app, B1, candidate('P-X09', 'k'));
    const r2 = await edit(app, e.entryId, 1, candidate('P-X09-b', 'k'));
    const fork = await sqlstate(async () => {
      await app.query('BEGIN');
      const r3 = randomUUID();
      await app.query(
        `INSERT INTO question_revision (id, entry_id, revision_no, parent_revision_id, change_kind, question_type,
           content_schema_version, prompt, source_kind, created_by, change_reason)
         VALUES ($1,$2,3,$3,'CONTENT_CHANGED','MCQ',1,'{}','AUTHORED','v','fork')`,
        [r3, e.entryId, e.revId],
      );
      await insertIdentity(app, r3, candidate('P-X09-c', 'k'));
      await app.query('UPDATE question_entry SET current_revision_id = $1 WHERE id = $2', [
        r3,
        e.entryId,
      ]);
      await app.query(
        `UPDATE question_identity_registry SET prompt_fingerprint = $1, revision_id = $2 WHERE entry_id = $3`,
        [candidate('P-X09-c', 'k').promptFp, r3, e.entryId],
      );
      await app.query('COMMIT');
    });
    record(
      'X09',
      'the schema accepts a forked parent chain (revision 3 whose parent is revision 1, not the current revision 2): parent = current is a service rule',
      r2.kind === 'REVISED' && fork.code === 'OK',
      { second: r2.kind, fork },
    );

    const f = await admit(app, B1, candidate('P-X10', 'k1'));
    const full = await edit(app, f.entryId, 1, candidate('P-X10-new', 'k1'), 'ANSWER_CORRECTED');
    const g = await admit(app, B1, candidate('P-X10-g', 'k1'));
    const narrow = await edit(
      app,
      g.entryId,
      1,
      candidate('P-X10-g-new', 'k1'),
      'ANSWER_CORRECTED',
      {
        registry: 'revision',
      },
    );
    record(
      'X10',
      'ANSWER_CORRECTED with a changed prompt: accepted if the registry update moves the fingerprint; rejected 23503 identity_fk if the correction path updates revision_id only',
      full.kind === 'REVISED' &&
        narrow.code === '23503' &&
        narrow.constraint === 'question_identity_registry_identity_fk',
      { fullUpdate: full.kind, revisionOnlyUpdate: narrow },
    );
  }

  // --- X11: current pointer moved backwards (no new revision) ------------------------------------
  {
    const e = await admit(app, B1, candidate('P-X11', 'k1'));
    const r2 = await edit(app, e.entryId, 1, candidate('P-X11', 'k2'), 'ANSWER_CORRECTED', {
      registry: 'revision',
    });
    const back = await sqlstate(async () => {
      await app.query('BEGIN');
      await app.query('UPDATE question_entry SET current_revision_id = $1 WHERE id = $2', [
        e.revId,
        e.entryId,
      ]);
      await app.query(
        'UPDATE question_identity_registry SET revision_id = $1 WHERE entry_id = $2',
        [e.revId, e.entryId],
      );
      await app.query('COMMIT');
    });
    const next = await sqlstate(() =>
      edit(app, e.entryId, 1, candidate('P-X11', 'k3'), 'ANSWER_CORRECTED', {
        registry: 'revision',
      }),
    );
    await app.query('ROLLBACK').catch(() => {});
    record(
      'X11',
      'qe_app can move current_revision_id back to revision 1; every later edit then fails 23505 revision_no_uq (mapped STALE_REVISION, forever)',
      r2.kind === 'REVISED' &&
        back.code === 'OK' &&
        next.code === '23505' &&
        next.constraint === 'question_revision_no_uq',
      { pointerMovedBack: back.code, nextEdit: next },
    );
  }

  // --- X12: READ COMMITTED is load-bearing ---------------------------------------------------------
  {
    const P = candidate('P-X12', 'k');
    await app2.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    await app2.query('SELECT 1 FROM question_bank LIMIT 1');
    await admit(app, B1, P);
    const r = await sqlstate(() => admitSteps(app2, B1, [P], { gate: false }));
    await app2.query('ROLLBACK');
    record(
      'X12',
      'under REPEATABLE READ a losing ON CONFLICT DO NOTHING raises 40001 instead of returning 0 rows: the adapter must pin READ COMMITTED',
      r.code === '40001',
      r,
    );
  }

  // --- X13: bank isolation of read and probe paths (E1-DB-020) ------------------------------------
  {
    const L = candidate('mcq|UNSPECIFIED|A,B#X13', 'k', 'mcq|A,B#X13');
    const e = await admit(app, B1, L);
    const getRevision = `SELECT r.id FROM question_revision r JOIN question_entry e ON e.id = r.entry_id
      WHERE r.id = $1 AND e.bank_id = ANY ($2::uuid[])`;
    const inScope = (await app.query(getRevision, [e.revId, [B1]])).rowCount;
    const outScope = (await app.query(getRevision, [e.revId, [B2]])).rowCount;
    const probeOther = (await app.query(PROBE, [L.orderProbe, B2])).rowCount;
    record(
      'X13',
      "a revision id resolves only inside its bank scope; the order probe never returns another bank's entries",
      inScope === 1 && outScope === 0 && probeOther === 0,
      { inScope, outOfScope: outScope, probeOtherBank: probeOther },
    );
  }

  // --- X14: future references to question_entry wait on in-flight edits -------------------------
  {
    await owner.query(
      `CREATE TABLE zz_ref_entry (entry_id uuid NOT NULL REFERENCES question_entry (id))`,
    );
    await owner.query(
      `CREATE TABLE zz_ref_revision (revision_id uuid NOT NULL REFERENCES question_revision (id))`,
    );
    await owner.query('GRANT SELECT, INSERT ON zz_ref_entry, zz_ref_revision TO qe_app');
    const e = await admit(app, B1, candidate('P-X14', 'k1'));
    await app.query('BEGIN');
    await editSteps(app, e.entryId, 1, candidate('P-X14', 'k2'), 'ANSWER_CORRECTED', {
      registry: 'revision',
    });
    await app2.query(`SET statement_timeout = 1000`);
    const rev = await sqlstate(() =>
      app2.query('INSERT INTO zz_ref_revision VALUES ($1)', [e.revId]),
    );
    const p = sqlstate(() => app2.query('INSERT INTO zz_ref_entry VALUES ($1)', [e.entryId]));
    const waited = await blocked(watcher, app2.pid);
    await app.query('COMMIT');
    const ent = await p;
    await app2.query(`SET statement_timeout = 2000`);
    await owner.query('DROP TABLE zz_ref_entry, zz_ref_revision');
    record(
      'X14',
      'a future FK to question_entry(id) waits for an in-flight edit (FOR UPDATE vs FOR KEY SHARE); an FK to question_revision(id) does not',
      rev.code === 'OK' && waited && ent.code === 'OK',
      { revisionRefImmediate: rev.code, entryRefWaited: waited, entryRef: ent.code },
    );
  }

  // --- X15: burst of 20 concurrent equal admissions (no policy gate) ------------------------------
  {
    const P = candidate('P-X15', 'k');
    const clients = await Promise.all(Array.from({ length: 20 }, () => connect('qe_app')));
    const outs = await Promise.all(
      clients.map(async (c) => {
        await c.query('BEGIN');
        const r = await admitSteps(c, B1, [P], { gate: false });
        await c.query(r.won ? 'COMMIT' : 'ROLLBACK');
        return r.won;
      }),
    );
    await Promise.all(clients.map((c) => c.end()));
    const won = outs.filter(Boolean).length;
    const identities = await count(
      app,
      `SELECT count(*) n FROM revision_identity WHERE prompt_canonical = 'P-X15'`,
    );
    record(
      'X15',
      '20 concurrent admissions of one prompt: exactly one CREATED, 19 MATCHED, one entry and identity survive',
      won === 1 && identities === 1 && (await ownerOf(app, P)) !== null,
      { created: won, matched: outs.length - won, identities },
    );
  }

  // --- X16: an editor's entry-lock wait is bounded by statement_timeout ---------------------------
  {
    const e = await admit(app, B1, candidate('P-X16', 'k'));
    await app.query('BEGIN');
    await lockEntry(app, e.entryId);
    await app2.query('BEGIN');
    await app2.query('SET LOCAL statement_timeout = 300');
    const r = await sqlstate(() => editSteps(app2, e.entryId, 1, candidate('P-X16-b', 'k')));
    await app2.query('ROLLBACK');
    await app.query('ROLLBACK');
    const reuse = await sqlstate(() => app2.query('SELECT 1'));
    record(
      'X16',
      'an editor waiting on the entry lock beyond statement_timeout gets 57014 (BUSY); connection reusable',
      r.code === '57014' && reuse.code === 'OK',
      { wait: r, reuse },
    );
  }

  await app3.end();
}
