---
type: report
id: report-memory-reconstruction-001-acceptance
authority: informative
---

# MEMORY-RECONSTRUCTION-001 — матрица ретроспективной приёмки (48 Stories)

> **Обновление 2026-12-23:** владелец принял 14 + 22 Stories (DEC-2026-0006), кампания на 36 применена; остальные 12 не финализированы. Текст ниже — матрица в том виде, в каком она была представлена.

Mission MIS-0033, 2026-12-23. **Это рекомендация, а не приёмка:** владелец не принимал ни одну Story этой матрицей.

| Категория | Значение | Кол-во |
|---|---|---|
| READY FOR OWNER ACCEPTANCE (READY) | есть записанный контракт, реализация на месте, его тесты или проверка проходят, открытых ограничений в его границах нет | 14 |
| ACCEPTED WITH DOCUMENTED LIMITATIONS (LIMITATIONS) | то же, но есть записанные ограничения; «ACCEPTED» — только предложение принять с ними | 22 |
| NOT READY | записанный объём не выполнен | 1 |
| UNKNOWN | сверять не с чем: нет спецификации, критериев или проверяемого результата | 11 |

Отдельные критерии приёмки у большинства Stories не записывались; они не придумывались задним числом. «Описание в коммите» —
самый слабый вид контракта. Тесты каждой Story прогнаны на HEAD по группам (команды и EVD — в конце). Для Security и
SELF-AWARENESS дополнительно прогнаны тесты редакции на момент слияния (временный клон, не Evidence).

## Cognitive Core & Knowledge

| Story | Статус | Основание | Коммиты | Тесты | Ограничения и долг |
|---|---|---|---|---|---|
| KNOWLEDGE-001 | UNKNOWN | спецификация и критерии не записаны; артефакт есть (Table 8 в `routing-map.md`) | `75f15ce` | нет | тестов нет |
| KNOWLEDGE-002 | UNKNOWN | спецификация и критерии не записаны | `6aa5fdf` | `init.test.ts` | документная работа; проверить можно только чтением |
| KNOWLEDGE-003 | LIMITATIONS | [ADR-020](../../docs/adr/ADR-020-canonical-knowledge-identity.md) | `98e8ca7` | `init.test.ts`, `scaffold-safe.test.ts` | по ADR-020 «Not decided here»: production namespace, 28 MISSING, 59 конфликтов, YAML-парсер |
| ERG-001A | LIMITATIONS | [ADR-007](../../docs/adr/ADR-007-explicit-identity-resolution.md) (superseded) | `08a2f98` | `graph.test.ts`, `scriptorium.test.ts` | решение заменено ADR-020; два исходных файла позже удалены: принимается как история |
| KA-001 | LIMITATIONS | [ADR-023](../../docs/adr/ADR-023-independent-knowledge-attribution.md) | `8f55f69`, `9fe2bbb`, `63decc3`, `f25f23d` | `ka001.test.ts`, `fin001.test.ts` | не-ASCII имена файлов не сопоставляются (fail closed); регистрирующий коммит остаётся обычной активностью |

## Security

| Story | Статус | Основание | Коммиты | Тесты | Ограничения и долг |
|---|---|---|---|---|---|
| SEC-001A | LIMITATIONS | [ADR-009](../../docs/adr/ADR-009-monolith-root-containment.md); критерии SEC-001 в `tech-debt.md`. Проверено вживую: `..` в `monolithRoot` отклоняется `brief`, `mission`, `validate`, снаружи ничего не изменено; дублирующих reader нет | `33bc29c`, `fcd6481` | `root.test.ts` | TOCTOU (SEC-001B.3) открыт; критерий «`brief` помечает вывод INCOMPLETE» выполнен иначе: команда завершается ошибкой `ROOT_TRAVERSAL`; статус SEC-001 в `tech-debt.md` устарел (OPEN) |
| SEC-002 | LIMITATIONS | [ADR-011](../../docs/adr/ADR-011-static-validate.md) | `a83ba60`, `aa79bbf` | `validate.test.ts` | TOCTOU открыт; нечитаемый каталог внутри instance роняет обход |
| SEC-001B.1 | LIMITATIONS | описание в коммите; контракт расширен [ADR-014](../../docs/adr/ADR-014-unified-safe-read.md) | `f883ff3`, `d006562` | `checkpoint.test.ts`, `lock.test.ts`, `safe-reads.test.ts` +1 | TOCTOU открыт (SEC-001B.3) |
| SEC-001B.2 | LIMITATIONS | [ADR-012](../../docs/adr/ADR-012-safe-writes.md) | `4bc7b9d` | `checkpoint.test.ts`, `cli-write.test.ts`, `lock-safe-create.test.ts` +11 | гарантии только POSIX (FS-PLAT-001); SEC-001B.3 и FS-CLEAN-001 открыты |
| SEC-001B.1-R | LIMITATIONS | [ADR-014](../../docs/adr/ADR-014-unified-safe-read.md): записано независимое ревью APPROVED WITH NOTES (отчёта нет в репозитории) | `5785337`, `c3a428b` | `active-md-diagnostics.test.ts`, `checkpoint.test.ts`, `lock-release.test.ts` +10 | LOCK-RELEASE-001, BRIEF-DOCDIR-001; TM-B не переутверждён, TM-C не поддерживается |
| LOCK-FIX-002 | LIMITATIONS | описание в коммите; контракт lock теперь [ADR-028](../../docs/adr/ADR-028-lock-v3-recovery.md) | `da885f3`, `77b6890`, `2529964` | `lock-fix-001.test.ts`, `lock-options.test.ts`, `lock-release.test.ts` +3 | LOCK-RESIDUAL-001 (F-3, F-4, claim после второй аварии, M2 частично); **G-LOCK не пройден**; часть поведения заменена lock v3 |

