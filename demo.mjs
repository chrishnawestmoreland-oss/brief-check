// Demo: run brief-check against each fixture brief and show the verdicts.
// Run with `npm run demo` (builds first via pretest? no — run `npm run build` first).
import { spawnSync } from "node:child_process";
import * as path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(ROOT, "dist", "src", "cli.js");
const FIX = path.join(ROOT, "fixtures");
const REPO = path.join(FIX, "repo");

function run(title, args) {
  console.log(`\n$ ${title}`);
  console.log("─".repeat(64));
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: ROOT, encoding: "utf8" });
  process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  console.log(`(exit ${r.status})`);
}

run("brief-check check fixtures/good.md --repo fixtures/repo", [
  "check", path.join(FIX, "good.md"), "--repo", REPO,
]);
run("brief-check check fixtures/vague.md --repo fixtures/repo", [
  "check", path.join(FIX, "vague.md"), "--repo", REPO,
]);
run("brief-check check fixtures/unresolved.md --repo fixtures/repo", [
  "check", path.join(FIX, "unresolved.md"), "--repo", REPO,
]);
run("brief-check check fixtures/overconstrained.md --repo fixtures/repo", [
  "check", path.join(FIX, "overconstrained.md"), "--repo", REPO,
]);
