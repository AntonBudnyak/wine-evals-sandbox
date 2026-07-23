# Wine Evals Sandbox

[![Synthetic AI quality gate](https://github.com/AntonBudnyak/wine-evals-sandbox/actions/workflows/evals.yml/badge.svg)](https://github.com/AntonBudnyak/wine-evals-sandbox/actions/workflows/evals.yml)

Учебный репозиторий о тестировании AI-систем на примере сервиса подбора вина:

`запрос → Golden Dataset → ответ системы → graders → метрики → Quality Gate`

В проекте сравниваются три детерминированных синтетических профиля:

- **Economy** — минимальная относительная стоимость, но частые потери ограничений;
- **Balanced** — соблюдает строгие правила, однако иногда даёт слабое предметное объяснение;
- **Strong** — наиболее полные и качественные ответы при максимальной относительной стоимости.

Это не результаты реальных коммерческих моделей. Профили специально сконструированы так, чтобы benchmark был бесплатным, быстрым и полностью воспроизводимым.

## Быстрый старт

Нужен Node.js 24+.

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run benchmark
```

Ожидаемая матрица:

| Profile | Passed | Critical | Hard | Semantic | Cost | Gate |
|---|---:|---:|---:|---:|---:|---|
| Economy | 14/24 | 8 | 9 | 0,82 | 1× | BLOCKED |
| Balanced | 22/24 | 0 | 0 | 0,89 | 3× | PASSED |
| Strong | 24/24 | 0 | 0 | 0,95 | 9× | PASSED |

Полные отчёты появятся в `artifacts/`.

## Что проверяется

Golden Dataset содержит 24 сценария:

| Класс | Пример ошибки |
|---|---|
| Явные ограничения | Выбрана Италия при запросе «только не Италия» |
| Наличие | Рекомендован товар с остатком `0` |
| Продуктовые дефолты | Без просьбы предложено сладкое вино или бутылка 3 л |
| Бюджет | Превышена максимальная цена или общий бюджет на шесть бутылок |
| Catalog grounding | Придуман SKU или изменена цена существующего товара |
| Предметные факты | Перепутаны Muscadet, Muscat и Melon de Bourgogne |
| Диалог | Потеряно уточнение из второго сообщения |
| No-match | Вместо честного отказа система придумывает подходящий товар |
| Семантика | Выбор формально корректен, но объяснение не отвечает задаче |
| Clarification | Система угадывает вместо уточнения бюджета и предпочтений |

Кейсы имеют:

- реалистичный запрос;
- структурированные constraints;
- уровень риска `normal` или `critical`;
- тематический slice;
- provenance;
- ожидаемый тип ответа и объяснение.

## Строгие проверки и synthetic judge

То, что можно определить однозначно, проверяется кодом:

- SKU существует;
- поля ответа совпадают с каталогом;
- товар есть в наличии;
- соблюдены цена, объём, количество, страна, стиль и сладость;
- корректно рассчитан общий бюджет;
- система умеет вернуть `no_match` или `clarify`.

Синтетический judge оценивает:

- релевантность;
- предметную корректность;
- качество объяснения.

Judge не может компенсировать нарушение строгого ограничения. Убедительный текст про отсутствующий товар всё равно приводит к failure.

## Quality Gate

Политика находится в [`evals/gate-policy.json`](evals/gate-policy.json):

- pass rate не ниже 90%;
- средний semantic score не ниже 0,82;
- ни одного critical failure;
- отдельный ответ проходит semantic threshold 0,80.

Поэтому Economy блокируется, Balanced проходит с двумя некритичными semantic failures, а Strong проходит все сценарии.

Отдельные проверки:

```powershell
# Намеренно завершается с ненулевым кодом
npm.cmd run gate:economy

# Проходят Quality Gate
npm.cmd run gate:balanced
npm.cmd run gate:strong
```

## Структура

| Компонент | Файл |
|---|---|
| Snapshot каталога | [`catalog/wines.json`](catalog/wines.json) |
| Golden Dataset | [`evals/golden-cases.json`](evals/golden-cases.json) |
| Продуктовые правила | [`evals/business-rules.json`](evals/business-rules.json) |
| Синтетические профили и ошибки | [`evals/model-profiles.json`](evals/model-profiles.json) |
| Quality Gate policy | [`evals/gate-policy.json`](evals/gate-policy.json) |
| Применение продуктовых дефолтов | [`src/cases.mjs`](src/cases.mjs) |
| Симулятор ответов | [`src/synthetic-model.mjs`](src/synthetic-model.mjs) |
| Graders | [`src/graders.mjs`](src/graders.mjs) |
| Eval runner и отчёты | [`scripts/run-evals.mjs`](scripts/run-evals.mjs) |
| Unit-тесты инфраструктуры | [`test/evaluation.test.mjs`](test/evaluation.test.mjs) |
| Автоматическая проверка PR | [`.github/workflows/evals.yml`](.github/workflows/evals.yml) |

## Практические задания

1. Добавьте новый реалистичный кейс и определите его risk и slice.
2. Создайте ошибку нового типа в профиле Economy.
3. Измените порог Quality Gate и объясните продуктовый эффект.
4. Исправьте один failure Economy детерминированным guardrail.
5. Сравните общий pass rate с результатами по отдельным slices.
6. Проверьте, почему высокий средний score не должен скрывать critical failure.

После push GitHub Actions автоматически запускает unit-тесты и полный benchmark. Обязательный check `wine-evals / required` использует профиль Balanced.

Правила добавления изменений описаны в [`CONTRIBUTING.md`](CONTRIBUTING.md).