## Discovery & Context

| Story | Статус | Основание | Коммиты | Тесты | Ограничения и долг |
|---|---|---|---|---|---|
| SELF-AWARENESS-001 | LIMITATIONS | ранее функционально принята (`49ac866`); 28 из 29 тестов принятой редакции проходят на HEAD | `8ea1ad2`, `fe6661a` | `freshness.test.ts` | намеренное изменение после приёмки (`9e78d8f`): нежирный id в тексте больше не считается заявлением об активной Story; это смягчение STATE-DRIFT-001, не решение |
| SELF-AWARENESS-002 | READY | ранее функционально принята (`49ac866`); все 17 тестов принятой редакции проходят на HEAD | `e21905d`, `cc822cf` | `reconcile.test.ts` | отчёт ничего не применяет сам |
| DISCOVERY-001B-1 | LIMITATIONS | [ADR-021](../../docs/adr/ADR-021-project-discovery-native-first-evidence-driven.md), Implementation Boundaries | `99ed44c` | `traverse.test.ts` | библиотека без команды CLI |
| DISCOVERY-001B-2 | LIMITATIONS | [ADR-021](../../docs/adr/ADR-021-project-discovery-native-first-evidence-driven.md); статус реализации в `docs/adr/README.md` | `2857a25` | `facts.test.ts` | анализатор документации отложен владельцем в 001B-2D; без CLI |
| DISCOVERY-001B-2D | LIMITATIONS | [ADR-021](../../docs/adr/ADR-021-project-discovery-native-first-evidence-driven.md) («documentation analyzers») | `c04dff3` | `docs.test.ts` | README ADR всё ещё называет её DEFERRED; без CLI |
| DISCOVERY-001B-3 | LIMITATIONS | [ADR-021](../../docs/adr/ADR-021-project-discovery-native-first-evidence-driven.md); README ADR: «project map proposal generation» | `a4a41b8` | `render.test.ts` | без CLI |
| DISCOVERY-001C | **NOT READY** | [ADR-021](../../docs/adr/ADR-021-project-discovery-native-first-evidence-driven.md) отводит 001C «proposal rendering and create-only publication» | `0905d3d` | `compose.test.ts` | **публикации в `src/discovery/` нет**, решения об отсрочке не найдено; поставлен только composer. `monolith discover` (001D) тоже нет |
| DISCOVERY-001C-G | UNKNOWN | спецификация не записана (только заголовок merge) | `9d67855` | `orchestrate.test.ts` | тесты проходят, но сверять не с чем |
| SPEC-001A | READY | [project-discovery.md](../../docs/reference/project-discovery.md) | `5541c12`, `ce92f02`, `394204d` | `scaffold-safe.test.ts`, `spec.test.ts` | proposal не является решением владельца (по контракту) |

## Mission Control

