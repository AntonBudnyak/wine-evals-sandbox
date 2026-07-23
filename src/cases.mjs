import fs from "node:fs/promises";

const rawCases = JSON.parse(
  await fs.readFile(
    new URL("../evals/golden-cases.json", import.meta.url),
    "utf8",
  ),
);
const businessRules = JSON.parse(
  await fs.readFile(
    new URL("../evals/business-rules.json", import.meta.url),
    "utf8",
  ),
);

const derivedValues = {
  sweetness: businessRules.defaultSweetness,
  volumeL: businessRules.defaultVolumeL,
  inStockOnly: businessRules.requireInStock,
};

function applyBusinessRules(evalCase) {
  const result = structuredClone(evalCase);
  result.constraints ||= {};
  for (const field of result.derivedFromPolicy || []) {
    if (!(field in derivedValues)) {
      throw new Error(
        `Unknown derived business rule "${field}" in case ${result.id}`,
      );
    }
    result.constraints[field] = derivedValues[field];
  }
  return result;
}

export function getCases() {
  return rawCases.map(applyBusinessRules);
}

export function getBusinessRules() {
  return structuredClone(businessRules);
}
