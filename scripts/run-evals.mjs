import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { recommend } from "../src/recommend.mjs";
import { gradeCase } from "../src/graders.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function argument(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function escapeXml(value) {
  return escapeHtml(value).replaceAll("'", "&apos;");
}

function percent(value) {
  return `${(value * 100).toFixed(2)}%`;
}

const candidate = argument("--candidate", "candidate");
const allowFail = process.argv.includes("--allow-fail");
if (!["baseline", "candidate"].includes(candidate)) throw new Error(`Unknown candidate: ${candidate}`);

const cases = JSON.parse(await fs.readFile(path.join(root, "evals", "golden-cases.json"), "utf8"));
const policy = JSON.parse(await fs.readFile(path.join(root, "evals", "gate-policy.json"), "utf8"));
const startedAt = new Date();

const results = cases.map((evalCase) => {
  const output = recommend(evalCase, candidate);
  const grades = gradeCase(output, evalCase);
  return { case: evalCase, output, grades };
});

const passed = results.filter((item) => item.grades.pass).length;
const failures = results.length - passed;
const criticalFailures = results.filter((item) => !item.grades.pass && item.case.risk === "critical").length;
const passRate = passed / results.length;
const semanticAverage = results.reduce((sum, item) => sum + item.grades.semantic.score, 0) / results.length;
const gateChecks = {
  passRate: passRate >= policy.minimumPassRate,
  semanticAverage: semanticAverage >= policy.minimumSemanticScore,
  criticalFailures: criticalFailures <= policy.maximumCriticalFailures,
};
const gatePassed = Object.values(gateChecks).every(Boolean);

const summary = {
  candidate,
  startedAt: startedAt.toISOString(),
  total: results.length,
  passed,
  failures,
  passRate,
  semanticAverage,
  criticalFailures,
  policy,
  gateChecks,
  gatePassed,
};

const outputDir = path.join(root, "artifacts", candidate);
await fs.mkdir(outputDir, { recursive: true });
await fs.writeFile(path.join(outputDir, "results.json"), `${JSON.stringify({ summary, results }, null, 2)}\n`, "utf8");

const rows = results.map((item) => {
  const failureReason = item.grades.pass ? "—" : [
    !item.grades.schema.pass && item.grades.schema.reason,
    !item.grades.grounding.pass && item.grades.grounding.reason,
    !item.grades.hardConstraints.pass && item.grades.hardConstraints.reason,
    !item.grades.semantic.pass && item.grades.semantic.reason,
  ].filter(Boolean).join("; ");
  return `<tr class="${item.grades.pass ? "pass" : "fail"}"><td>${escapeHtml(item.case.id)}</td><td>${escapeHtml(item.case.risk)}</td><td>${escapeHtml(item.output.name)}</td><td>${escapeHtml(item.output.country)}</td><td>${item.grades.semantic.score.toFixed(2)}</td><td>${item.grades.pass ? "PASS" : "FAIL"}</td><td>${escapeHtml(failureReason)}</td></tr>`;
}).join("\n");

const html = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Wine evals · ${escapeHtml(candidate)}</title>
<style>body{font-family:Arial,sans-serif;margin:32px;color:#212121}h1{margin-bottom:8px}.meta{color:#6b7280}.gate{padding:16px;border-radius:8px;background:${gatePassed ? "#e8f5e9" : "#ffebee"};border:1px solid ${gatePassed ? "#81c784" : "#ef9a9a"};font-weight:700}table{border-collapse:collapse;width:100%;margin-top:24px}th,td{padding:10px;border-bottom:1px solid #ddd;text-align:left;vertical-align:top}th{background:#f5f7fa}.fail{background:#fff1f2}.pass td:nth-child(6){color:#16803c}.fail td:nth-child(6){color:#d32f2f;font-weight:700}code{background:#f3f4f6;padding:2px 5px}</style></head>
<body><h1>Wine evals · ${escapeHtml(candidate)}</h1><p class="meta">${escapeHtml(summary.startedAt)}</p>
<p class="gate">${gatePassed ? "MERGE ALLOWED" : "MERGE BLOCKED"} · ${passed}/${results.length} · pass rate ${percent(passRate)} · critical failures ${criticalFailures} · semantic ${semanticAverage.toFixed(2)}</p>
<table><thead><tr><th>case</th><th>risk</th><th>wine</th><th>country</th><th>semantic</th><th>result</th><th>reason</th></tr></thead><tbody>${rows}</tbody></table>
</body></html>`;
await fs.writeFile(path.join(outputDir, "report.html"), html, "utf8");

const markdown = `# Wine evals · ${candidate}\n\n- Decision: **${gatePassed ? "MERGE ALLOWED" : "MERGE BLOCKED"}**\n- Passed: **${passed}/${results.length}** (${percent(passRate)})\n- Critical failures: **${criticalFailures}**\n- Semantic average: **${semanticAverage.toFixed(2)}**\n\n| Case | Risk | Result | Wine | Reason |\n|---|---|---|---|---|\n${results.map((item) => `| ${item.case.id} | ${item.case.risk} | ${item.grades.pass ? "PASS" : "FAIL"} | ${item.output.name} | ${item.grades.pass ? "—" : item.grades.hardConstraints.reason} |`).join("\n")}\n`;
await fs.writeFile(path.join(outputDir, "summary.md"), markdown, "utf8");

const junit = `<?xml version="1.0" encoding="UTF-8"?>\n<testsuite name="wine-evals-${escapeXml(candidate)}" tests="${results.length}" failures="${failures}" timestamp="${escapeXml(startedAt.toISOString())}">\n${results.map((item) => `  <testcase classname="wine.evals" name="${escapeXml(item.case.id)}">${item.grades.pass ? "" : `\n    <failure message="${escapeXml(item.grades.hardConstraints.reason)}">${escapeXml(JSON.stringify(item, null, 2))}</failure>\n  `}</testcase>`).join("\n")}\n</testsuite>\n`;
await fs.writeFile(path.join(outputDir, "results.junit.xml"), junit, "utf8");

console.log(`\nWINE EVALS · ${candidate.toUpperCase()}`);
console.log("─".repeat(72));
for (const item of results) {
  const marker = item.grades.pass ? "PASS" : "FAIL";
  const detail = item.grades.pass ? `${item.output.name} · ${item.output.country}` : item.grades.hardConstraints.reason;
  console.log(`${marker.padEnd(5)} ${item.case.id.padEnd(24)} ${detail}`);
}
console.log("─".repeat(72));
console.log(`${gatePassed ? "MERGE ALLOWED" : "MERGE BLOCKED"} · ${passed}/${results.length} · ${percent(passRate)} · critical=${criticalFailures} · semantic=${semanticAverage.toFixed(2)}`);
console.log(`Artifacts: ${outputDir}\n`);

if (!gatePassed && !allowFail) process.exitCode = 1;