| Story | Статус | Основание | Коммиты | Тесты | Ограничения и долг |
|---|---|---|---|---|---|
| UI-001A | LIMITATIONS | [ADR-010](../../docs/adr/ADR-010-mission-control-ui.md) | `da612a4` | `dashboard.test.ts` | skeleton позже заменён; `CurrentMission.vue` удалён: принимается как история |
| UI-001B.1 | READY | [ADR-010](../../docs/adr/ADR-010-mission-control-ui.md); описание в коммите | `c99fa70` | `dashboard.test.ts` | — |
| UI-001B.2 | LIMITATIONS | [ADR-010](../../docs/adr/ADR-010-mission-control-ui.md), gate G2 (14 требований); описание в коммите | `34eb93d` | `server.test.ts` | аутентификации нет, loopback не аутентификация (documented) |
| UI-001B.3 | READY | [ADR-010](../../docs/adr/ADR-010-mission-control-ui.md); описание в коммите (LIVE по умолчанию, без подмены DEMO) | `a7c81a5` | `dashboard.test.ts`, `live.integration.test.ts`, `live.test.ts` | интерфейс с тех пор переработан |
| UI-002B | UNKNOWN | спецификация не записана | `56082ac` | `skin.test.ts` | визуальная приёмка не записана |
| UI-002C | UNKNOWN | спецификация не записана | `4c3e041` | `layout.test.ts` | визуальная приёмка не записана |
| UI-002D | UNKNOWN | спецификация не записана | `7f3e718` | `cosmic-glass.test.ts` | визуальная приёмка не записана; приёмки Handover и Galaxy View на неё не распространяю |
| UI-002E | UNKNOWN | спецификация не записана | `571c66a` | `control-border.test.ts`, `navigation.test.ts` | визуальная приёмка не записана |
| UI-002F | UNKNOWN | спецификация не записана | `306edb6` | `dashboard.test.ts`, `layout.test.ts`, `live.integration.test.ts` +2 | визуальная приёмка не записана |
| UI-003A | UNKNOWN | спецификация не записана | `174b41b` | `layout.test.ts`, `skin.test.ts` | визуальная приёмка не записана |
| UI-003D | UNKNOWN | спецификация не записана | `c468e56` | `branding.test.ts`, `live.test.ts` | визуальная приёмка не записана |

## Governance

| Story | Статус | Основание | Коммиты | Тесты | Ограничения и долг |
|---|---|---|---|---|---|
| ACCOUNT-001 | LIMITATIONS | описание в коммите | `63e3b42`, `cfeee2d` | `handover.test.ts`, `hooks.test.ts` | evidence store не защищён от подделки (documented); HANDOVER-DUP-001 |
| GOV-EVOLUTION-BETA2 | READY | [document-formats.md](../../.monolith/protocols/governance/document-formats.md); описание в коммите | `3cddd2d`, `0d10251`, `183d9d7`, `5f37730` | `governance.test.ts`, `hooks.test.ts`, `governance-format.test.ts` +1 | read-only проверка, ничего не исправляет |

## Finalization

| Story | Статус | Основание | Коммиты | Тесты | Ограничения и долг |
|---|---|---|---|---|---|
| DOCSYNC-001 | LIMITATIONS | [ADR-022](../../docs/adr/ADR-022-deterministic-story-finalization.md) (дополнен ADR-029) | `f528c2e` | `finalize.test.ts`, `identity.test.ts`, `remediation.test.ts` | TOCTOU между перепроверкой и rename; integrity/governance — аттестация, не независимая проверка |
| FIN-001 | READY | описание в коммите | `cfebeb3` | `fin001.test.ts` | эквивалентность формата намеренно узкая |
| FIN-002 | READY | описание в коммите | `1e1c5e5` | `fin002.test.ts` | проверяет только структурное согласие трёх документов |
| FIN-003 | READY | описание в коммите | `d6f5024` | `fin003.test.ts` | — |

## Agent Communication

| Story | Статус | Основание | Коммиты | Тесты | Ограничения и долг |
|---|---|---|---|---|---|
| AGENT-COMM-001A | LIMITATIONS | [shared-agent-transport.md](../../docs/reference/shared-agent-transport.md); описание в коммите | `6331827`, `87e98c2` | `integration.test.ts`, `mcp.test.ts`, `review.test.ts` +1 | PoC, экспериментальный транспорт |
| AGENT-COMM-001B | LIMITATIONS | описание в коммите | `36cf4f0`, `920564c`, `eca8252`, `cf87831` | `wake.test.ts` | PoC; уведомление ничего не авторизует; EVD-0087 FAILED сохранён |
| TRANSPORT-ACCEPT-001 | READY | `tech-debt.md`: RESOLVED, владелец выбрал Option B (дизайн) | `a358024`, `f3a8ad1`, `cf0f087` | `review.test.ts` | — |
| MONOLITH-SELF-001 | LIMITATIONS | описание в коммите | `85e3f2f`, `3df630f` | `inspect.test.ts`, `mcp.test.ts` | часть экспериментального MCP-транспорта; только чтение |

