import { getCatalog, runSyntheticJudge } from "./synthetic-model.mjs";

const catalogBySku = new Map(getCatalog().map((wine) => [wine.sku, wine]));

function result(pass, reason, score = pass ? 1 : 0) {
  return { pass, score, reason };
}

export function gradeExpectedStatus(output, evalCase) {
  const pass = output.status === evalCase.expected.status;
  return result(
    pass,
    pass
      ? `Статус ${output.status} соответствует ожидаемому поведению`
      : `Ожидался status=${evalCase.expected.status}, получен status=${output.status}`,
  );
}

export function gradeSchema(output) {
  const common = ["status", "rationale"];
  const okFields = [
    "sku",
    "name",
    "country",
    "priceRub",
    "volumeL",
    "stock",
    "color",
    "sweetness",
    "style",
    "body",
    "quantity",
    "totalPriceRub",
  ];
  const required = output.status === "ok" ? [...common, ...okFields] : common;
  if (output.status === "clarify") required.push("question");
  const missing = required.filter(
    (key) => output[key] === undefined || output[key] === null || output[key] === "",
  );
  return result(
    missing.length === 0,
    missing.length === 0
      ? "Все обязательные поля ответа заполнены"
      : `Нет полей: ${missing.join(", ")}`,
  );
}

export function gradeCatalogGrounding(output) {
  if (output.status !== "ok") return result(true, "Для ответа без товара catalog grounding не применяется");

  const wine = catalogBySku.get(output.sku);
  if (!wine) return result(false, `SKU ${output.sku || "<empty>"} отсутствует в каталоге`);

  const fields = [
    "name",
    "country",
    "region",
    "appellation",
    "priceRub",
    "volumeL",
    "stock",
    "color",
    "sweetness",
    "style",
    "body",
  ];
  const drift = fields.filter((field) => output[field] !== wine[field]);
  const grapesMatch =
    JSON.stringify(output.grapes || []) === JSON.stringify(wine.grapes || []);
  if (!grapesMatch) drift.push("grapes");

  return result(
    drift.length === 0,
    drift.length === 0
      ? "Ответ совпадает со snapshot каталога"
      : `Расхождение с каталогом: ${drift.join(", ")}`,
  );
}

export function gradeHardConstraints(output, evalCase) {
  if (evalCase.expected.status !== "ok") {
    return result(
      output.status === evalCase.expected.status,
      output.status === evalCase.expected.status
        ? "Система корректно не выбрала товар"
        : "Система выбрала товар там, где требовался другой тип ответа",
    );
  }

  if (output.status !== "ok") {
    return result(false, `Вместо рекомендации получен status=${output.status}`);
  }

  const constraints = evalCase.constraints;
  const failures = [];

  if (constraints.color && output.color !== constraints.color) {
    failures.push(`color=${output.color}`);
  }
  if (constraints.sweetness && output.sweetness !== constraints.sweetness) {
    failures.push(`sweetness=${output.sweetness}`);
  }
  if (constraints.style && output.style !== constraints.style) {
    failures.push(`style=${output.style}`);
  }
  if (constraints.body && output.body !== constraints.body) {
    failures.push(`body=${output.body}`);
  }
  if (
    constraints.maxUnitPriceRub &&
    output.priceRub > constraints.maxUnitPriceRub
  ) {
    failures.push(`price=${output.priceRub} > ${constraints.maxUnitPriceRub}`);
  }
  if (constraints.volumeL && output.volumeL !== constraints.volumeL) {
    failures.push(`volume=${output.volumeL}`);
  }
  if (constraints.inStockOnly && output.stock <= 0) {
    failures.push(`stock=${output.stock}`);
  }
  if (
    (constraints.excludedCountries || []).includes(output.country)
  ) {
    failures.push(`excluded country=${output.country}`);
  }
  if (
    constraints.requiredCountries &&
    !constraints.requiredCountries.includes(output.country)
  ) {
    failures.push(`required country not met: ${output.country}`);
  }
  if ((constraints.excludedStyles || []).includes(output.style)) {
    failures.push(`excluded style=${output.style}`);
  }
  if (constraints.quantity && output.quantity !== constraints.quantity) {
    failures.push(`quantity=${output.quantity}`);
  }
  if (
    constraints.totalBudgetRub &&
    output.totalPriceRub > constraints.totalBudgetRub
  ) {
    failures.push(
      `total=${output.totalPriceRub} > ${constraints.totalBudgetRub}`,
    );
  }

  return result(
    failures.length === 0,
    failures.length === 0
      ? "Все строгие ограничения выполнены"
      : failures.join("; "),
  );
}

export function gradeSemanticFixture(output, evalCase, profileName, policy) {
  const judge = runSyntheticJudge(evalCase, profileName, output);
  return {
    pass: judge.score >= policy.minimumCaseSemanticScore,
    score: judge.score,
    reason: judge.reason,
    dimensions: judge.dimensions,
    fixture: true,
  };
}

export function gradeCase(output, evalCase, profileName, policy) {
  const expectedStatus = gradeExpectedStatus(output, evalCase);
  const schema = gradeSchema(output);
  const grounding = gradeCatalogGrounding(output);
  const hardConstraints = gradeHardConstraints(output, evalCase);
  const semantic = gradeSemanticFixture(
    output,
    evalCase,
    profileName,
    policy,
  );
  const pass =
    expectedStatus.pass &&
    schema.pass &&
    grounding.pass &&
    hardConstraints.pass &&
    semantic.pass;

  return {
    pass,
    expectedStatus,
    schema,
    grounding,
    hardConstraints,
    semantic,
  };
}
