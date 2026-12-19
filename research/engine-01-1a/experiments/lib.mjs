import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const FIXTURES_PATH = 'fixtures/engine-01/1.1/pairs.json';
const BASELINE = { rev: '0cfa4fd', sha256: '51d84ee827802d968cc89c25c2246535401a71af12bd469ecbcd3ca777e472b5' };

// The dataset is read from git at FIXTURES_REV (default: the 59-pair baseline at 0cfa4fd), so the harness does not depend
// on which pairs.json the checkout holds. It needs a clone with that commit (not a shallow one). FIXTURES_FILE reads a
// file instead. Either way the bytes must match FIXTURES_SHA256 (default: the baseline hash).
const FIXTURES_FILE = process.env.FIXTURES_FILE ?? null;
const FIXTURES_REV = FIXTURES_FILE ? null : (process.env.FIXTURES_REV ?? BASELINE.rev);
const fixturesText = FIXTURES_FILE
  ? readFileSync(FIXTURES_FILE, 'utf8')
  : execFileSync('git', ['show', `${FIXTURES_REV}:${FIXTURES_PATH}`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
export const pairs = JSON.parse(fixturesText);
export const FIXTURES_SHA256 = createHash('sha256').update(fixturesText).digest('hex');
const EXPECTED_FIXTURES_SHA256 = process.env.FIXTURES_SHA256 ?? BASELINE.sha256;
if (FIXTURES_SHA256 !== EXPECTED_FIXTURES_SHA256) {
  throw new Error(`pairs.json sha256 ${FIXTURES_SHA256} differs from the expected ${EXPECTED_FIXTURES_SHA256}; set FIXTURES_SHA256`);
}
const datasetRev = FIXTURES_REV ?? 'file';
export const RESULTS_DIR = new URL(`../${process.env.RESULTS_DIR ?? 'results'}/`, import.meta.url);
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
    fixtures: { path: FIXTURES_PATH, commit: datasetRev, count: pairs.length, sha256: FIXTURES_SHA256 },
    packages: Object.fromEntries(packages.map((p) => [p, pkgVersion(p)])),
  };
}

export function writeResult(name, data) {
  mkdirSync(RESULTS_DIR, { recursive: true });
  writeFileSync(new URL(`${name}.json`, RESULTS_DIR), JSON.stringify(data, null, 2) + '\n');
  console.log(`wrote ${process.env.RESULTS_DIR ?? 'results'}/${name}.json`);
}

export const codepoints = (s) => [...s].map((c) => 'U+' + c.codePointAt(0).toString(16).toUpperCase().padStart(4, '0'));
