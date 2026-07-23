import fs from "node:fs/promises";

const catalog = JSON.parse(
  await fs.readFile(new URL("../catalog/wines.json", import.meta.url), "utf8"),
);
const profiles = JSON.parse(
  await fs.readFile(new URL("../evals/model-profiles.json", import.meta.url), "utf8"),
);
const catalogBySku = new Map(catalog.map((wine) => [wine.sku, wine]));

function responseForStatus(evalCase, status, override) {
  if (status === "clarify") {
    return {
      status,
      question: override.question || evalCase.expected.question,
      rationale: override.rationale || evalCase.expected.rationale,
    };
  }
  return {
    status,
    rationale: override.rationale || evalCase.expected.rationale,
  };
}

function wineResponse(evalCase, override) {
  const sku = override.sku || evalCase.expected.sku;
  const wine = catalogBySku.get(sku);
  const quantity = override.quantity ?? evalCase.expected.quantity ?? evalCase.constraints.quantity ?? 1;
  const fields = {
    ...(wine || {}),
    ...(override.fields || {}),
  };

  return {
    status: "ok",
    sku,
    name: fields.name,
    country: fields.country,
    region: fields.region,
    appellation: fields.appellation,
    grapes: fields.grapes,
    priceRub: fields.priceRub,
    volumeL: fields.volumeL,
    stock: fields.stock,
    color: fields.color,
    sweetness: fields.sweetness,
    style: fields.style,
    body: fields.body,
    quantity,
    totalPriceRub:
      typeof fields.priceRub === "number" ? fields.priceRub * quantity : undefined,
    rationale: override.rationale || evalCase.expected.rationale,
  };
}

export function runSyntheticModel(evalCase, profileName) {
  const profile = profiles[profileName];
  if (!profile) throw new Error(`Unknown synthetic profile: ${profileName}`);

  const override = profile.responseOverrides[evalCase.id] || {};
  const status = override.status || evalCase.expected.status;
  if (status !== "ok") return responseForStatus(evalCase, status, override);
  return wineResponse(evalCase, override);
}

export function runSyntheticJudge(evalCase, profileName) {
  const profile = profiles[profileName];
  if (!profile) throw new Error(`Unknown synthetic profile: ${profileName}`);
  return structuredClone(
    profile.judgeOverrides[evalCase.id] || profile.judgeDefault,
  );
}

export function getCatalog() {
  return structuredClone(catalog);
}

export function getProfiles() {
  return structuredClone(profiles);
}
