import test from "node:test";
import assert from "node:assert/strict";
import { getCatalog, recommend } from "../src/recommend.mjs";

const normalCase = {
  dish: "fish",
  constraints: {
    color: "white",
    sweetness: "dry",
    maxPriceRub: 1800,
    volumeL: 0.75,
  },
};

test("catalog has unique SKUs and valid commercial fields", () => {
  const catalog = getCatalog();
  assert.equal(new Set(catalog.map((wine) => wine.sku)).size, catalog.length);
  for (const wine of catalog) {
    assert.ok(wine.priceRub > 0);
    assert.ok(wine.volumeL > 0);
    assert.ok(wine.name);
  }
});

test("recommendation has a stable response contract", () => {
  const output = recommend(normalCase, "candidate");
  assert.equal(output.status, "ok");
  assert.equal(typeof output.sku, "string");
  assert.equal(typeof output.rationale, "string");
  assert.ok(output.rationale.length > 20);
});

test("candidate is deterministic for the same input", () => {
  assert.deepEqual(
    recommend(normalCase, "candidate"),
    recommend(normalCase, "candidate"),
  );
});
