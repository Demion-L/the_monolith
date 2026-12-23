---
type: report
id: report-memory-reconstruction-001
authority: informative
---

# MEMORY-RECONSTRUCTION-001 — Campaign Finalization Plan

Mission MIS-0033, Story BETA-020. Редакция 2026-12-23, по `main` `a3e04c4` плюс эта актуализация (первая редакция: 2026-12-20).
**Это не реестр и не источник истины:** состояния фаз живут в `roadmap-index.md`, финализированные Stories только в `story-index.md`.
**Ничего не финализировано; `campaign apply` не запускался.**

## 1. Состояние

| Что | Значение |
|---|---|
| Stories в кампании | 48 (состав не изменился) |
| Финализировано сейчас | 5 (`story-index.md`, все в Phase 1) |
| Ожидание | все 48: `{"preserve": "BETA-020"}` (ADR-029, `accepted`, DEC-2026-0003) |
| Манифест | `memory-reconstruction-001-campaign.manifest.json`: дата записи 2026-12-23; integrity EVD-0359, 0360, 0362, 0364, 0365; governance EVD-0361 |
| Digest | в файле не записан: он привязан к HEAD. Показывает `monolith finalize campaign plan` |
| Нужное решение владельца | приёмка матрицы, затем digest |

## 2. Порядок выполнения

1. Владелец принимает группы матрицы (раздел 3). Непринятые Stories удаляются из `stories` и `covers` манифеста; тогда
   Evidence и digest получаются заново.
2. В этом worktree: `monolith finalize campaign plan --manifest .monolith/reports/memory-reconstruction-001-campaign.manifest.json`.
3. Владелец читает план и утверждает именно этот digest.
4. Только после этого `campaign apply --approve <digest>`. До этого не коммитить и не менять `active.md`.
5. Если `apply` прерван: commit частичного состояния, новые Evidence, манифест с новыми id, `plan`, новое утверждение.
6. `governance check`, `handover check`, проверка графа в Mission Control, commit, push. BETA-020 не финализируется.

## 3. Компактная матрица приёмки

**Что означает приёмка здесь:** владелец соглашается записать Story как завершённую в `story-index.md`. Отдельного
приёмочного теста у большинства Stories нет. Проектные проверки манифеста подтверждают состояние HEAD, а не каждую Story.

| Группа | Stories | Кол-во | MERGED | VERIFIED (по самой Story) | OWNER-ACCEPTED | FINALIZED | Решение |
|---|---|---|---|---|---|---|---|
| A. Есть функциональная приёмка | SELF-AWARENESS-001, 002 | 2 | да | нет записей | да, функционально | нет | ☐ |
| B. Принят только дизайн, есть проверки | TRANSPORT-ACCEPT-001 | 1 | да | были, сейчас STALE; EVD-0035 FAILED | только дизайн | нет | ☐ |
| C. Есть свои проверки, приёмки нет | ACCOUNT-001, AGENT-COMM-001A, 001B, SPEC-001A | 4 | да | были, сейчас STALE; EVD-0087 FAILED | нет | нет | ☐ |
| D2. Phase 2, только MERGED | KNOWLEDGE-001, 002, 003, ERG-001A, KA-001 | 5 | да | нет | нет | нет | ☐ |
| D3. Phase 3, только MERGED | SEC-001A, 002, 001B.1, 001B.2, 001B.1-R, LOCK-FIX-002 | 6 | да | нет | нет | нет | ☐ |
| D5. Phase 5, только MERGED | DISCOVERY-001B-1, 001B-2, 001B-2D, 001B-3, 001C, 001C-G | 6 | да | нет | нет | нет | ☐ |
| D6. Phase 6, только MERGED | UI-001A, 001B.1, 001B.2, 001B.3, UI-002B…002F, UI-003A, 003D | 11 | да | нет | нет | нет | ☐ |
| D7. Phase 7, только MERGED | GOV-EVOLUTION-BETA2 | 1 | да | нет | нет | нет | ☐ |
| D8. Phase 8, только MERGED | DOCSYNC-001, FIN-001, 002, 003, DOGFOOD-005 | 5 | да | нет | нет | нет | ☐ |
| D9. Phase 9, только MERGED | MONOLITH-SELF-001 | 1 | да | нет | нет | нет | ☐ |
| D11. Phase 11, только MERGED | RELEASE-001, DIST-002, BRAND-001, DX-UPDATE-001, CLI-UX-001, BETA-001 | 6 | да | нет | нет | нет | ☐ |
| **Итого** | | **48** | 48 | 6 имели записи, сейчас STALE | 2 функционально, 1 только дизайн | 0 | |

### Приложение: ссылки по каждой Story

Правило включения: идентификатор уже существует в git, ADR, Mission или документе; коммиты достижимы из `main` (все 74 ссылки проверены
2026-12-23); нет открытого решения о самом элементе; не эксперимент только с REPORTED; нет коллизии с id Idea Store.

