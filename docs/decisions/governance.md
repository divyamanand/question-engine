# Governance decisions (DG-0xx)

### DG-001 — Decision Graph lives in `docs/decisions/`

| Field | Content |
| --- | --- |
| Problem | The project had no Decision Graph. Decisions were spread across milestone records, so a reviewer could not find or trace them. |
| Decision | `docs/decisions/` is the Decision Graph. `README.md` defines the node format, ID blocks and index. Nodes are grouped by block, one file per block. |
| Why | Versioned with the code, reviewed in pull requests, and readable without extra tools. |
| Alternatives rejected | ADRs only inside each design document (decisions scattered, no single index); an external tracker (not versioned with the code). |
| Depends on | — |
| Status | APPROVED 2026-12-19 |
| Owner | Project owner, in the Engine 01 database design session |

### DG-002 — Engine 01 database design is documentation-only until master review

| Field | Content |
| --- | --- |
| Problem | The database model must be reviewed before 1.8 persistence is built with TDD, and 1.1 labels are still PROPOSED. |
| Decision | Branch `design/01-question-database` holds only design documents and Decision Graph nodes: no entities, migrations, endpoints or database changes. It is submitted as a documentation-only pull request for master architecture review. |
| Why | The design session brief, and the owner's approval of its plan. |
| Alternatives rejected | Implementing tables alongside the design (premature, because 1.1 and 1.1A are open). |
| Depends on | DG-001 |
| Status | APPROVED 2026-12-19 |
| Owner | Project owner |
