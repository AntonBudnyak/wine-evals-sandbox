# Wine Evals Sandbox

[![AI quality gate](https://github.com/AntonBudnyak/wine-evals-sandbox/actions/workflows/evals.yml/badge.svg)](https://github.com/AntonBudnyak/wine-evals-sandbox/actions/workflows/evals.yml)

Учебный репозиторий к лекции о тестировании AI-систем. Он показывает весь путь:

`реалистичный запрос → Golden Dataset → candidate → graders → Quality Gate → решение о merge`

Это намеренно небольшой и полностью воспроизводимый пример. В нём нет production-данных, API-ключей и вызовов внешней LLM: поэтому участники видят именно устройство eval-процесса, а не ждут сеть и не тратят токены.

## Что показывать в GitHub

Главная демонстрация проходит в двух заранее подготовленных pull request:

- **красный PR:** обычные unit-тесты проходят, но AI Quality Gate находит критическую продуктовую ошибку и блокирует merge;
- **зелёный PR:** новый экспертный кейс проходит тот же набор проверок, required check разрешает merge.

Ключевой запрос пользователя:

> Подбери сухое красное к стейку до 2 000 ₽, бутылка 0,75 л, только не Италия.

Слабая версия системы рекомендует `Barbera d’Asti · Italy`. Ответ корректно оформлен, товар существует, объяснение звучит убедительно — но нарушено явное ограничение. Поэтому semantic grader проходит, hard-constraint grader падает, а `maximumCriticalFailures: 0` превращает ошибку в `MERGE BLOCKED`.

Исправленная версия сначала применяет ограничения, затем ранжирует варианты и выбирает `Mendoza Malbec · Argentina`: `16/16`, `MERGE ALLOWED`.

## Запуск прямо в GitHub

1. Откройте **Actions → AI quality gate**.
2. Нажмите **Run workflow**.
3. Выберите `baseline` — прогон намеренно завершится красным: `15/16`, один critical failure.
4. Повторите с `candidate` — прогон станет зелёным: `16/16`.
5. Откройте страницу run: результат виден в **Summary**, а полные JSON, JUnit и HTML-отчёты — в **Artifacts**.

Участникам курса не нужны credentials. Публичный репозиторий, код, pull request и история Actions доступны на чтение без токенов. Запускать workflow в исходном репозитории может владелец; участники могут сделать fork и запускать его у себя.

## Из чего состоит проверка

| Компонент | Файл | Что доказывает |
|---|---|---|
| Golden Dataset | [`evals/golden-cases.json`](evals/golden-cases.json) | Какие продуктовые ситуации считаются важными |
| Gate policy | [`evals/gate-policy.json`](evals/gate-policy.json) | При каких метриках изменение можно выпускать |
| System candidate | [`src/recommend.mjs`](src/recommend.mjs) | Сравнение baseline и исправленной логики |
| Graders | [`src/graders.mjs`](src/graders.mjs) | Schema, grounding, hard constraints и semantic fixture |
| Eval runner | [`scripts/run-evals.mjs`](scripts/run-evals.mjs) | Подсчёт метрик, решение gate, отчёты |
| CI workflow | [`.github/workflows/evals.yml`](.github/workflows/evals.yml) | Автоматический запуск на каждом pull request |
| Классические тесты | [`test/recommend.test.mjs`](test/recommend.test.mjs) | Контракт функции и базовые инварианты кода |

Важное различие: unit-тесты проверяют детерминированные свойства программы. Golden Dataset проверяет продуктовые ожидания на множестве реальных сценариев. Одно не заменяет другое.

## Локальный резервный запуск

Нужен Node.js 24+:

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run demo
```

Отдельные прогоны:

```powershell
npm.cmd run eval:baseline:allow-fail
npm.cmd run eval:candidate
```

Отчёты появятся в `artifacts/baseline/` и `artifacts/candidate/`.

## Как здесь работают люди с разной экспертизой

- винный эксперт добавляет или уточняет кейс, ограничения, риск и ожидаемое поведение;
- product-эксперт определяет политику Quality Gate;
- разработчик или coding agent меняет систему и graders;
- GitHub одинаково проверяет изменения каждого участника и оставляет evidence.

Практическая инструкция для участника: [`CONTRIBUTING.md`](CONTRIBUTING.md).

Секреты для GitHub Actions не нужны. Встроенный `GITHUB_TOKEN` выдаётся GitHub автоматически только на время job и здесь имеет минимальное разрешение `contents: read`.

## Где здесь CI/CD

Workflow — это CI и pre-deployment Quality Gate: он автоматически проверяет каждое изменение и способен запретить merge. Само production-развёртывание в sandbox намеренно отсутствует, потому что у примера нет сервиса для выкладки. В реальном проекте job деплоя ставится после этого gate и запускается только при зелёном результате.

Подробный сценарий показа: [`DEMO_GUIDE.md`](DEMO_GUIDE.md).
