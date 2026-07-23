import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function run(args) {
  const result = spawnSync(process.execPath, args, { cwd: root, stdio: "inherit" });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

console.log("\n1/2 BASELINE · ожидаем красный quality gate\n");
run(["scripts/run-evals.mjs", "--candidate", "baseline", "--allow-fail"]);
console.log("\n2/2 CANDIDATE · ожидаем зелёный quality gate\n");
run(["scripts/run-evals.mjs", "--candidate", "candidate"]);
console.log("Откройте artifacts/baseline/report.html и artifacts/candidate/report.html для сравнения.\n");

