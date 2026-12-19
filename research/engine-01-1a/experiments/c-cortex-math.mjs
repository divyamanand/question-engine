// Experiment C: does Cortex Compute Engine parsing preserve distinctions our identity policy needs?
// Runs the same probes against the last Node-24-compatible release (0.173.0) and the latest (0.228.0).
import * as Pinned from '@cortex-js/compute-engine';
import * as Latest from 'ce-latest';
import { environment, writeResult } from './lib.mjs';

// [id, left LaTeX, right LaTeX, must the representation keep them distinct?]
// Fixture rows use the math span of the fixture body (extracting it from prose is itself custom logic).
const PROBES = [
  ['QE-019', 'x>3', 'x<3', true],
  ['QE-020', '2+3', '4+5', true],
  ['QE-021', '2\\times(3+4)', '2\\times3+4', true],
  ['QE-022', '2-3', '2+3', true],
  ['QE-056', '\\frac{1}{2}+\\frac{1}{2}', '1/2+1/2', null], // policy UNRESOLVED; recorded, not scored
  ['task: evaluate vs answer', '2+3', '5', true],
  ['task: commuted sum', '2+3', '3+2', true],
  ['task: grouping vs value', '2\\times(3+4)', '14', true],
  ['task: commuted inequality', 'x>3', '3<x', true],
  ['task: additive identity', 'x+0', 'x', true],
  ['task: unreduced fraction', '\\frac{2}{4}', '\\frac{1}{2}', true],
  ['task: fraction vs decimal', '\\frac{1}{2}', '0.5', true],
  ['task: double negation', '-(-x)', 'x', true],
  ['task: power vs product', 'x^2', 'x\\cdot x', true],
  ['task: expand', '(x+1)^2', 'x^2+2x+1', true],
  ['task: equation sides', 'x=3', '3=x', true],
  ['task: commuted product', 'a\\cdot b', 'b\\cdot a', true],
  ['task: sqrt simplification', '\\sqrt{8}', '2\\sqrt{2}', true],
  ['notation only: frac vs slash', '\\frac{1}{2}', '1/2', null],
  ['notation only: times vs cdot', '2\\times3', '2\\cdot3', null],
  ['notation only: spacing', '2 + 3', '2+3', false],
  ['superscript literal (QE-029)', '10^2', '102', true],
];

const MODES = {
  canonical: (ce, s) => ce.parse(s),
  nonCanonical: (ce, s) => ce.parse(s, { canonical: false }),
  structural: (ce, s) => ce.parse(s, { canonical: 'Number' }),
};

function run(M) {
  const ce = new M.ComputeEngine();
  return PROBES.map(([id, l, r, mustDiffer]) => {
    const modes = {};
    for (const [mode, parse] of Object.entries(MODES)) {
      try {
        const a = parse(ce, l);
        const b = parse(ce, r);
        const same = JSON.stringify(a.json) === JSON.stringify(b.json);
        modes[mode] = { left: a.json, right: b.json, sameJson: same, isValid: a.isValid && b.isValid };
      } catch (e) {
        modes[mode] = { error: String(e.message ?? e) };
      }
    }
    let isEqual;
    try {
      isEqual = ce.parse(l).isEqual(ce.parse(r));
    } catch (e) {
      isEqual = `error: ${e.message}`;
    }
    const verdict = (m) =>
      mustDiffer === null || m.error ? 'n/a' : mustDiffer === !m.sameJson ? 'preserves' : 'ERASES';
    return {
      id, left: l, right: r, mustDiffer, modes, isEqual,
      verdicts: Object.fromEntries(Object.entries(modes).map(([k, m]) => [k, verdict(m)])),
    };
  });
}

// Determinism: parse the same input twice in fresh engines and compare JSON.
function determinism(M) {
  return PROBES.every(([, l]) => {
    const a = new M.ComputeEngine().parse(l, { canonical: false }).json;
    const b = new M.ComputeEngine().parse(l, { canonical: false }).json;
    return JSON.stringify(a) === JSON.stringify(b);
  });
}