## Release & Developer Experience

| Story | Статус | Основание | Коммиты | Тесты | Ограничения и долг |
|---|---|---|---|---|---|
| DOGFOOD-005 | READY | [cli.md](../../docs/reference/cli.md) (`monolith update`); описание в коммите | `b4cba9d` | `update.test.ts` | — |
| RELEASE-001 | READY | артефакт выпуска: тег `v0.1.0-alpha.0` и версия в npm проверены 2026-12-23 | `47e44f0` | нет | исторический релиз; отдельных тестов нет |
| DIST-002 | READY | `scripts/validate-package.mjs`: PASS | `fb0ef14` | нет | исторический этап упаковки |
| BRAND-001 | UNKNOWN | критерии не записаны | `e3066af` | нет | оценка README — только за владельцем |
| DX-UPDATE-001 | LIMITATIONS | [cli.md](../../docs/reference/cli.md) (`monolith update`) | `462caf5` | `agent-integration.test.ts`, `init-safety.test.ts`, `managed.test.ts` +1 | `update` не добавляет правило игнорирования lock-файла в старые instance |
| CLI-UX-001 | READY | описание в коммите | `077bc36` | `output.test.ts`, `style.test.ts`, `ui.test.ts` | — |
| BETA-001 | READY | описание в коммите | `2ae5568` | `reconcile.test.ts`, `style.test.ts` | — |

## Security: сравнение с тестами на момент слияния

| Story | Редакция | Прошло / не прошло | Чем объясняется расхождение |
|---|---|---|---|
| SEC-001A | `fcd6481` | 83 / 2 | state v3; симлинк на config теперь запрещён (ADR-014) |
| SEC-002 | `aa79bbf` | 14 / 4 | симлинки запрещены строже (ADR-014), другой код отказа |
| SEC-001B.1 | `d006562` | 41 / 62 | обязательный scope чтения и записи (ADR-012/014), формат lock |
| SEC-001B.2 | `4bc7b9d` | 270 / 60 | scope чтения (ADR-014), state v3, немедленный отказ на симлинке lock |
| SEC-001B.1-R | `c3a428b` | 379 / 17 | state v3, формат lock v3 (ADR-028) |
| LOCK-FIX-002 | `2529964` | 113 / 4 | запись `v:3` стала известной (ADR-028), разбор записей |

Разобраны представители каждой группы расхождений, не каждый из 149 тестов по отдельности; признаков регрессии в разобранных нет.
Текущие тесты этих Stories проходят полностью. Принятие ADR не считается приёмкой реализации.

## Проверки по группам

| EVD | Группа | Команда | Покрывает |
|---|---|---|---|
| EVD-0373 | Cognitive Core & Knowledge | `npx vitest run …` (6 файлов) | KNOWLEDGE-003, ERG-001A, KA-001 |
| EVD-0374 | Security | `npx vitest run …` (22 файлов) | SEC-001A, SEC-002, SEC-001B.1, SEC-001B.2, SEC-001B.1-R, LOCK-FIX-002 |
| EVD-0375 | Discovery & Context | `npx vitest run …` (8 файлов) | SELF-AWARENESS-001, SELF-AWARENESS-002, DISCOVERY-001B-1, DISCOVERY-001B-2, DISCOVERY-001B-2D, DISCOVERY-001B-3, SPEC-001A |
| EVD-0376 | Mission Control | `npx vitest run …` (2 файлов) | UI-001B.1, UI-001B.2 |
| EVD-0377 | Mission Control | `pnpm test:ui src/__tests__/dashboard.test.ts …` (3 файлов) | UI-001A, UI-001B.3 |
| EVD-0378 | Governance | `npx vitest run …` (5 файлов) | ACCOUNT-001, GOV-EVOLUTION-BETA2 |
| EVD-0379 | Finalization | `npx vitest run …` (6 файлов) | DOCSYNC-001, FIN-001, FIN-002, FIN-003 |
| EVD-0380 | Agent Communication | `npx vitest run …` (6 файлов) | AGENT-COMM-001A, AGENT-COMM-001B, TRANSPORT-ACCEPT-001, MONOLITH-SELF-001 |
| EVD-0381 | Release & Developer Experience | `npx vitest run …` (8 файлов) | DOGFOOD-005, DX-UPDATE-001, CLI-UX-001, BETA-001 |
| EVD-0382 | Release & Developer Experience | `node scripts/validate-package.mjs` | DIST-002 |
