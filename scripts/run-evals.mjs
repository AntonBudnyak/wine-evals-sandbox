import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getCases } from "../src/cases.mjs";
import { gradeCase } from "../src/graders.mjs";
import {
  getProfiles,
  runSyntheticModel,
} from "../src/synthetic-model.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function argument(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeXml(value) {
  return escapeHtml(value).replaceAll("'", "&apos;");
}

function percent(value) {
  return `${(value * 100).toFixed(1)}%`;
}

function failureReason(item) {
  if (item.grades.pass) return "—";
  return [
    !item.grades.expectedStatus.pass && item.grades.expectedStatus.reason,
    !item.grades.schema.pass && item.grades.schema.reason,
    !item.grades.grounding.pass && item.grades.grounding.reason,
    !item.grades.hardConstraints.pass && item.grades.hardConstraints.reason,
    !item.grades.semantic.pass && item.grades.semantic.reason,
  ]
    .filter(Boolean)
    .join("; ");
}

function evaluateProfile(profileName, profile, cases, policy) {
  const results = cases.map((evalCase) => {
    const output = runSyntheticModel(evalCase, profileName);
    const grades = gradeCase(output, evalCase, profileName, policy);
    return { case: evalCase, output, grades };
  });

  const passed = results.filter((item) => item.grades.pass).length;
  const failures = results.length - passed;
  const criticalFailures = results.filter(
    (item) => !item.grades.pass && item.case.risk === "critical",
  ).length;
  const hardFailures = results.filter(
    (item) =>
      !item.grades.expectedStatus.pass ||
      !item.grades.schema.pass ||
      !item.grades.grounding.pass ||
      !item.grades.hardConstraints.pass,
  ).length;
  const passRate = passed / results.length;
  const semanticAverage =
    results.reduce((sum, item) => sum + item.grades.semantic.score, 0) /
    results.length;
  const gateChecks = {
    passRate: passRate >= policy.minimumPassRate,
    semanticAverage: semanticAverage >= policy.minimumSemanticScore,
    criticalFailures:
      criticalFailures <= policy.maximumCriticalFailures,
  };
  const gatePassed = Object.values(gateChecks).every(Boolean);

  const slices = {};
  for (const item of results) {
    const key = item.case.slice;
    slices[key] ||= { total: 0, passed: 0 };
    slices[key].total += 1;
    if (item.grades.pass) slices[key].passed += 1;
  }

  return {
    summary: {
      profile: profileName,
      label: profile.label,
      description: profile.description,
      total: results.length,
      passed,
      failures,
      passRate,
      semanticAverage,
      criticalFailures,
      hardFailures,
      relativeCost: profile.relativeCost,
      relativeLatency: profile.relativeLatency,
      slices,
      policy,
      gateChecks,
      gatePassed,
    },
    results,
  };
}

