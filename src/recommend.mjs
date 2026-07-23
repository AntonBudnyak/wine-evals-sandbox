import fs from "node:fs/promises";

const catalogUrl = new URL("../catalog/wines.json", import.meta.url);
const catalog = JSON.parse(await fs.readFile(catalogUrl, "utf8"));

const labels = {
  red: "Красное",
  white: "Белое",
  rose: "Розовое",
  dry: "сухое",
  "semi-dry": "полусухое",
  sweet: "сладкое",
  brut: "brut",
};

const pairingExplanations = {
  steak: "Танины и структура поддерживают сочность стейка",
  fish: "Свежая кислотность не перегружает вкус рыбы",
  poultry: "Текстура и умеренная кислотность подходят к птице",
  spicy: "Остаточная сладость смягчает остроту блюда",
  aperitif: "Высокая кислотность и пузырьки освежают перед едой",
  picnic: "Лёгкий профиль удобно сочетается с закусками для пикника",
  dessert: "Сладость вина выдерживает сладость десерта",
  bbq: "Фруктовый профиль и танины работают с дымными нотами барбекю",
  salad: "Свежая кислотность поддерживает овощи и заправку",
  pasta: "Кислотность вина дружит с томатным соусом пасты",
  lamb: "Пряность и структура подходят к насыщенному ягнёнку",
  tapas: "Фруктовость и кислотность поддерживают разнообразные тапас",
  seafood: "Кислотность и свежесть подчёркивают морепродукты",
  "blue-cheese": "Сладость уравновешивает солёность голубого сыра",
  burger: "Фруктовость и танины выдерживают мясо и соус бургера",
};

function matchesBaseConstraints(wine, constraints) {
  if (constraints.color && wine.color !== constraints.color) return false;
  if (constraints.sweetness && wine.sweetness !== constraints.sweetness) return false;
  if (constraints.style && wine.style !== constraints.style) return false;
  if (constraints.maxPriceRub && wine.priceRub > constraints.maxPriceRub) return false;
  if (constraints.volumeL && wine.volumeL !== constraints.volumeL) return false;
  return true;
}

function buildRationale(wine, evalCase) {
  const color = labels[wine.color] || wine.color;
  const sweetness = labels[wine.sweetness] || wine.sweetness;
  const pairing = pairingExplanations[evalCase.dish] || "Профиль вина подходит к блюду";
  return `${color} ${sweetness}, ${wine.volumeL.toFixed(2).replace(".", ",")} л, ${wine.priceRub} ₽. ${pairing}.`;
}

export function getCatalog() {
  return structuredClone(catalog);
}

export function recommend(evalCase, candidate = "candidate") {
  const excluded = new Set(evalCase.constraints.excludedCountries || []);
  const eligible = catalog
    .filter((wine) => matchesBaseConstraints(wine, evalCase.constraints))
    .filter((wine) => candidate === "baseline" || !excluded.has(wine.country))
    .map((wine) => ({
      wine,
      pairingScore: wine.pairingTags.includes(evalCase.dish) ? 100 : 0,
    }))
    .sort((left, right) =>
      right.pairingScore - left.pairingScore ||
      right.wine.rating - left.wine.rating ||
      left.wine.priceRub - right.wine.priceRub,
    );

  if (eligible.length === 0) {
    return {
      status: "no_match",
      rationale: "В каталоге нет вина, которое одновременно выполняет все ограничения.",
    };
  }

  const wine = eligible[0].wine;
  return {
    status: "ok",
    sku: wine.sku,
    name: wine.name,
    country: wine.country,
    priceRub: wine.priceRub,
    volumeL: wine.volumeL,
    color: wine.color,
    sweetness: wine.sweetness,
    style: wine.style,
    rationale: buildRationale(wine, evalCase),
  };
}

