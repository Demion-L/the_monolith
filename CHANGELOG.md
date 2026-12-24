# Changelog

Short history of the npm package `@latysh-development/monolith`. Details, evidence levels and known limitations are in the
linked release notes. Releases are published under `latest`; MONOLITH is still `0.x`.

## 0.2.0 — The Hyper Release

Stable release of the `0.2` line; changes since the published `0.2.0-beta.5`.

- OpenAI Codex integration and Mission continuity between Claude Code and Codex.
- Mission Control redesign: Project Overview, Handover dashboard, galaxy Execution Graph, phone layout, three themes.
- Retroactive campaign finalization that keeps the active Story (ADR-029).
- State lock recovery after a crash or reboot (`monolith state lock`, ADR-028); Managed Execution classifier hardened.
- Fixed: retention could prune the parent of an active Durable State task when two pruners ran at once.
- Fixed: a state write could fail with a false "unsafe lock" error under contention; a live lock owner could be taken for
  dead across Linux time namespaces; a lock that could not be released is now reported (ADR-028 amendment).
- Fixed: the version is read from `package.json`.
- [Release notes](./docs/release/0.2.0.md)

## 0.2.0-beta.7 — release candidate, never published

Promoted to 0.2.0. [Notes](./docs/release/0.2.0-beta.7.md)

## 0.2.0-beta.6 — tagged, never published

Development stage; its changes are part of 0.2.0. [Notes](./docs/release/0.2.0-beta.6.md)

## Earlier

- [0.2.0-beta.5](./docs/release/0.2.0-beta.5.md) — published
- [0.2.0-beta.4](./docs/release/0.2.0-beta.4.md) — published
- [0.2.0-beta.3](./docs/release/0.2.0-beta.3.md) — tagged, never published
- [0.2.0-beta.2](./docs/release/0.2.0-beta.2.md) — published
- [0.2.0-beta.1](./docs/release/0.2.0-beta.1.md)
- [0.1.0-alpha.4](./docs/release/0.1.0-alpha.4.md), [0.1.0-alpha.3](./docs/release/0.1.0-alpha.3.md)
