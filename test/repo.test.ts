import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { parseBrief } from "../src/brief.js";
import { indexRepo, resolveReferences } from "../src/repo.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const REPO = path.join(ROOT, "fixtures", "repo");

test("indexRepo walks a non-git directory and resolves paths", () => {
  const index = indexRepo(REPO);
  assert.equal(index.isGit, false);
  assert.ok(index.files.includes("src/auth.ts"));
  assert.ok(index.files.includes("src/cart.ts"));
  const brief = parseBrief("Touch `src/auth.ts` and `src/billing.ts`.");
  const resolved = resolveReferences(index, brief.references);
  const byText = new Map(resolved.map((r) => [r.text, r.resolution]));
  assert.equal(byText.get("src/auth.ts"), "resolved");
  assert.equal(byText.get("src/billing.ts"), "unresolved");
});

test("resolveReferences finds symbols by content scan", () => {
  const index = indexRepo(REPO);
  const brief = parseBrief("Use the `login` helper, not `chargeCard`.");
  const resolved = resolveReferences(index, brief.references);
  const byText = new Map(resolved.map((r) => [r.text, r.resolution]));
  assert.equal(byText.get("login"), "resolved");
  assert.equal(byText.get("chargeCard"), "unresolved");
});

test("indexRepo uses git ls-files in a real git repo", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "brief-check-repo-"));
  try {
    execFileSync("git", ["init", "-q", dir]);
    execFileSync("git", ["-C", dir, "config", "user.email", "test@example.com"]);
    execFileSync("git", ["-C", dir, "config", "user.name", "Test"]);
    fs.mkdirSync(path.join(dir, "src"), { recursive: true });
    fs.writeFileSync(path.join(dir, "src", "auth.ts"), "export function login() { return true; }\n");
    fs.writeFileSync(path.join(dir, "notes.md"), "# notes\n");
    execFileSync("git", ["-C", dir, "add", "."]);
    execFileSync("git", ["-C", dir, "commit", "-qm", "init"]);
    // An untracked file must not count as tracked.
    fs.writeFileSync(path.join(dir, "src", "draft.ts"), "export const x = 1;\n");
    const index = indexRepo(dir);
    assert.equal(index.isGit, true);
    assert.ok(index.files.includes("src/auth.ts"));
    assert.ok(!index.files.includes("src/draft.ts"));
    const brief = parseBrief("Change `src/auth.ts` and `src/draft.ts`, use `login`.");
    const resolved = resolveReferences(index, brief.references);
    const byText = new Map(resolved.map((r) => [r.text, r.resolution]));
    assert.equal(byText.get("src/auth.ts"), "resolved");
    // draft.ts exists on disk but is untracked: path resolution falls back
    // to fs.existsSync, so it still resolves — documented behaviour.
    assert.equal(byText.get("src/draft.ts"), "resolved");
    assert.equal(byText.get("login"), "resolved");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
