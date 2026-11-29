import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { checkBrief } from "../src/check.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FIX = path.join(ROOT, "fixtures");
const REPO = path.join(FIX, "repo");

function read(name: string): string {
  return fs.readFileSync(path.join(FIX, name), "utf8");
}

test("good brief is READY with all dimensions present", () => {
  const result = checkBrief(read("good.md"), "fixtures/good.md", { repo: REPO });
  assert.equal(result.ready, true);
  assert.equal(result.exitCode, 0);
  assert.equal(result.score, 100);
  for (const d of result.dimensions) assert.equal(d.verdict, "present", d.id);
  assert.deepEqual(result.findings, []);
});

test("vague one-liner is NOT READY with named gaps", () => {
  const result = checkBrief(read("vague.md"), "fixtures/vague.md", { repo: REPO });
  assert.equal(result.ready, false);
  assert.equal(result.exitCode, 1);
  const byId = new Map(result.dimensions.map((d) => [d.id, d.verdict]));
  assert.equal(byId.get("goal"), "vague");
  assert.equal(byId.get("scope"), "missing");
  assert.equal(byId.get("acceptance"), "missing");
  assert.equal(byId.get("constraints"), "missing");
  assert.equal(byId.get("context"), "missing");
  assert.equal(byId.get("examples"), "missing");
  assert.ok(result.findings.some((f) => f.kind === "short-brief"));
});

test("over-constrained brief warns but stays READY", () => {
  const result = checkBrief(read("overconstrained.md"), "fixtures/overconstrained.md", { repo: REPO });
  assert.equal(result.ready, true);
  assert.equal(result.exitCode, 0);
  assert.ok(result.findings.some((f) => f.kind === "over-constrained" && f.severity === "warning"));
});

test("contradictory brief fails on the contradiction", () => {
  const result = checkBrief(read("contradiction.md"), "fixtures/contradiction.md", { repo: REPO });
  assert.equal(result.ready, false);
  assert.equal(result.exitCode, 1);
  const f = result.findings.find((x) => x.kind === "contradiction");
  assert.ok(f);
  assert.match(f.message, /src\/auth\.ts/);
});

test("unresolved references fail and name the missing file and symbol", () => {
  const result = checkBrief(read("unresolved.md"), "fixtures/unresolved.md", { repo: REPO });
  assert.equal(result.ready, false);
  const unresolved = result.findings.filter((f) => f.kind === "unresolved").map((f) => f.message);
  assert.ok(unresolved.some((m) => m.includes("src/billing.ts")));
  assert.ok(unresolved.some((m) => m.includes("chargeCard")));
});

test("no-repo mode grades naming without repo errors", () => {
  const result = checkBrief(read("unresolved.md"), "fixtures/unresolved.md", { noRepo: true });
  assert.ok(!result.findings.some((f) => f.kind === "unresolved"));
  const byId = new Map(result.dimensions.map((d) => [d.id, d.verdict]));
  assert.equal(byId.get("scope"), "present");
});

test("fail-on vague is stricter than fail-on missing", () => {
  const vague = checkBrief(read("vague.md"), "fixtures/vague.md", { repo: REPO, failOn: "vague" });
  assert.equal(vague.ready, false);
  assert.ok(vague.score < 50);
});

test("required list gates only the named dimensions", () => {
  const result = checkBrief("Fix the login bug", "inline", { repo: REPO, required: ["examples"] });
  // Only examples gates: it is missing, so still not ready — but goal/scope
  // being vague/missing must not matter here.
  assert.equal(result.ready, false);
  const onlyExamples = checkBrief(
    "## Goal\n\nUsers should be able to log in.\n\n## Example\n\n`curl /login` → 200\n",
    "inline",
    { repo: REPO, required: ["examples"], noRepo: true },
  );
  assert.equal(onlyExamples.ready, true);
});

test("'never' as a temporal adverb is not a constraint", () => {
  const raw = [
    "# Task",
    "",
    "## Goal",
    "Users should be able to pay by card at checkout.",
    "",
    "## Context",
    "Currently checkout only supports bank transfer, because card payments were never wired up.",
  ].join("\n");
  const result = checkBrief(raw, "inline", { noRepo: true, required: [] });
  const constraints = result.dimensions.find((d) => d.id === "constraints");
  assert.equal(constraints?.verdict, "missing");
});

test("secrets in quoted evidence are redacted", () => {
  const raw = [
    "# Task",
    "",
    "## Goal",
    "Users should be able to log in with api_key=sk-abcdefghijklmnop after the fix.",
    "",
    "## Scope",
    "Touch `src/auth.ts`.",
    "",
    "## Acceptance",
    "Run `npm test` — all tests pass.",
  ].join("\n");
  const result = checkBrief(raw, "inline", { repo: REPO });
  const goal = result.dimensions.find((d) => d.id === "goal");
  assert.ok(goal?.evidence);
  assert.doesNotMatch(goal.evidence, /sk-abcdefghijklmnop/);
  assert.match(goal.evidence, /REDACTED/);
});
