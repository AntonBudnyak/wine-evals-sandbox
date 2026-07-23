# Generated artifacts

Эта папка заполняется командами `npm run benchmark` и `npm run gate:*`.

После запуска здесь появятся:

- `benchmark/summary.md` — сравнительная матрица профилей;
- `<profile>/summary.md` — результаты конкретного профиля;
- `<profile>/report.html` — человекочитаемый отчёт;
- `<profile>/results.json` — полные данные;
- `<profile>/results.junit.xml` — формат для CI.

Сгенерированные отчёты не хранятся в Git, кроме этого файла.
