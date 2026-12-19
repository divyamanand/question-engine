# 1.1A feasibility experiments

Throwaway research harness for `docs/research/engine-01-open-source-feasibility.md`. It is not application code. Root tooling (tsconfig, Vitest projects, ESLint, Prettier, CI) does not include this folder, and its dependencies are kept out of the root manifest.

```sh
nvm use 24        # results were recorded on Node 24.22.2
npm ci            # EBADENGINE warnings for ce-latest (Cortex 0.228.0, which wants Node >=26.13) are expected
npm run all       # A, B, C, C2, D, E plus timings; rewrites results/*.json
```

| Path | Content |
| --- | --- |
| `experiments/lib.mjs` | Fixture loader. It reads `fixtures/engine-01/1.1/pairs.json` and refuses to run unless the file matches the `0cfa4fd` sha256. Set `FIXTURES_SHA256` to override |
| `experiments/a-…` to `d-…`, `c2-…`, `e/`, `perf.mjs` | Experiments A–E, math-parser alternatives (C2) and timings |
| `results/` | Recorded outputs. Timings vary from run to run; everything else is deterministic |
| `vectors/rfc8785/` | Upstream RFC 8785 test vectors (Apache-2.0, attributed) |
| `source-reviews/` | Source-level notes on Moodle/STACK, Numbas and Question Commons (file:line evidence; no GPL code copied) |

`experiments/e/toy-identity.mjs` is a toy used only to exercise property tests. It is not a design for 1.2 or 1.7.
