---
type: adr
id: ADR-029
title: Retroactive Finalization That Preserves the Active Story
status: accepted
date: 2026-12-23
research: []
related:
  - ADR-022
tech_debt:
  - FINALIZE-RETRO-001
---

# ADR-029 — Ретроспективная финализация с сохранением активной Story

**Статус:** `accepted`. Владелец утвердил решение 2026-12-23 (DEC-2026-0003 в `.monolith/memory/long-term/decisions.md`).
Это поправка к ADR-022. Реализация: `src/finalize/`, тесты — `src/finalize/preserve.test.ts`.

## Context

`monolith finalize` исходит из того, что финализируется активная Story. Proposal обязан объявить
`expectedCurrentStory`: либо `{"contains": …}` с id **финализируемой** Story, либо `"none"` («активной Story нет»).
Цель `active` перезаписывает оба раздела `active.md`: `## Current Story` («No active story recorded») и `## Last Finalization`.

Работа, слитая раньше и не являющаяся активной Story, финализируется задним числом. Пока открыта зонтичная BETA-020,
ни одно из двух значений не описывает действительность: `"none"` ложно, а `contains` требует чужой id. Кампания
MEMORY-RECONSTRUCTION-001 (48 Stories) поэтому `NOT_READY`.

## Decision

1. Третье значение: `"expectedCurrentStory": { "preserve": "<id активной Story>" }`.
2. Гейт `expected-state` проходит, только если структурная идентичность `## Current Story` (поле `**Story:**`, правило
   DOCSYNC-007) в точности равна этому id. Отсутствие, двусмысленность или другой id — отказ (fail closed).
3. `preserve`, равный id финализируемой Story, отклоняется при разборе proposal: активную Story так закрыть нельзя.
4. Цель `active` пишет **только** `## Last Finalization`. Раздел `## Current Story` остаётся побайтно прежним;
   «уже выполнено» определяется по `## Last Finalization`.
5. Значение `preserve` входит в digest. Смена активной Story между `plan` и `apply` делает `apply` отказом.
6. Если хотя бы одна Story кампании объявляет `preserve`, то все Stories объявляют `preserve` с одним id; иначе
   `NOT_READY`. Сохраняемая Story не может входить в кампанию. Прежнее сочетание `contains` (первая Story) и `"none"`
   (следующие) без `preserve` остаётся допустимым.
7. Capsule, `story-index.md`, execution history, гейты Evidence и Missions, Owner Approval по digest не меняются.

## Отклонённые варианты

| Вариант | Почему нет |
|---|---|
| Временно убрать BETA-020 из `active.md` и вернуть после `apply` | Это обход гейта (запрещено владельцем); документ в промежутке ложен, а прерванный `apply` оставляет его таким |
| Разрешить `"any"` | Убрано намеренно (ADR-022, DOCSYNC-003): позволяет молча заменить чужую активную Story |
| Закрыть BETA-020 ради кампании | Владелец держит её открытой; закрытие — отдельное решение о продукте |
| Записать Stories в `story-index.md` вручную | Обходит все проверки; индекс пишет только `finalize` |

## Consequences

- Реализовано отдельной Mission (MIS-0052): parser, гейт, цель `active`, кампания, тесты, `docs/reference/cli.md`,
  skill `finalize-story`.
- Прерванная кампания в реальном репозитории оставляет изменения вне `memory/working/` (`execution-history.md`,
  `HANDOFF.md`), поэтому цитируемые Evidence перестают быть `VERIFIED`. Гейт свежести не ослаблялся: восстановление —
  commit частичного состояния, новые Evidence, новый манифест и новый digest владельца.
- В digest с `preserve` входит hash всего `active.md`: любая его правка после `plan` делает digest устаревшим.
- В манифесте кампании `"none"` заменяется на `{"preserve": "BETA-020"}`, Evidence записываются заново,
  digest получается новый.
- Существующие proposals и их digest не меняются: значения `"none"` и `contains` работают по-прежнему.
