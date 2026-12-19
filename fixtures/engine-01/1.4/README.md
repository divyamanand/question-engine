# 1.4 proposed contract corpus

`cases.json` is a review corpus, not an executable implementation or a replacement for the frozen 1.1 and proposed 1.3 corpora. All 72 cases are PROPOSED and require owner approval. `BASE-1` is a valid c₁ candidate. Each `changes` list is applied in order to a fresh deep copy using JSON Pointer; `set` creates the final object property if missing, `remove` removes the property or array element. `peerChanges`, when present (even empty), independently modifies a fresh BASE-1 copy and means a relevant stored peer exists; pairwise fields are handoffs to later milestones, not assertions that 1.4 implements admission. Each case records the expected result, rationale, policy references and 1.3 dependency. Version 2 cases run only in an explicitly enabled test harness after 1.3 is approved and delivered, never by turning on c₂ admission.

Apply an optional `generator` after changes:

- `repeat-set`: set `path` to `unit` repeated `count` times.
- `options`: generate `count` options for zero-based `index`, substituting decimal index into the two patterns; set the solution key to `key`.
- `oversize-solution`: set `solution.correctOptionIds` to a single `idCharacter` repeated `idCount` times; assert the listed issue is included, because the ID limit also fails.
- `metadata-exact-limit`: generate metadata containing `topics`, an array of eight distinct ASCII strings. Choose the first seven as their one-digit index followed by 1023 `x` characters; choose the eighth as `7` followed by enough `x` characters that compact sorted-key JSON totals exactly 8192 bytes. Each string is at most 1024 bytes.
- `metadata-over-limit`: set sourceRef, displayLabel and externalDifficulty to 1024 `x` characters each, and topics to six distinct strings of exactly 1024 ASCII bytes (decimal index followed by enough `x` characters). Their individual limits pass and the compact JSON total exceeds the metadata limit.

`make-cases.py` is a reproducible corpus authoring script; it is not a validator. For fixture interpretation, issue reason is the expected isolated issue except PC-063 (multiple permitted). The sizing procedure and compact serialization are defined by [U8](../../../docs/engine-01/1.4/decisions.md). Pairwise labels are proposed expectations grounded in approved 1.1, not newly approved labels. The corpus is intentionally incomplete for exhaustive size combinations and is supplemented by the [TDD plan](../../../docs/engine-01/1.4/tdd.md).
