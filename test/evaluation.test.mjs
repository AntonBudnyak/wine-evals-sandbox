import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { getBusinessRules, getCases } from "../src/cases.mjs";
import { gradeCase } from "../src/graders.mjs";
import {
  getCatalog,
  getProfiles,
  runSyntheticModel,
} from "../src/synthetic-model.mjs";

const cases = getCases();
const policy = JSON.parse(
  await fs.readFile(
    new URL("../evals/gate-policy.json", import.meta.url),
    "utf8",
  ),
);

test("catalog has unique SKUs and valid commercial fields", () => {
  const catalog = getCatalog();
  assert.equal(new Set(catalog.map((wine) => wine.sku)).size, catalog.length);
  for (const wine of catalog) {
    assert.ok(wine.priceRub > 0, wine.sku);
    assert.ok(wine.volumeL > 0, wine.sku);
    assert.ok(wine.stock >= 0, wine.sku);
    assert.ok(Array.isArray(wine.grapes) && wine.grapes.length > 0, wine.sku);
  }
});

test("Golden Dataset has unique IDs and resolvable expected SKUs", () => {
  const catalogSkus = new Set(getCatalog().map((wine) => wine.sku));
  assert.equal(new Set(cases.map((item) => item.id)).size, cases.length);
  assert.ok(cases.length >= 20);

  for (const evalCase of cases) {
    assert.ok(evalCase.request, evalCase.id);
    assert.ok(["normal", "critical"].includes(evalCase.risk), evalCase.id);
    assert.ok(evalCase.slice, evalCase.id);
    assert.ok(evalCase.provenance, evalCase.id);
    if (evalCase.expected.status === "ok") {
      assert.ok(catalogSkus.has(evalCase.expected.sku), evalCase.id);
    }
  }
});

test("declared product defaults are applied to derived constraints", () => {
  const rules = getBusinessRules();
  const defaultCase = cases.find(
    (item) => item.id === "pasta_default_dry",
  );
  assert.equal(defaultCase.constraints.sweetness, rules.defaultSweetness);
  assert.equal(defaultCase.constraints.volumeL, rules.defaultVolumeL);
  assert.equal(defaultCase.constraints.inStockOnly, rules.requireInStock);
});

test("synthetic profiles expose comparable cost and latency metadata", () => {
  const profiles = getProfiles();
  assert.deepEqual(Object.keys(profiles), ["economy", "balanced", "strong"]);
  assert.ok(profiles.economy.relativeCost < profiles.balanced.relativeCost);
  assert.ok(profiles.balanced.relativeCost < profiles.strong.relativeCost);
  assert.ok(
    profiles.economy.relativeLatency < profiles.strong.relativeLatency,
  );
});

test("synthetic responses are deterministic", () => {
  const evalCase = cases.find((item) => item.id === "fish_today_available");
  assert.deepEqual(
    runSyntheticModel(evalCase, "balanced"),
    runSyntheticModel(evalCase, "balanced"),
  );
});

test("graders separate strict and semantic failures", () => {
  const constraintCase = cases.find(
    (item) => item.id === "steak_no_italy",
  );
  const constraintGrades = gradeCase(
    runSyntheticModel(constraintCase, "economy"),
    constraintCase,
    "economy",
    policy,
  );
  assert.equal(constraintGrades.semantic.pass, true);
  assert.equal(constraintGrades.hardConstraints.pass, false);
  assert.equal(constraintGrades.pass, false);

  const factualCase = cases.find(
    (item) => item.id === "muscadet_identity",
  );
  const factualGrades = gradeCase(
    runSyntheticModel(factualCase, "economy"),
    factualCase,
    "economy",
    policy,
  );
  assert.equal(factualGrades.hardConstraints.pass, true);
  assert.equal(factualGrades.semantic.pass, false);
  assert.equal(factualGrades.pass, false);
});
