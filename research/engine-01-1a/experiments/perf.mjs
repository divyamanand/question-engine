// Indicative single-machine timings only; not an SLO baseline.
import { parseQtiXml, validateAssessmentItem } from '@longsightgroup/qti3-core';
import { toQtiXml } from './a-qti-representation.mjs';
import { byId, environment, writeResult } from './lib.mjs';

function time(label, n, fn) {
  for (let i = 0; i < Math.min(n, 500); i++) fn(i);
  const t0 = process.hrtime.bigint();
  for (let i = 0; i < n; i++) fn(i);
  return { label, iterations: n, meanMicros: +(Number(process.hrtime.bigint() - t0) / n / 1000).toFixed(2) };
}

const prose = 'Définissez l’interblocage. Donnez un exemple avec café et naïve. '.repeat(16).normalize('NFD');
const xml = toQtiXml(byId('QE-031').left, 'perf');
const rows = [
  time(`NFC of ${prose.length}-code-unit NFD prose`, 20000, () => prose.normalize('NFC')),
  time('qti3 parseQtiXml + validateAssessmentItem (3-option MCQ)', 5000, () => validateAssessmentItem(parseQtiXml(xml).document)),
];
writeResult('perf', { environment: environment(['@longsightgroup/qti3-core']), rows });
console.table(rows);
