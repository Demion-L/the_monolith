---
type: adr
id: ADR-029
title: Retroactive Finalization That Preserves the Active Story
status: proposed
date: 2026-12-23
research: []
related:
  - ADR-022
tech_debt:
  - FINALIZE-RETRO-001
---

# ADR-029 — Ретроспективная финализация с сохранением активной Story

**Статус:** `proposed`. Владелец не принимал решения; код не менялся. Это предлагаемая поправка к ADR-022.

## Context

`monolith finalize` исходит из того, что финализируется активная Story. Proposal обязан объявить
`expectedCurrentStory`: либо `{"contains": …}` с id **финализируемой** Story, либо `"none"` («активной Story нет»).
Цель `active` перезаписывает оба раздела `active.md`: `## Current Story` («No active story recorded») и `## Last Finalization`.

Работа, слитая раньше и не являющаяся активной Story, финализируется задним числом. Пока открыта зонтичная BETA-020,
ни одно из двух значений не описывает действительность: `"none"` ложно, а `contains` требует чужой id. Кампания
MEMORY-RECONSTRUCTION-001 (48 Stories) поэтому `NOT_READY`.

## Decision (предлагается)

1. Третье значение: `"expectedCurrentStory": { "preserve": "<id активной Story>" }`.
2. Гейт `expected-state` проходит, только если структурная идентичность `## Current Story` (поле `**Story:**`, правило
   DOCSYNC-007) в точности равна этому id. Отсутствие, двусмысленность или другой id — отказ (fail closed).
3. `preserve`, равный id финализируемой Story, отклоняется при разборе proposal: активную Story так закрыть нельзя.
4. Цель `active` пишет **только** `## Last Finalization`. Раздел `## Current Story` остаётся побайтно прежним;
   «уже выполнено» определяется по `## Last Finalization`.
5. Значение `preserve` входит в digest. Смена активной Story между `plan` и `apply` делает `apply` отказом.
6. В кампании все Stories объявляют одно и то же ожидание; смесь `preserve`/`"none"`/разных id — `NOT_READY`.
7. Capsule, `story-index.md`, execution history, гейты Evidence и Missions, Owner Approval по digest не меняются.

## Отклонённые варианты

| Вариант | Почему нет |
|---|---|
| Временно убрать BETA-020 из `active.md` и вернуть после `apply` | Это обход гейта (запрещено владельцем); документ в промежутке ложен, а прерванный `apply` оставляет его таким |
| Разрешить `"any"` | Убрано намеренно (ADR-022, DOCSYNC-003): позволяет молча заменить чужую активную Story |
| Закрыть BETA-020 ради кампании | Владелец держит её открытой; закрытие — отдельное решение о продукте |
| Записать Stories в `story-index.md` вручную | Обходит все проверки; индекс пишет только `finalize` |

## Consequences

- Нужны изменения `src/finalize/proposal.ts`, `core.ts`, тесты (отказы из п. 2, 3, 6; неизменность `## Current Story`;
  повторный запуск после прерывания), описание в `docs/reference/` и пересборка `dist/`. Отдельная Mission после принятия ADR.
- После реализации в манифесте кампании `"none"` заменяется на `{"preserve": "BETA-020"}`, Evidence записываются заново,
  digest получается новый.
- Существующие proposals и их digest не меняются: значения `"none"` и `contains` работают по-прежнему.
