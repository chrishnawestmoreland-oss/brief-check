import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { defaultConfig, loadConfig } from "../src/config.js";
import { redact } from "../src/redact.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const CLI = path.join(ROOT, "dist", "src", "cli.js");
const FIX = path.join(ROOT, "fixtures");

function runCli(args: string[], cwd: string): { status: number | null; stdout: string; stderr: string } {
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: "utf8" });
  return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "" };
}

test("redact hides common secret shapes", () => {
  assert.equal(redact("key sk-abcdefghijklmnop here"), "key [REDACTED] here");
  assert.equal(redact("token ghp_1234567890abcdefghij"), "token [REDACTED]");
  assert.equal(redact('password="hunter2"'), "password=[REDACTED]");
  assert.equal(redact("nothing secret here"), "nothing secret here");
});

test("loadConfig returns defaults with no config file", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "brief-check-cfg-"));
  try {
    const { config, path: found } = loadConfig(dir);
    assert.equal(found, null);
    assert.deepEqual(config, defaultConfig());
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("loadConfig honours a custom config and ignores unknown dimensions", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "brief-check-cfg-"));
  try {
    fs.writeFileSync(
      path.join(dir, ".brief-check.json"),
      JSON.stringify({ required: ["goal", "nope"], failOn: "vague", minWords: 10 }),
    );
    const { config } = loadConfig(dir);
    assert.deepEqual(config.required, ["goal"]);
    assert.equal(config.failOn, "vague");
    assert.equal(config.minWords, 10);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI: good brief exits 0, vague brief exits 1", () => {
  const good = runCli(["check", path.join(FIX, "good.md"), "--repo", path.join(FIX, "repo")], ROOT);
  assert.equal(good.status, 0, good.stdout + good.stderr);
  assert.match(good.stdout, /READY/);
  const vague = runCli(["check", path.join(FIX, "vague.md"), "--repo", path.join(FIX, "repo")], ROOT);
  assert.equal(vague.status, 1);
  assert.match(vague.stdout, /NOT READY/);
  assert.match(vague.stdout, /missing/);
});

test("CLI: --format json parses and carries the verdicts", () => {
  const r = runCli(
    ["check", path.join(FIX, "good.md"), "--repo", path.join(FIX, "repo"), "--format", "json"],
    ROOT,
  );
  assert.equal(r.status, 0);
  const parsed = JSON.parse(r.stdout) as { ready: boolean; score: number; dimensions: Array<{ id: string; verdict: string }> };
  assert.equal(parsed.ready, true);
  assert.equal(parsed.score, 100);
  assert.equal(parsed.dimensions.length, 6);
});

test("CLI: contradiction exits 1 and names the file", () => {
  const r = runCli(["check", path.join(FIX, "contradiction.md"), "--repo", path.join(FIX, "repo")], ROOT);
  assert.equal(r.status, 1);
  assert.match(r.stdout, /Contradiction/);
  assert.match(r.stdout, /src\/auth\.ts/);
});

test("CLI: --help and --version exit 0", () => {
  assert.equal(runCli(["--help"], ROOT).status, 0);
  assert.match(runCli(["--version"], ROOT).stdout, /brief-check 0\.1\.0/);
});

test("CLI: unknown command exits 2", () => {
  assert.equal(runCli(["frobnicate"], ROOT).status, 2);
});

test("CLI: init scaffolds and refuses to overwrite without --force", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "brief-check-init-"));
  try {
    const first = runCli(["init"], dir);
    assert.equal(first.status, 0, first.stdout + first.stderr);
    assert.ok(fs.existsSync(path.join(dir, "TASK.md")));
    assert.ok(fs.existsSync(path.join(dir, ".brief-check.json")));
    assert.equal(runCli(["init"], dir).status, 2);
    assert.equal(runCli(["init", "--force"], dir).status, 0);
    // The scaffolded brief grades READY against an empty repo.
    const checked = runCli(["check", "TASK.md", "--repo", dir], dir);
    assert.equal(checked.status, 0, checked.stdout + checked.stderr);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("CLI: reads brief from stdin when no file is given", () => {
  const r = spawnSync(process.execPath, [CLI, "check", "--repo", path.join(FIX, "repo"), "--no-repo"], {
    cwd: ROOT,
    input: "Fix the login bug\n",
    encoding: "utf8",
  });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /NOT READY/);
});