function timing(M, iterations = 2000) {
  const ce = new M.ComputeEngine();
  const inputs = PROBES.flatMap(([, l, r]) => [l, r]);
  for (let i = 0; i < 200; i++) ce.parse(inputs[i % inputs.length], { canonical: false });
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < iterations; i++) ce.parse(inputs[i % inputs.length], { canonical: false });
  const ns = Number(process.hrtime.bigint() - t0);
  const ctor0 = process.hrtime.bigint();
  new M.ComputeEngine();
  const ctorMs = Number(process.hrtime.bigint() - ctor0) / 1e6;
  return { iterations, meanMicrosPerParse: +(ns / iterations / 1000).toFixed(2), engineConstructionMs: +ctorMs.toFixed(2) };
}

const pinned = run(Pinned);
const latest = run(Latest);
const drift = pinned
  .map((p, i) => ({ id: p.id, pinned: p.modes.nonCanonical.left, latest: latest[i].modes.nonCanonical.left, pinnedCanon: p.modes.canonical.left, latestCanon: latest[i].modes.canonical.left }))
  .filter((d) => JSON.stringify(d.pinned) !== JSON.stringify(d.latest) || JSON.stringify(d.pinnedCanon) !== JSON.stringify(d.latestCanon));

const summarise = (rows) =>
  Object.fromEntries(
    Object.keys(MODES).map((m) => {
      const scored = rows.filter((r) => r.verdicts[m] !== 'n/a');
      return [m, { preserves: scored.filter((r) => r.verdicts[m] === 'preserves').length, scored: scored.length, erased: scored.filter((r) => r.verdicts[m] === 'ERASES').map((r) => r.id) }];
    }),
  );

// Unicode and prose inputs: Cortex does not reject non-math text, so span extraction must be ours.
const HAZARDS = ['½+½', '\\frac{1}{2}+\\frac{1}{2}', '10²', 'x>3.', '2+3?', 'Solve x > 3.', 'What is 2 + 3?'];
const hazards = HAZARDS.map((input) => {
  const e = new Pinned.ComputeEngine().parse(input, { canonical: false });
  return { input, json: e.json, isValid: e.isValid };
});

const out = {
  hazards,
  environment: environment(['@cortex-js/compute-engine', 'ce-latest']),
  note: 'ce-latest is an npm alias of @cortex-js/compute-engine@0.228.0, whose engines field requires Node >=26.13.0; it ran on Node 24 with an EBADENGINE warning.',
  modes: { canonical: "ce.parse(s)", nonCanonical: "ce.parse(s, {canonical:false})", structural: "ce.parse(s, {canonical:'Number'})" },
  pinned: { summary: summarise(pinned), deterministic: determinism(Pinned), timing: timing(Pinned), rows: pinned },
  latest: { summary: summarise(latest), deterministic: determinism(Latest), timing: timing(Latest), rows: latest },
  driftBetweenVersions: drift,
};
writeResult('c-cortex-math', out);

for (const [name, rows] of [['0.173.0', pinned], ['0.228.0', latest]]) {
  console.log(`\n== ${name}`);
  console.table(rows.map((r) => ({ id: r.id, l: r.left, r: r.right, canonical: r.verdicts.canonical, nonCanonical: r.verdicts.nonCanonical, structural: r.verdicts.structural, isEqual: r.isEqual })));
}
console.table(hazards.map((h) => ({ input: h.input, json: JSON.stringify(h.json), isValid: h.isValid })));
console.log(JSON.stringify({ pinned: out.pinned.summary, latest: out.latest.summary, timing: [out.pinned.timing, out.latest.timing], deterministic: [out.pinned.deterministic, out.latest.deterministic], driftCount: drift.length }, null, 1));
