// Experiment A: can QTI 3 (via @longsightgroup/qti3-core) represent and validate our MCQ fixtures?
import { parseQtiXml, validateAssessmentItem, escapeXmlText, escapeXmlAttribute } from '@longsightgroup/qti3-core';
import { pathToFileURL } from 'node:url';
import { byId, environment, pairs, writeResult } from './lib.mjs';

// Every pair with an MCQ on both sides (19 in the 0cfa4fd baseline), except the bank and version rules QTI cannot express.
const OUTSIDE_QTI = new Set(['QE-049', 'QE-050']);
const MCQ_IDS = pairs
  .filter((p) => p.left.prompt.type === 'MCQ' && p.right.prompt.type === 'MCQ' && !OUTSIDE_QTI.has(p.id))
  .map((p) => p.id);

// optionOrder -> QTI shuffle. QTI has only true/false (absent = false), so UNSPECIFIED has no encoding.
const SHUFFLE = { IMMATERIAL: 'true', MEANINGFUL: 'false', UNSPECIFIED: null };

export function toQtiXml(record, itemIdentifier) {
  const { prompt, solution } = record;
  const keys = solution?.correctOptionIds;
  // D11: explicit selectionMode when declared; the 0cfa4fd baseline has none, so fall back to key length there.
  const cardinality = prompt.selectionMode
    ? prompt.selectionMode.toLowerCase()
    : Array.isArray(keys) && keys.length > 1 ? 'multiple' : 'single';
  const shuffle = SHUFFLE[prompt.optionOrder];
  const correct =
    solution === null
      ? ''
      : !Array.isArray(keys)
        ? '<qti-correct-response></qti-correct-response>'
        : `<qti-correct-response>${keys.map((k) => `<qti-value>${escapeXmlText(k)}</qti-value>`).join('')}</qti-correct-response>`;
  const choices = prompt.options
    .map((o) => `<qti-simple-choice identifier="${escapeXmlAttribute(o.id)}">${escapeXmlText(o.text)}</qti-simple-choice>`)
    .join('');
  return (
    `<qti-assessment-item xmlns="http://www.imsglobal.org/xsd/imsqtiasi_v3p0" identifier="${itemIdentifier}" title="t" time-dependent="false">` +
    `<qti-response-declaration identifier="RESPONSE" cardinality="${cardinality}" base-type="identifier">${correct}</qti-response-declaration>` +
    `<qti-outcome-declaration identifier="SCORE" cardinality="single" base-type="float"/>` +
    `<qti-item-body><qti-choice-interaction response-identifier="RESPONSE" max-choices="${cardinality === 'single' ? 1 : 0}"` +
    (shuffle === null ? '' : ` shuffle="${shuffle}"`) +
    `><qti-prompt>${escapeXmlText(prompt.body)}</qti-prompt>${choices}</qti-choice-interaction></qti-item-body>` +
    `<qti-response-processing template="https://purl.imsglobal.org/spec/qti/v3p0/rptemplates/match_correct"/>` +
    `</qti-assessment-item>`
  );
}

function analyse(record, label) {
  const xml = toQtiXml(record, label);
  const parsed = parseQtiXml(xml);
  if (!parsed.ok) return { xml, parsed: false, diagnostics: parsed.diagnostics.map((d) => d.code) };
  const validation = validateAssessmentItem(parsed.document);
  const item = parsed.document.item;
  const interaction = item.interactions?.[0] ?? findInteraction(item);
  const decl = (item.responseDeclarations ?? []).find((d) => d.identifier === 'RESPONSE');
  return {
    xml,
    parsed: true,
    errors: validation.diagnostics.filter((d) => d.severity === 'error').map((d) => d.code),
    projection: interaction && {
      prompt: interaction.prompt,
      shuffleAttribute: interaction.attributes.shuffle ?? null,
      choices: interaction.choices.map((c) => ({ id: c.identifier, text: c.text })),
      cardinality: decl?.cardinality,
      declaredCardinality: Boolean(record.prompt.selectionMode),
      correctResponse: decl?.correctResponse ?? null,
    },
  };
}

