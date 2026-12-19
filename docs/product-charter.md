# Question Intelligence Engine — Product charter and execution roadmap v1.0

Status: baseline product objective and execution plan, 2026-12-17. The user confirmed the product direction; detailed requirements, library selections, acceptance thresholds and policies remain subject to review at their milestones. This document does not approve the draft 1.1 labels or declare any implementation complete.

## Mission
Build a standalone, reusable educational intelligence backend that creates, understands, validates, organizes and selects questions to maximize expected learning and durable retention per unit of student effort, while measuring actual educational outcomes rather than promising them. Question volume is not the goal.

## Product consumers and boundaries
Primary eventual consumer: Memon. Other learning, assessment and authoring applications should be able to integrate through explicit API contracts. Build only in divyamanand/question-engine; existing Memon repositories stay read-only. Integrate only after standalone verification. This is not a new full LMS: no student-facing UI, institution administration, billing, proctoring, or general course delivery. Student-specific attempts, mastery and retention enter only at their designated milestones. No deployment, DB schema or future algorithm is authorized by this document alone.

## Product capabilities
1. Accept structured, imported or generated questions, preserving content, provenance and immutable revisions.
2. Distinguish record ID, deterministic prompt identity, answer identity and combined content. Detect exact/canonical duplicates and answer conflicts within authorized banks.
3. Retrieve and classify paraphrases, numerical/format variants, related but distinct tasks and uncertainty. Keep evidence and reversible decisions; similarity is not equivalence.
4. Map questions to curriculum, learning objectives, cognitive demands, prerequisites and coverage; separate source alignment from correctness.
5. Generate to fill explicit coverage or learner needs through deterministic templates, LLMs or hybrid methods, not on every request.
6. Independently validate content, answer, distractors, grounding and assessment suitability; quarantine failures and ambiguity. Publish only questions meeting the applicable quality policy.
7. Compose balanced assessments and calibrate item difficulty and diagnostic value using appropriate evidence.
8. Estimate learner mastery, misconceptions and retention from authorized attempts; select questions for expected benefit, not mere novelty. Measure observed learning gains separately from predicted success.

## Illustrative product flow
Request -> authorized curriculum/objectives and requirements -> approved bank search -> select appropriate items -> generate shortfall if needed -> structural and answer validation -> deterministic identity -> semantic/novelty review -> quality approval -> atomic publication -> assessment delivery -> response evidence -> learner and item calibration. This is a conceptual flow, not implemented; cheap checks may be reordered for efficiency. Generation never bypasses publication checks; incomplete or uncertain candidates remain drafts. Learner feedback cannot mutate canonical content directly.

## Domain boundaries and architecture
Modular monolith first: NestJS application/API, TypeORM/PostgreSQL adapters, pure strict TypeScript domain, Zod contracts, Vitest tests. PostgreSQL is authoritative; relational scopes/lifecycle/constraints and validated JSONB for heterogeneous content. Proposed stable question entry, immutable revisions, versioned identities and current authoritative identity registry with transactional scoped uniqueness (including archived matches per approved lifecycle rules). Historical revisions do not compete in current uniqueness. Keep content revision, schema, identity-policy and later model versions distinct.
Dependencies point inward to domain contracts; use adapters for persistence, external models, math and import/export. Introduce background jobs, object storage, pg_trgm/FTS, pgvector and model services only when a verified milestone needs them. No speculative microservices or infrastructure. Use authorization before retrieval, scoped access and least-privilege learner data handling, auditability, input validation, and reproducible evaluations. Never use probabilistic similarity to enforce deterministic uniqueness.

## Roadmap
| Engine | Deliverable | Exit gate |
| --- | --- | --- |
| 01 Identity | Versioned canonical identity, exact duplicates/conflicts, scoped bank persistence | Reviewed fixtures, property/integration/concurrency/version tests; one authoritative registration per matching prompt in scope |
| 02 Semantic intelligence | Hybrid candidate retrieval and educational pair relationships | Held-out labelled evaluation, retrieval recall, rejection precision, uncertainty/review and scoped access tests |
| 03 Curriculum intelligence | Versioned objectives, prerequisites, mapping and coverage | Reviewed mappings, coverage and hierarchy consistency |
| 04 Generation | Bank-first selection, template/LLM/hybrid candidate generation, provenance and bounded retries | Reproducible candidate pipeline; no publication without required correctness/quality gates |
| 05 Quality | Independent correctness, answer, distractor, grounding, novelty and educational suitability review | Expert-reviewed evaluation; explicit publication rules and review/failure handling |
| 06 Assessment intelligence | Blueprint assembly, difficulty and diagnostic calibration | Constraint satisfaction, calibration evidence, reproducibility and fairness review |
| 07 Learner intelligence | Mastery, misconceptions, retention and personalized next-question selection | Privacy/access checks, held-out predictive evaluation and prospective learning-outcome evaluation against baseline |

