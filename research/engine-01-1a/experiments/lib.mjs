import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const fixturesUrl = new URL('../../../fixtures/engine-01/1.1/pairs.json', import.meta.url);

const fixturesText = readFileSync(fixturesUrl, 'utf8');
export const pairs = JSON.parse(fixturesText);
// Experiments were designed against the 59 fixtures at 0cfa4fd; fail loudly if run against a different dataset.
export const FIXTURES_SHA256 = createHash('sha256').update(fixturesText).digest('hex');
const EXPECTED_FIXTURES_SHA256 = process.env.FIXTURES_SHA256 ?? '51d84ee827802d968cc89c25c2246535401a71af12bd469ecbcd3ca777e472b5';
if (FIXTURES_SHA256 !== EXPECTED_FIXTURES_SHA256) {
  throw new Error(`pairs.json sha256 ${FIXTURES_SHA256} differs from the pinned 0cfa4fd dataset; set FIXTURES_SHA256 to override`);
}
export const byId = (id) => {
  const pair = pairs.find((p) => p.id === id);
  if (!pair) throw new Error(`fixture ${id} not found`);
  return pair;
};

export function pkgVersion(name) {
  const url = new URL(`../node_modules/${name}/package.json`, import.meta.url);
  return JSON.parse(readFileSync(url, 'utf8')).version;
}

export function environment(packages) {
  return {
    node: process.versions.node,
    v8: process.versions.v8,
    unicode: process.versions.unicode,
    icu: process.versions.icu,
    platform: `${process.platform}-${process.arch}`,
    fixtures: { path: 'fixtures/engine-01/1.1/pairs.json', commit: '0cfa4fd', count: pairs.length, sha256: FIXTURES_SHA256 },
    packages: Object.fromEntries(packages.map((p) => [p, pkgVersion(p)])),
  };
}

export function writeResult(name, data) {
  const url = new URL(`../results/${name}.json`, import.meta.url);
  writeFileSync(url, JSON.stringify(data, null, 2) + '\n');
  console.log(`wrote results/${name}.json`);
}

export const codepoints = (s) => [...s].map((c) => 'U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0'));
