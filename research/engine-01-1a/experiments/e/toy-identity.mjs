// Research-only toy identity used to exercise property tests. Not a design for 1.2/1.7.
import canonicalize from 'canonicalize';
import { createHash } from 'node:crypto';

const proseWhitespace = (s) => s.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n').trim();

export const canonicalBody = (body, bodyKind) =>
  bodyKind === 'CODE' ? body.normalize('NFC') : proseWhitespace(body.normalize('NFC'));

// Deliberately wrong variant: collapses whitespace for every body kind.
export const naiveBody = (body) => proseWhitespace(body.normalize('NFC'));

const sha256 = (s) => createHash('sha256').update(s, 'utf8').digest('hex');

export function mcqKeys(prompt, solution) {
  const options = prompt.options.map((o) => ({ id: o.id, text: canonicalBody(o.text) }));
  const ordered =
    prompt.optionOrder === 'IMMATERIAL'
      ? [...options].sort((a, b) => (a.text < b.text ? -1 : a.text > b.text ? 1 : 0))
      : options;
  const position = new Map(ordered.map((o, i) => [o.id, i]));
  const promptKey = sha256(
    canonicalize({
      type: 'MCQ',
      body: canonicalBody(prompt.body),
      optionOrder: prompt.optionOrder,
      options: ordered.map((o) => o.text),
    }),
  );
  const answerKey =
    solution === null
      ? null
      : sha256(canonicalize([...solution.correctOptionIds.map((id) => position.get(id))].sort((a, b) => a - b)));
  return { promptKey, answerKey };
}