Engine 04/05 are dependency-coupled: baseline validity and quality checks must exist before generated items can be published; Engine 05 extends and validates them. Until then generation outputs drafts only. Initial useful product release is a validated, reusable MCQ bank (Engine 01, not AI generation). Next milestone release adds semantic discovery; content generation is a subsequent release; personalized learning is the long-term product. MCQ-first is the recommended initial implementation scope, pending 1.1 approval.

### Engine 01 execution sequence (preserve original IDs)
- 1.1 Equivalence policy: review existing 59 proposed pairs and decisions; execute annotation validation tests; freeze only approved labels.
- 1.1A Open-source feasibility (proposed planning checkpoint, not a replacement for 1.1): assess QTI3, Cortex, Moodle/Question Commons designs against fixtures, licensing, maintainability and API compatibility; record adopt/adapt/reject decisions. No new runtime dependency until approved.
- 1.2 Text normalization; 1.3 limited math representation; 1.4 type-specific payload; 1.5 tree representation; 1.6 solution representation; 1.7 fingerprinting; 1.8 exact detection and persistence; 1.9 representation versioning. Verify release with unit, property, contract, real PostgreSQL and concurrency tests.
- Database design is taught/reviewed from the beginning, but physical persistence is implemented at the designated milestone.
- No embeddings, vector DB or LLM integration during Engine 01.

## Reuse policy
Prefer standard native libraries and proven components for non-differentiating mechanics. Candidates: RFC 8785 canonicalize + Node crypto, fast-check, Testcontainers, Cortex Compute Engine, QTI-informed contracts; later PostgreSQL search/pgvector, Sentence Transformers, SemHash, template-generation references (Numbas/STACK) and CASE-informed curriculum. Moodle inspires lifecycle design. QTI and CASE are interoperability references, not a certification claim (https://www.1edtech.org/standards/qti and https://www.1edtech.org/standards/case). Do not fork a full LMS or copy unlicensed code. Require evidence of license compatibility, source/version pinning, security/maintenance, behavior against approved fixtures, integration cost and clear adapter boundaries. Custom educational equivalence, novelty, quality admission and learner selection remain our responsibility. No reuse percentage is asserted.

## Success measures
North star (future, empirical): improvement in delayed recall/transfer per unit of practice time versus a suitable baseline, with uncertainty and cohort-level fairness checks. Proxies: factual/answer correctness, curriculum alignment, duplicate precision/recall, false-merge rate, coverage, item difficulty calibration, exposure and redundancy, cost per accepted item, reuse rate, latency and failure rate. Predefine evaluation datasets, thresholds, denominators and guardrails before testing; use held-out human-reviewed examples and prospective outcome studies where appropriate. Do not equate predicted answer probability with learning gain. Exact duplicate integrity and approved deterministic regressions must pass before release. Numeric semantic targets and performance SLOs are not frozen without baselines.

## Execution protocol
One atomic subproblem at a time; understand first principles -> requirements and decision records -> failing tests for behavior -> learner implements core -> review/refactor -> verify -> commit and report. Mentor prepares scaffolding/tests, reviews architecture/code and pushes agreed changes; learner runs local tests and owns core implementation unless explicitly delegated. Never claim tests executed without evidence. For each milestone report engine/subproblem, decisions, acceptance criteria, test evidence, commit, unresolved risks, next action. No unrelated scope expansion or changes to Memon. Scope and sequencing changes require explicit decision records, not silent drift.

## Current status
Updated 2026-12-19 by the architecture freeze (see [freeze report](architecture/integration-freeze-report.md)).

| Workstream | Head | State |
| --- | --- | --- |
| Phase 00.1 backend foundation | 014ab14 (main, tag `v0.0.1`) | Released: release closure (PR #5) merged, CI and staging passed |
| 1.1 Equivalence policy | 325adcb (PR #2) | **APPROVED** by the owner: D01–D19, OD01–OD24, all 97 pairs, frozen (sha256 `10a199a9…26ab`) |
| 1.1A Open-source feasibility | 3733010 (PR #6) | Complete; adopt/adapt/reject decisions ruled by OD17–OD24. Dependencies are added only in their milestones (1.2, 1.7) |
| Engine 01 database design | 31a0f09 + review 654982c (PR #4) + freeze reconciliation | **APPROVED** 2026-12-19 by Divyam Anand (final review, PR #7): E1-DB-001–003, 005–007, 009–012, 015–025; E1-DB-019 guarantees only (U13 at 1.9). Implementation starts at 1.8 (DG-007) |

Next action: milestone 1.2 (text normalization), starting from the `main` merge commit of the architecture freeze (PR #3). The E1-DB design is approved (PR #7); 1.8 persistence must meet its conditions (E1-DB-015, 022, 023). This charter does not replace the detailed policy.
