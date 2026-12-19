// Experiment C2: alternatives to Cortex on the same probes. Parse-only; nothing is simplified or evaluated.
import { parse as mathjsParse } from 'mathjs';
import { parseMath } from '@unified-latex/unified-latex-util-parse';
import { environment, writeResult } from './lib.mjs';

// [id, left LaTeX, right LaTeX, left ASCII, right ASCII, must differ?] (ASCII forms are mathjs syntax)
const PROBES = [
  ['QE-019', 'x>3', 'x<3', 'x>3', 'x<3', true],
  ['QE-020', '2+3', '4+5', '2+3', '4+5', true],
  ['QE-021', '2\\times(3+4)', '2\\times3+4', '2*(3+4)', '2*3+4', true],
  ['QE-022', '2-3', '2+3', '2-3', '2+3', true],
  ['task: evaluate vs answer', '2+3', '5', '2+3', '5', true],
  ['task: commuted sum', '2+3', '3+2', '2+3', '3+2', true],
  ['task: grouping vs value', '2\\times(3+4)', '14', '2*(3+4)', '14', true],
  ['task: commuted inequality', 'x>3', '3<x', 'x>3', '3<x', true],
  ['task: additive identity', 'x+0', 'x', 'x+0', 'x', true],
  ['task: unreduced fraction', '\\frac{2}{4}', '\\frac{1}{2}', '2/4', '1/2', true],
  ['task: double negation', '-(-x)', 'x', '-(-x)', 'x', true],
  ['task: power vs product', 'x^2', 'x\\cdot x', 'x^2', 'x*x', true],
  ['task: commuted product', 'a\\cdot b', 'b\\cdot a', 'a*b', 'b*a', true],
  ['task: sqrt simplification', '\\sqrt{8}', '2\\sqrt{2}', 'sqrt(8)', '2*sqrt(2)', true],
  ['notation only: spacing', '2 + 3', '2+3', '2 + 3', '2+3', false],
  ['notation only: frac vs slash', '\\frac{1}{2}', '1/2', null, null, null],
  ['notation only: times vs cdot', '2\\times3', '2\\cdot3', null, null, null],
];

const stripPositions = (node) =>
  JSON.parse(JSON.stringify(node, (k, v) => (k === 'position' || k === '_renderInfo' ? undefined : v)));
const mathjsTree = (s) => JSON.parse(JSON.stringify(mathjsParse(s)));
const unifiedTree = (s) => stripPositions(parseMath(s));

function compare(fn, l, r, mustDiffer) {
  if (l === null) return { verdict: 'n/a' };
  try {
    const a = fn(l);
    const b = fn(r);
    const same = JSON.stringify(a) === JSON.stringify(b);
    return { same, verdict: mustDiffer === null ? 'n/a' : mustDiffer === !same ? 'preserves' : 'WRONG' };
  } catch (e) {
    return { verdict: 'error', error: e.message };
  }
}

const rows = PROBES.map(([id, ll, lr, al, ar, mustDiffer]) => ({
  id,
  mathjs: compare(mathjsTree, al, ar, mustDiffer),
  unifiedLatex: compare(unifiedTree, ll, lr, mustDiffer),
}));

const HAZARDS = ['What is 2 + 3?', 'Solve x > 3.', '2+3?', 'x = 3'];
const hazards = HAZARDS.map((input) => {
  const out = { input };
  try {
    out.mathjs = mathjsParse(input).type;
  } catch (e) {
    out.mathjs = `throws: ${e.message}`;
  }
  try {
    out.unifiedLatex = parseMath(input).map((n) => n.type).join(',');
  } catch (e) {
    out.unifiedLatex = `throws: ${e.message}`;
  }
  return out;
});

const sample = {
  'mathjs 2*(3+4)': mathjsTree('2*(3+4)'),
  'unified-latex \\frac{1}{2}': unifiedTree('\\frac{1}{2}'),
  'unified-latex 2 + 3': unifiedTree('2 + 3'),
};

const score = (k) => {
  const scored = rows.filter((r) => !['n/a'].includes(r[k].verdict));
  return `${scored.filter((r) => r[k].verdict === 'preserves').length}/${scored.length}`;
};
writeResult('c2-math-alternatives', {
  environment: environment(['mathjs', '@unified-latex/unified-latex-util-parse']),
  summary: { mathjs: score('mathjs'), unifiedLatex: score('unifiedLatex') },
  rows,
  hazards,
  sample,
});
console.table(rows.map((r) => ({ id: r.id, mathjs: r.mathjs.verdict, unifiedLatex: r.unifiedLatex.verdict, notationSameUL: r.unifiedLatex.same })));
console.table(hazards);
console.log(score('mathjs'), score('unifiedLatex'));
console.log(JSON.stringify(sample['unified-latex 2 + 3']));
