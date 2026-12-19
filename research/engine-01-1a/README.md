# 1.1A feasibility experiments

Throwaway research harness for `docs/research/engine-01-open-source-feasibility.md`. It is not application code. Root tooling (tsconfig, Vitest projects, ESLint, Prettier, CI) does not include this folder, and its dependencies are kept out of the root manifest.

```sh
nvm use 24        # results were recorded on Node 24.22.2
npm ci            # EBADENGINE warnings for ce-latest (Cortex 0.228.0, which wants Node >=26.13) are expected
npm run all       # A, B, C, C2, D, E plus timings; rewrites results/*.json
```

The harness reads the dataset with `git show <commit>:fixtures/engine-01/1.1/pairs.json` (default commit `0cfa4fd`), so it needs a full clone, not a shallow one. To run against another revision:

```sh
FIXTURES_REV=<commit> FIXTURES_SHA256=<sha256 of that pairs.json> RESULTS_DIR=results/dataset-<short-commit> npm run all
```

`results/` holds the 59-pair baseline (`0cfa4fd`). `results/dataset-bf6e16d/` holds the re-run against the revised 97-pair dataset of PR #2.

| Path | Content |
| --- | --- |
| `experiments/lib.mjs` | Fixture loader. It reads `pairs.json` from git at `FIXTURES_REV` (default `0cfa4fd`), or from `FIXTURES_FILE`, and refuses to run unless the bytes match `FIXTURES_SHA256` (default: the baseline hash). `RESULTS_DIR` redirects output |
| `experiments/a-…` to `d-…`, `c2-…`, `e/`, `perf.mjs` | Experiments A–E, math-parser alternatives (C2) and timings |
| `results/` | Recorded outputs. Timings vary from run to run; everything else is deterministic |
| `vectors/rfc8785/` | Upstream RFC 8785 test vectors (Apache-2.0, attributed) |
| `source-reviews/` | Source-level notes on Moodle/STACK, Numbas and Question Commons (file:line evidence; no GPL code copied) |

`experiments/e/toy-identity.mjs` is a toy used only to exercise property tests. It is not a design for 1.2 or 1.7.