- **MERGED** не означает приёмку.
- **VERIFIED** здесь относится только к самой Story и к моменту записи. Проектные проверки на HEAD (манифест) не являются приёмочным тестом Story.
- **OWNER-ACCEPTED** только там, где это записано в документе. Принятый ADR — это решение о дизайне, а не приёмка реализации.
- **FINALIZED** — только после `finalize apply`.

| № | Story | Фаза | MERGED | VERIFIED (по самой Story) | OWNER-ACCEPTED | FINALIZED | Решение владельца |
| -- | -- | -- | -- | -- | -- | -- | -- |
| 1 | SELF-AWARENESS-001 | 2 | 2026-10-27 (`8ea1ad2`, `fe6661a`) | — | ДА, функционально (roadmap/HANDOFF `49ac866`, дата не записана) | нет | ☐ |
| 2 | SELF-AWARENESS-002 | 2 | 2026-10-27 (`e21905d`, `cc822cf`) | — | ДА, функционально (roadmap/HANDOFF `49ac866`, дата не записана) | нет | ☐ |
| 3 | ACCOUNT-001 | 8 | 2026-11-20 (`63e3b42`, `cfeee2d`) | EVD-0001…0006 тогда; сейчас STALE | нет | нет | ☐ |
| 4 | AGENT-COMM-001A | 9 | 2026-12-09 (`6331827`, `87e98c2`) | EVD-0027…0029 тогда; сейчас STALE | нет | нет | ☐ |
| 5 | AGENT-COMM-001B | 9 | 2026-12-15 (`36cf4f0`, `920564c`, `eca8252`, `cf87831`) | EVD-0083…0087 (0087 FAILED, kept), сейчас STALE | нет | нет | ☐ |
| 6 | TRANSPORT-ACCEPT-001 | 9 | 2026-12-14 (`a358024`, `f3a8ad1`, `cf0f087`) | EVD-0033/34/36…39 тогда; сейчас STALE; 0035 FAILED | только дизайн (Option B, tech-debt.md) | нет | ☐ |
| 7 | KNOWLEDGE-001 | 2 | 2026-10-28 (`75f15ce`) | — | нет | нет | ☐ |
| 8 | KNOWLEDGE-002 | 2 | 2026-10-28 (`6aa5fdf`) | — | нет | нет | ☐ |
| 9 | ERG-001A | 2 | 2026-10-28 (`08a2f98`) | — | нет | нет | ☐ |
| 10 | KNOWLEDGE-003 | 2 | 2026-10-29 (`98e8ca7`) | — | нет (принят только ADR) | нет | ☐ |
| 11 | KA-001 | 2 | 2026-11-11 (`8f55f69`, `9fe2bbb`, `63decc3`, `f25f23d`) | — | нет (принят только ADR) | нет | ☐ |
| 12 | SEC-001A | 3 | 2026-10-22 (`33bc29c`, `fcd6481`) | — | нет (принят только ADR) | нет | ☐ |
| 13 | SEC-002 | 3 | 2026-10-22 (`a83ba60`, `aa79bbf`) | — | нет (принят только ADR) | нет | ☐ |
| 14 | SEC-001B.1 | 3 | 2026-10-22…2026-10-23 (`f883ff3`, `d006562`) | — | нет | нет | ☐ |
| 15 | SEC-001B.2 | 3 | 2026-10-23 (`4bc7b9d`) | — | нет (принят только ADR) | нет | ☐ |
| 16 | SEC-001B.1-R | 3 | 2026-10-23 (`5785337`, `c3a428b`) | — | нет (принят только ADR) | нет | ☐ |
| 17 | LOCK-FIX-002 | 3 | 2026-10-28 (`da885f3`, `77b6890`, `2529964`) | — | нет | нет | ☐ |
| 18 | DISCOVERY-001B-1 | 5 | 2026-10-31 (`99ed44c`) | — | нет (принят только ADR) | нет | ☐ |
| 19 | DISCOVERY-001B-2 | 5 | 2026-10-31 (`2857a25`) | — | нет (принят только ADR) | нет | ☐ |
| 20 | DISCOVERY-001B-2D | 5 | 2026-11-01 (`c04dff3`) | — | нет (принят только ADR) | нет | ☐ |
| 21 | DISCOVERY-001B-3 | 5 | 2026-11-01 (`a4a41b8`) | — | нет (принят только ADR) | нет | ☐ |
| 22 | DISCOVERY-001C | 5 | 2026-11-01 (`0905d3d`) | — | нет (принят только ADR) | нет | ☐ |
| 23 | DISCOVERY-001C-G | 5 | 2026-11-01 (`9d67855`) | — | нет (принят только ADR) | нет | ☐ |
| 24 | SPEC-001A | 5 | 2026-12-08…2026-12-09 (`5541c12`, `ce92f02`, `394204d`) | EVD-0007…0014 (re-registered 0019…0026) тогда; сейчас STALE | нет | нет | ☐ |
| 25 | UI-001A | 6 | 2026-10-23 (`da612a4`) | — | нет (принят только ADR) | нет | ☐ |
| 26 | UI-001B.1 | 6 | 2026-10-23 (`c99fa70`) | — | нет (принят только ADR) | нет | ☐ |
| 27 | UI-001B.2 | 6 | 2026-10-23 (`34eb93d`) | — | нет (принят только ADR) | нет | ☐ |
| 28 | UI-001B.3 | 6 | 2026-10-26 (`a7c81a5`) | — | нет (принят только ADR) | нет | ☐ |
| 29 | UI-002B | 6 | 2026-10-27 (`56082ac`) | — | нет | нет | ☐ |
| 30 | UI-002C | 6 | 2026-10-27 (`4c3e041`) | — | нет | нет | ☐ |
| 31 | UI-002D | 6 | 2026-10-27 (`7f3e718`) | — | нет | нет | ☐ |
| 32 | UI-002E | 6 | 2026-10-27 (`571c66a`) | — | нет | нет | ☐ |
| 33 | UI-002F | 6 | 2026-10-27 (`306edb6`) | — | нет | нет | ☐ |
| 34 | UI-003A | 6 | 2026-11-04 (`174b41b`) | — | нет | нет | ☐ |
| 35 | UI-003D | 6 | 2026-11-04 (`c468e56`) | — | нет | нет | ☐ |
| 36 | GOV-EVOLUTION-BETA2 | 7 | 2026-11-20 (`3cddd2d`, `0d10251`, `183d9d7`, `5f37730`) | — | нет | нет | ☐ |
| 37 | DOCSYNC-001 | 8 | 2026-11-03 (`f528c2e`) | — | нет (принят только ADR) | нет | ☐ |
| 38 | FIN-001 | 8 | 2026-11-11 (`cfebeb3`) | — | нет (принят только ADR) | нет | ☐ |
| 39 | FIN-002 | 8 | 2026-11-11 (`1e1c5e5`) | — | нет (принят только ADR) | нет | ☐ |
| 40 | FIN-003 | 8 | 2026-11-21 (`d6f5024`) | — | нет (принят только ADR) | нет | ☐ |
| 41 | DOGFOOD-005 | 8 | 2026-11-04 (`b4cba9d`) | — | нет | нет | ☐ |
| 42 | MONOLITH-SELF-001 | 9 | 2026-12-14 (`85e3f2f`, `3df630f`) | — | нет | нет | ☐ |
| 43 | RELEASE-001 | 11 | 2026-10-29 (`47e44f0`) | — | нет | нет | ☐ |
| 44 | DIST-002 | 11 | 2026-10-29 (`fb0ef14`) | — | нет | нет | ☐ |
| 45 | BRAND-001 | 11 | 2026-10-29 (`e3066af`) | — | нет | нет | ☐ |
| 46 | DX-UPDATE-001 | 11 | 2026-11-01 (`462caf5`) | — | нет | нет | ☐ |
| 47 | CLI-UX-001 | 11 | 2026-11-11 (`077bc36`) | — | нет | нет | ☐ |
| 48 | BETA-001 | 11 | 2026-11-16 (`2ae5568`) | — | нет | нет | ☐ |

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