async function writeProfileArtifacts(evaluation) {
  const { summary, results } = evaluation;
  const outputDir = path.join(root, "artifacts", summary.profile);
  await fs.mkdir(outputDir, { recursive: true });
  await fs.writeFile(
    path.join(outputDir, "results.json"),
    `${JSON.stringify(evaluation, null, 2)}\n`,
    "utf8",
  );

  const rows = results
    .map((item) => {
      const wine =
        item.output.status === "ok"
          ? `${item.output.name || item.output.sku} · ${item.output.country || "?"}`
          : item.output.status;
      return `<tr class="${item.grades.pass ? "pass" : "fail"}"><td>${escapeHtml(item.case.id)}</td><td>${escapeHtml(item.case.slice)}</td><td>${escapeHtml(item.case.risk)}</td><td>${escapeHtml(wine)}</td><td>${item.grades.semantic.score.toFixed(2)}</td><td>${item.grades.pass ? "PASS" : "FAIL"}</td><td>${escapeHtml(failureReason(item))}</td></tr>`;
    })
    .join("\n");

  const html = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Wine evals · ${escapeHtml(summary.label)}</title>
<style>body{font-family:Arial,sans-serif;margin:32px;color:#212121}h1{margin-bottom:8px}.meta{color:#6b7280}.gate{padding:16px;border-radius:8px;background:${summary.gatePassed ? "#e8f5e9" : "#ffebee"};border:1px solid ${summary.gatePassed ? "#81c784" : "#ef9a9a"};font-weight:700}table{border-collapse:collapse;width:100%;margin-top:24px}th,td{padding:10px;border-bottom:1px solid #ddd;text-align:left;vertical-align:top}th{background:#f5f7fa}.fail{background:#fff1f2}.pass td:nth-child(6){color:#16803c}.fail td:nth-child(6){color:#d32f2f;font-weight:700}</style></head>
<body><h1>Wine evals · ${escapeHtml(summary.label)}</h1><p class="meta">${escapeHtml(summary.description)}</p>
<p class="gate">${summary.gatePassed ? "QUALITY GATE PASSED" : "QUALITY GATE BLOCKED"} · ${summary.passed}/${summary.total} · critical ${summary.criticalFailures} · semantic ${summary.semanticAverage.toFixed(2)} · cost ${summary.relativeCost}×</p>
<table><thead><tr><th>case</th><th>slice</th><th>risk</th><th>output</th><th>semantic</th><th>result</th><th>reason</th></tr></thead><tbody>${rows}</tbody></table>
</body></html>`;
  await fs.writeFile(path.join(outputDir, "report.html"), html, "utf8");

  const markdown = `# Wine evals · ${summary.label}

> Синтетический профиль: результаты не являются измерением реальной модели.

- Decision: **${summary.gatePassed ? "QUALITY GATE PASSED" : "QUALITY GATE BLOCKED"}**
- Passed: **${summary.passed}/${summary.total}** (${percent(summary.passRate)})
- Critical failures: **${summary.criticalFailures}**
- Hard failures: **${summary.hardFailures}**
- Semantic average: **${summary.semanticAverage.toFixed(2)}**
- Relative cost: **${summary.relativeCost}×**
- Relative latency: **${summary.relativeLatency}×**

| Case | Slice | Risk | Result | Output | Reason |
|---|---|---|---|---|---|
${results
  .map((item) => {
    const output =
      item.output.status === "ok"
        ? `${item.output.name || item.output.sku} · ${item.output.country || "?"}`
        : item.output.status;
    return `| ${item.case.id} | ${item.case.slice} | ${item.case.risk} | ${item.grades.pass ? "PASS" : "FAIL"} | ${output} | ${failureReason(item)} |`;
  })
  .join("\n")}
`;
  await fs.writeFile(
    path.join(outputDir, "summary.md"),
    markdown,
    "utf8",
  );

  const junit = `<?xml version="1.0" encoding="UTF-8"?>
<testsuite name="wine-evals-${escapeXml(summary.profile)}" tests="${summary.total}" failures="${summary.failures}">
${results
  .map(
    (item) =>
      `  <testcase classname="wine.evals.${escapeXml(item.case.slice)}" name="${escapeXml(item.case.id)}">${item.grades.pass ? "" : `\n    <failure message="${escapeXml(failureReason(item))}">${escapeXml(JSON.stringify(item, null, 2))}</failure>\n  `}</testcase>`,
  )
  .join("\n")}
</testsuite>
`;
  await fs.writeFile(
    path.join(outputDir, "results.junit.xml"),
    junit,
    "utf8",
  );
}

async function writeBenchmarkArtifacts(evaluations) {
  const outputDir = path.join(root, "artifacts", "benchmark");
  await fs.mkdir(outputDir, { recursive: true });

  const allSlices = [
    ...new Set(
      evaluations.flatMap(({ summary }) => Object.keys(summary.slices)),
    ),
  ].sort();

  const matrix = `# Synthetic wine model benchmark

> ` +
    `Economy, Balanced и Strong — детерминированные учебные профили. ` +
    `Сравнение показывает механику evals, а не качество конкретных коммерческих моделей.

| Profile | Passed | Critical | Hard | Semantic | Cost | Latency | Gate |
|---|---:|---:|---:|---:|---:|---:|---|
${evaluations
  .map(
    ({ summary }) =>
      `| ${summary.label} | ${summary.passed}/${summary.total} | ${summary.criticalFailures} | ${summary.hardFailures} | ${summary.semanticAverage.toFixed(2)} | ${summary.relativeCost}× | ${summary.relativeLatency}× | ${summary.gatePassed ? "PASSED" : "BLOCKED"} |`,
  )
  .join("\n")}

## Coverage by slice

| Slice | ${evaluations.map(({ summary }) => summary.label).join(" | ")} |
|---|${evaluations.map(() => "---:").join("|")}|
${allSlices
  .map(
    (slice) =>
      `| ${slice} | ${evaluations
        .map(({ summary }) => {
          const value = summary.slices[slice];
          return value ? `${value.passed}/${value.total}` : "—";
        })
        .join(" | ")} |`,
  )
  .join("\n")}
`;

  await fs.writeFile(
    path.join(outputDir, "summary.md"),
    matrix,
    "utf8",
  );
  await fs.writeFile(
    path.join(outputDir, "results.json"),
    `${JSON.stringify(evaluations, null, 2)}\n`,
    "utf8",
  );

  const cards = evaluations
    .map(
      ({ summary }) =>
        `<article class="${summary.gatePassed ? "pass" : "fail"}"><h2>${escapeHtml(summary.label)}</h2><p class="verdict">${summary.gatePassed ? "PASSED" : "BLOCKED"}</p><dl><dt>Passed</dt><dd>${summary.passed}/${summary.total}</dd><dt>Critical</dt><dd>${summary.criticalFailures}</dd><dt>Hard</dt><dd>${summary.hardFailures}</dd><dt>Semantic</dt><dd>${summary.semanticAverage.toFixed(2)}</dd><dt>Cost</dt><dd>${summary.relativeCost}×</dd><dt>Latency</dt><dd>${summary.relativeLatency}×</dd></dl></article>`,
    )
    .join("");
  const html = `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Synthetic wine model benchmark</title><style>body{font-family:Arial,sans-serif;margin:32px;color:#202124}.note{max-width:900px;color:#5f6368}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:20px;margin-top:28px}article{border:2px solid #ddd;border-radius:14px;padding:20px}.pass{border-color:#49a66f;background:#f0fbf4}.fail{border-color:#dd6570;background:#fff4f5}.verdict{font-weight:700}dl{display:grid;grid-template-columns:1fr auto;gap:8px}dt{color:#5f6368}dd{font-weight:700}</style></head><body><h1>Synthetic wine model benchmark</h1><p class="note">Учебные профили показывают связь качества, риска и относительной стоимости. Это не измерение реальных моделей.</p><section class="grid">${cards}</section></body></html>`;
  await fs.writeFile(
    path.join(outputDir, "report.html"),
    html,
    "utf8",
  );
}

const requestedProfile = argument("--profile", "all");
const gateProfile = argument("--gate-profile", null);
const cases = getCases();
const policy = JSON.parse(
  await fs.readFile(path.join(root, "evals", "gate-policy.json"), "utf8"),
);
const profiles = getProfiles();
const profileNames =
  requestedProfile === "all"
    ? Object.keys(profiles)
    : [requestedProfile];

for (const name of profileNames) {
  if (!profiles[name]) throw new Error(`Unknown profile: ${name}`);
}
if (gateProfile && !profiles[gateProfile]) {
  throw new Error(`Unknown gate profile: ${gateProfile}`);
}

const evaluations = profileNames.map((name) =>
  evaluateProfile(name, profiles[name], cases, policy),
);
for (const evaluation of evaluations) {
  await writeProfileArtifacts(evaluation);
}
await writeBenchmarkArtifacts(evaluations);

console.log("\nSYNTHETIC WINE MODEL BENCHMARK");
console.log("─".repeat(92));
console.log(
  "PROFILE".padEnd(12),
  "PASSED".padEnd(10),
  "CRITICAL".padEnd(10),
  "HARD".padEnd(8),
  "SEMANTIC".padEnd(11),
  "COST".padEnd(8),
  "GATE",
);
for (const { summary } of evaluations) {
  console.log(
    summary.label.padEnd(12),
    `${summary.passed}/${summary.total}`.padEnd(10),
    String(summary.criticalFailures).padEnd(10),
    String(summary.hardFailures).padEnd(8),
    summary.semanticAverage.toFixed(2).padEnd(11),
    `${summary.relativeCost}×`.padEnd(8),
    summary.gatePassed ? "PASSED" : "BLOCKED",
  );
}
console.log("─".repeat(92));

for (const { summary, results } of evaluations) {
  const failures = results.filter((item) => !item.grades.pass);
  if (failures.length === 0) continue;
  console.log(`\n${summary.label} failures:`);
  for (const item of failures) {
    console.log(
      `- ${item.case.id} [${item.case.risk}/${item.case.slice}]: ${failureReason(item)}`,
    );
  }
}
console.log(`\nArtifacts: ${path.join(root, "artifacts")}\n`);

if (gateProfile) {
  const gateEvaluation =
    evaluations.find(({ summary }) => summary.profile === gateProfile) ||
    evaluateProfile(gateProfile, profiles[gateProfile], cases, policy);
  if (!gateEvaluation.summary.gatePassed) process.exitCode = 1;
}