// Cardinality joins the prompt only when the dataset declares selectionMode (D11), so the baseline run is unchanged.
const promptPart = (p) => p && { prompt: p.prompt, shuffle: p.shuffleAttribute, choices: p.choices, ...(p.declaredCardinality ? { cardinality: p.cardinality } : {}) };

// Research-only sketch of the custom layer that "Adapt" would still need on top of QTI parsing:
// local IDs dropped, options sorted only when shuffle=true. It sees QTI's attribute, so UNSPECIFIED is already lost.
function adaptedKey(p) {
  const texts = p.choices.map((c) => c.text.normalize('NFC'));
  return JSON.stringify({ prompt: p.prompt, shuffle: p.shuffleAttribute, options: p.shuffleAttribute === 'true' ? [...texts].sort() : texts, ...(p.declaredCardinality ? { cardinality: p.cardinality } : {}) });
}
function adaptedPromptRelation(l, r) {
  if (JSON.stringify(promptPart(l)) === JSON.stringify(promptPart(r))) return 'EXACT';
  return adaptedKey(l) === adaptedKey(r) ? 'CANONICAL_EQUIVALENT' : 'DISTINCT';
}

function findInteraction(item) {
  for (const key of Object.keys(item)) {
    const v = item[key];
    if (Array.isArray(v) && v[0]?.type === 'choice') return v[0];
  }
  return undefined;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main();

function main() {
const rows = [];
for (const id of MCQ_IDS) {
  const pair = byId(id);
  const left = analyse(pair.left, `${id}-L`);
  const right = analyse(pair.right, `${id}-R`);
  // "Direct adoption" identity: compare parsed QTI prompt projections as-is (no remapping, no ordering policy).
  const directEqual = JSON.stringify(promptPart(left.projection)) === JSON.stringify(promptPart(right.projection));
  const adapted = (left.errors ?? left.diagnostics).length || (right.errors ?? right.diagnostics).length ? 'INVALID' : adaptedPromptRelation(left.projection, right.projection);
  rows.push({
    id,
    category: pair.category,
    expected: pair.expected,
    invalid: pair.invalid ?? null,
    leftErrors: left.errors ?? left.diagnostics,
    rightErrors: right.errors ?? right.diagnostics,
    directPromptEqual: directEqual,
    adaptedPromptRelation: adapted,
    rightProjection: right.projection,
    rightXml: right.xml,
  });
}

// Probe: does qti3 distinguish an absent correct response from an empty one?
const probe = byId('QE-045').right;
const emptyKey = analyse(probe, 'probe-empty');
const nullKey = analyse({ ...probe, solution: null }, 'probe-null');

writeResult('a-qti-representation', {
  environment: environment(['@longsightgroup/qti3-core']),
  mapping: {
    'option.id': 'qti-simple-choice@identifier',
    'option.text': 'qti-simple-choice text content',
    'prompt.body': 'qti-prompt',
    optionOrder: 'qti-choice-interaction@shuffle (IMMATERIAL=true, MEANINGFUL=false, UNSPECIFIED=attribute absent -> QTI default false)',
    'solution.correctOptionIds': 'qti-response-declaration/qti-correct-response/qti-value*',
    'selection cardinality': 'qti-response-declaration@cardinality + max-choices (from prompt.selectionMode when declared, D11; else derived from key length)',
  },
  emptyVersusNullKey: {
    empty: { errors: emptyKey.errors, correctResponse: emptyKey.projection?.correctResponse },
    null: { errors: nullKey.errors, correctResponse: nullKey.projection?.correctResponse },
  },
  rows,
});

console.table(
  rows.map((r) => ({
    id: r.id,
    expectedPrompt: r.expected.prompt,
    expectedAction: r.expected.action,
    rightErrors: r.rightErrors.join(',') || '-',
    directPromptEqual: r.directPromptEqual,
    adapted: r.adaptedPromptRelation,
  })),
);
console.log('empty key ->', emptyKey.errors, JSON.stringify(emptyKey.projection?.correctResponse));
console.log('null key  ->', nullKey.errors, JSON.stringify(nullKey.projection?.correctResponse));
}
