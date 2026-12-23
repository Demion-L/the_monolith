---
type: report
id: report-memory-reconstruction-001
authority: informative
---

# MEMORY-RECONSTRUCTION-001 — Campaign Finalization Plan

> **Обновление 2026-12-23:** владелец утвердил digest (DEC-2026-0006), 36 Stories финализированы; `story-index.md` содержит 41 Story. Текст ниже описывает состояние до применения.

Mission MIS-0033, Story BETA-020. Редакция 2026-12-23, по `main` `a3e04c4` плюс эта актуализация (первая редакция: 2026-12-20).
**Это не реестр и не источник истины:** состояния фаз живут в `roadmap-index.md`, финализированные Stories только в `story-index.md`.
**Ничего не финализировано; `campaign apply` не запускался.**

## 1. Состояние

| Что | Значение |
|---|---|
| Рассмотрено | 48 Stories: 14 READY, 22 с ограничениями, 1 NOT READY, 11 UNKNOWN |
| Stories в кампании | **36** (READY и с ограничениями) |
| Не включены | DISCOVERY-001C (NOT READY); KNOWLEDGE-001, 002, DISCOVERY-001C-G, UI-002B, 002C, 002D, 002E, 002F, 003A, 003D, BRAND-001 (UNKNOWN) |
| Финализировано сейчас | 5 (`story-index.md`, все в Phase 1) |
| Ожидание | `{"preserve": "BETA-020"}` |
| Манифест | `memory-reconstruction-001-campaign.manifest.json`: проектные Evidence EVD-0366…0372 (без 0370), групповые EVD-0373…0382 |
| Digest | в файле не записан: он привязан к HEAD; показывает `campaign plan` |

## 2. Порядок выполнения

1. Владелец читает матрицу и принимает 36 Stories или сужает список. Изменение списка требует нового digest.
2. В этом worktree: `monolith finalize campaign plan --manifest .monolith/reports/memory-reconstruction-001-campaign.manifest.json`.
3. Владелец утверждает именно этот digest; только после этого `campaign apply --approve <digest>`. До этого не коммитить и не менять `active.md`.
4. Если `apply` прерван: commit частичного состояния, новые Evidence, манифест, `plan`, новое утверждение.
5. `governance check`, `handover check`, проверка графа в Mission Control, commit, push. BETA-020 не финализируется.

## 3. Матрица приёмки

[memory-reconstruction-001-acceptance.md](memory-reconstruction-001-acceptance.md): для каждой Story статус, основание,
коммиты, тесты, ограничения. В capsule Stories «с ограничениями» эти ограничения записываются в Key Decisions.

## 4. Конфликт с активной BETA-020 — решён

[ADR-029](../../docs/adr/ADR-029-retroactive-finalization-preserves-active-story.md) принят и реализован (MIS-0052, `a3e04c4`):
гейт требует, чтобы активной была именно BETA-020, `## Current Story` остаётся побайтно прежним, пишется только
`## Last Finalization`. Приёмка на одноразовом клоне: [adr-029-acceptance.md](adr-029-acceptance.md).

## 5. Вне кампании

### 5.1 Сделано после 2026-12-20

Всё связано с зонтичной BETA-020, собственных Story id нет, поэтому в кампанию не входит.

| Работа | MERGED | VERIFIED | OWNER-ACCEPTED | FINALIZED |
|---|---|---|---|---|
| Handover Dashboard v1/v2 (MIS-0036) | да | тогда; сейчас STALE | да (запись в checkpoint MIS-0036) | нет |
| Galaxy View (MIS-0034, 0035, 0044) | да | тогда; сейчас STALE | да (запись в summary MIS-0044) | нет |
| Managed Execution reliability (MIS-0041…0043) | да | тогда; сейчас STALE | только контракт lock v3 (ADR-028, DEC-2026-0001) | нет |
| Retroactive finalization, ADR-029 (MIS-0052) | да | EVD-0351…0358, на `a3e04c4` | только дизайн (DEC-2026-0003) | нет |
| DURABLE-PIN-RACE-001 | да | регрессионный тест; сейчас проектный прогон | нет | нет |
| Подготовка релиза (MIS-0020) | частично: DEC-2026-0002 только в локальном `827a31c` | — | решение о версии beta.7 | нет |

Визуальная приёмка Handover и Galaxy View записана в `decisions.md` как DEC-2026-0004 (MIS-0036-CKPT-0008, MIS-0044).

### 5.2 Прочее, намеренно не включённое

