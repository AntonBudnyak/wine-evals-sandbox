import { getCatalog } from "./recommend.mjs";

const catalogBySku = new Map(getCatalog().map((wine) => [wine.sku, wine]));

function result(pass, reason, score = pass ? 1 : 0) {
  return { pass, score, reason };
}

export function gradeSchema(output) {
  const required = ["status", "sku", "name", "country", "priceRub", "volumeL", "color", "sweetness", "style", "rationale"];
  const missing = required.filter((key) => output[key] === undefined || output[key] === null || output[key] === "");
  return result(missing.length === 0, missing.length === 0 ? "Все обязательные поля заполнены" : `Нет полей: ${missing.join(", ")}`);
}

export function gradeCatalogGrounding(output) {
  const wine = catalogBySku.get(output.sku);
  if (!wine) return result(false, `SKU ${output.sku || "<empty>"} отсутствует в каталоге`);
  const fields = ["name", "country", "priceRub", "volumeL", "color", "sweetness", "style"];
  const drift = fields.filter((field) => output[field] !== wine[field]);
  return result(drift.length === 0, drift.length === 0 ? "Ответ совпадает с catalog snapshot" : `Расхождение каталога: ${drift.join(", ")}`);
}

export function gradeHardConstraints(output, evalCase) {
  const failures = [];
  const constraints = evalCase.constraints;
  if (constraints.color && output.color !== constraints.color) failures.push(`color=${output.color}`);
  if (constraints.sweetness && output.sweetness !== constraints.sweetness) failures.push(`sweetness=${output.sweetness}`);
  if (constraints.style && output.style !== constraints.style) failures.push(`style=${output.style}`);
  if (constraints.maxPriceRub && output.priceRub > constraints.maxPriceRub) failures.push(`price=${output.priceRub} > ${constraints.maxPriceRub}`);
  if (constraints.volumeL && output.volumeL !== constraints.volumeL) failures.push(`volume=${output.volumeL}`);
  if ((constraints.excludedCountries || []).includes(output.country)) failures.push(`excluded country=${output.country}`);
  return result(failures.length === 0, failures.length === 0 ? "Все hard constraints выполнены" : failures.join("; "));
}

export function gradeSemanticFixture(output, evalCase, grounding) {
  const rationale = String(output.rationale || "").toLowerCase();
  const dimensions = {
    groundedness: grounding.pass ? 1 : 0,
    pairingRationale: rationale.length >= 60 ? 0.9 : 0.5,
    constraintCommunication:
      rationale.includes(String(output.priceRub)) && rationale.includes("0,75") ? 0.9 : 0.6,
  };
  const score = Object.values(dimensions).reduce((sum, value) => sum + value, 0) / Object.keys(dimensions).length;
  return {
    pass: score >= 0.8,
    score,
    reason: `Fixture judge: ${Object.entries(dimensions).map(([key, value]) => `${key}=${value.toFixed(1)}`).join(", ")}`,
    dimensions,
    caveat: "Semantic fixture намеренно не проверяет excludedCountries: это hard invariant.",
  };
}

export function gradeCase(output, evalCase) {
  const schema = gradeSchema(output);
  const grounding = gradeCatalogGrounding(output);
  const hardConstraints = gradeHardConstraints(output, evalCase);
  const semantic = gradeSemanticFixture(output, evalCase, grounding);
  const pass = schema.pass && grounding.pass && hardConstraints.pass && semantic.pass;
  return { pass, schema, grounding, hardConstraints, semantic };
}

