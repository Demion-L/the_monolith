---
type: meta
id: docs-index
authority: authoritative
---

# MONOLITH Knowledge Base

Navigation index for MONOLITH's own architecture documentation.

This directory is the project's long-term knowledge base.
It is separate from the operational template (`templates/`), which is what instances deploy.

**2026-10-21:** The `research/` and `vision/` layers below, and `webway:ADR-004`, `webway:ADR-005`, `webway:ADR-006`,
described Webway's cognitive-architecture research program rather than
MONOLITH's own toolkit, and were physically moved to
[the Webway repository](https://github.com/Demion-L/webway). See
`MIGRATION_REPORT.md` for the original (2026-06-28) reorganization and
`adr/README.md` for the move. This directory currently has no `research/`
or `vision/` layer of its own — add them back if MONOLITH's own toolkit
ever needs them.

---

## Structure

```
docs/
├── README.md                        — this file
├── DOCUMENTATION_PRINCIPLES.md      — rules governing this knowledge base
├── MIGRATION_REPORT.md              — 2026-06-28 docs/ reorganization record
├── webway-v0.md                     — historical pointer to Webway (extracted)
│
├── adr/                             — architectural decision records
│   ├── README.md                    — the ADR index (canonical)
│   ├── ADR-002-cognitive-core-foundation.md — accepted (execution and integration; semantics are Webway's)
│   ├── ADR-003-engineering-gate-foundation.md — accepted
│   ├── ADR-007-explicit-identity-resolution.md   (superseded by ADR-020)
│   ├── ADR-008-coordinatorium-tactical-mission-lifecycle.md
│   ├── ADR-009-monolith-root-containment.md — accepted (SEC-001A)
│   ├── ADR-010-mission-control-ui.md        — accepted (not implemented)
│   └── ADR-020-canonical-knowledge-identity.md — accepted (ERG identity; supersedes ADR-007)
│
├── architecture/                    — current system description
│   ├── README.md
│   └── toolkit-pipeline.md
│
├── guides/                          — user guides: installation & upgrade, quick start, Claude Code, MCP setup
│
├── reference/                       — user-facing reference (CLI, UI, security, API, development)
│   ├── cli.md
│   ├── mission-control.md
│   ├── security-and-limitations.md
│   ├── write-scope-api.md
│   └── development.md
│
└── release/                         — release preparation (not architecture)
    ├── alpha-installation.md        — verified install/CLI commands for 0.1.0-alpha.0 (DIST-002)
    ├── 0.2.0.md                     — current release notes and known limitations
    ├── 0.2.0-acceptance.md          — final acceptance checklist and results
    ├── 0.2.0-beta.7.md              — notes of the unpublished beta.7 candidate
    ├── 0.2.0-beta.7-acceptance.md   — its acceptance record
    ├── 0.2.0-beta.6.md              — notes of the unpublished beta.6 stage
    └── devhunt-launch-kit.md        — draft launch materials (not published)
```

---

## Navigation by Question

| Question                                         | Go to                                                    |
| ------------------------------------------------ | -------------------------------------------------------- |
| Why does this project exist?                     | `../MANIFESTO.md`                                        |
| Why was this design choice made?                 | `adr/`                                                   |
| What does the system look like today?            | `architecture/`                                          |
| How do I use the CLI / Mission Control?          | `reference/cli.md`, `reference/mission-control.md`       |
| What are the security limits?                    | `reference/security-and-limitations.md`                  |
| What do these terms mean?                        | `../AGENTS.md` (Glossary)                                |
| What was Webway, and why isn't it here anymore?  | `webway-v0.md`, `adr/README.md`                          |

---

## Где хранятся знания / Knowledge Navigation

| Looking for                | Go to                                                                                   |
| -------------------------- | --------------------------------------------------------------------------------------- |
| Hypotheses (MONOLITH)      | [`hypotheses.md`](../.monolith/memory/long-term/hypotheses.md)                          |
| Architectural decisions    | [`adr/README.md`](adr/README.md) (the only ADR index)                                     |
| Technical debt             | [`tech-debt.md`](../.monolith/memory/long-term/tech-debt.md)                            |
| Errors and lessons         | [`memory/errors/`](../.monolith/memory/errors/README.md), [`learning/`](../.monolith/learning/INDEX.md) |
| Working state              | [`active.md`](../.monolith/memory/working/active.md), [`story-index.md`](../.monolith/memory/working/story-index.md) |
| Webway hypotheses, research | [Webway repository](https://github.com/Demion-L/webway) (`docs/hypotheses.md`, `docs/research/`) — not stored in MONOLITH |
| Map of authoritative sources | [`semantic-map.md`](../.monolith/context/maps/semantic-map.md)                        |

Where a new piece of knowledge is saved: [`routing-map.md`](../.monolith/context/maps/routing-map.md), Table 8.

---

## Knowledge Flow

ADRs decide → Architecture reflects.

See `DOCUMENTATION_PRINCIPLES.md` for the full hierarchy and cross-reference rules.