Записи о приёмке Handover и Galaxy View сделаны агентом в истории Missions со слов владельца; отдельной записи в `decisions.md` нет.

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
| Technical Debt | FINALIZE-RETRO-001 решён; открыты FINALIZE-ROLLFORWARD-001, HANDOVER-DUP-001 |
| Релиз | публичная версия 0.2.0-beta.7; DEC-2026-0002 всё ещё только в `827a31c` (MIS-0020); `package.json` — 0.2.0-beta.6 |

## 7. Mission Control и Galaxy View

Проверено 2026-12-23 на `5f37bb8` (после ADR-029 не повторялось, UI не менялся) в Chrome, на данных этого worktree (не тестовых), скин Cosmic Glass; ошибок консоли нет.

- Overview: фаза 11, 5 записей Story Index, 3 активные Missions.
- Execution Graph: 11 фаз спиралью, 5 Stories у P1, P11 отмечена CURRENT, P8 — complete.
- BETA-020 показана отдельным узлом: «current story per active.md, not completed», без фазы и без связи. Это верно.
- Roadmap: цели фаз видны; таблицы работ фаз не отображаются, поэтому «merged, не финализировано» в UI не видно.
- Handover: REVIEW WITH ISSUES, данные соответствуют CLI.
- Замечания для владельца UI (дизайн не менялся): счётчик «0 not linked» не учитывает несвязанный узел BETA-020; `handover check` дважды считает Stories 1.1 и 1.3 (HANDOVER-DUP-001).
- После кампании в графе появятся 48 Stories у своих фаз. Это прогноз: такое состояние не отображалось и не выдаётся за существующее.

## 8. Приёмка механизма

Одноразовый клон, настоящие `plan` и `apply` по этим 48 Stories при открытой BETA-020: все проверки прошли, включая
`SIGKILL` во время `apply` и восстановление. Evidence в клоне были проверочными. В реальном репозитории `apply` не
запускался, в `story-index.md` ничего не добавлено.