| Work | Phase | Why not (documented) |
|---|---|---|
| SEC-001B.3 (TOCTOU) | 3 | Not implemented; ADR-013 `proposed`. |
| DURABLE-001, DURABLE-FIX-002/003, FIX-004* | 4 | ADR-017 `proposed`; "implemented yes, merged yes, accepted no"; overall security acceptance not recorded. |
| DURABLE-SEC-001…007I | 4 | Owner closure record exists for Criterion 23 only; the series has no single existing Story id (owner must group or name it). |
| IDEA-001A…F, IDEA-002A/B (Idea Store) | 2 | Ids collide with Idea Store ids IDEA-001/002; owner must decide naming. |
| STATE-001, MEM-001, DOCINT-001, SPEC-001, CONTEXT-001B | 2, 5 | Planned/backlog, not built. |
| UI-000 | 6 | Documentation-only (ADR-010 `accepted`); owner may finalize as a docs Story. |
| Campaign finalization (MIS-0016) | 8 | No Story id; Mission has no story link. |
| Shared Agent Transport PoC (MIS-0005), Safe Agent Bridge (MIS-0008/0011), Project Observer MCP + TODO (MIS-0009) | 9 | No Story ids; MIS-0008 has no story link, the others link BETA-020; experimental. |
| AGENT-COMM-001D | 9 | PoC; Evidence REPORTED only (EVD-0044…0048); verdict PARTIALLY_FEASIBLE; not merged. |
| ADR-025 / ADR-026 Review Gate | 9 | ADRs `proposed`. |
| PARALLEL-001 | 10 | Research Mission, "not a Story completion"; ADR-027 `proposed`. |
| Codex host (MIS-0018), Qwen/Kiro (MIS-0021) | 10 | No Story ids; Missions link BETA-020; real-agent verification missing or REPORTED only. |
| Project Overview redesign, Semantic Zoom, UI-004, UI-006, Roadmap Navigator | 6 | Under the open umbrella BETA-020 |
| Managed Execution (MIS-0003), Mission continuity (MIS-0010/0014), IDEA-006 | 7 | No Story id |
| Releases (Alpha, Beta 1…7) | 11 | Release engineering under BETA-020; nothing after beta.5 is published |
| BETA-020 | 6–11 | Open umbrella Story; not to be finalized |

## 6. Согласованность документов (2026-12-23, `a3e04c4`)

| Объект | Результат |
|---|---|
| Roadmap | 11 фаз; добавлена строка ADR-029 в Phase 8 |
| Story Index / Capsules | 5 записей и 5 capsules, совпадают; не менялись; пересечения с 48 Stories нет |
| Active Story | BETA-020, согласована в `active.md`, roadmap, HANDOFF |
| Missions | 53: 4 в работе (MIS-0033; MIS-0020, 0031, 0051 чужие, не трогались), 35 completed, 14 cancelled |
| Evidence | старые записи STALE, 21 FAILED сохранены как история |
| ADR | ADR-029 `accepted`; `proposed`: 013, 016, 017, 025, 026, 027; `ADR-017-followups.md` без frontmatter |
| HANDOFF, active.md | обновлены |
| Technical Debt | FINALIZE-RETRO-001 решён; открыты FINALIZE-ROLLFORWARD-001, HANDOVER-DUP-001, DISCOVERY-PUBLISH-001 |
| Релиз | публичная версия 0.2.0-beta.7; DEC-2026-0002 всё ещё только в `827a31c` (MIS-0020); `package.json` — 0.2.0-beta.6 |

## 7. Mission Control и Galaxy View

Проверено 2026-12-23 на `5f37bb8` (после ADR-029 не повторялось, UI не менялся) в Chrome, на данных этого worktree (не тестовых), скин Cosmic Glass; ошибок консоли нет.

- Overview: фаза 11, 5 записей Story Index, 3 активные Missions.
- Execution Graph: 11 фаз спиралью, 5 Stories у P1, P11 отмечена CURRENT, P8 — complete.
- BETA-020 показана отдельным узлом: «current story per active.md, not completed», без фазы и без связи. Это верно.
- Roadmap: цели фаз видны; таблицы работ фаз не отображаются, поэтому «merged, не финализировано» в UI не видно.
- Handover: REVIEW WITH ISSUES, данные соответствуют CLI.
- Замечания для владельца UI (дизайн не менялся): счётчик «0 not linked» не учитывает несвязанный узел BETA-020; `handover check` дважды считает Stories 1.1 и 1.3 (HANDOVER-DUP-001).
- После кампании в графе появятся 36 Stories у своих фаз. Это прогноз: такое состояние не отображалось и не выдаётся за существующее.

## 8. Приёмка механизма

Одноразовый клон, настоящие `plan` и `apply` по 48 Stories при открытой BETA-020: все проверки прошли, включая
`SIGKILL` во время `apply` и восстановление. Evidence в клоне были проверочными. В реальном репозитории `apply` не
запускался, в `story-index.md` ничего не добавлено.
