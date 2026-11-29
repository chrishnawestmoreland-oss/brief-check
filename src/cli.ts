#!/usr/bin/env node
// brief-check — audit a task brief before a coding agent sees it.
// Usage: brief-check check [BRIEF.md] [--repo DIR] [--format text|json|markdown]
//        brief-check init [--force]

import * as fs from "node:fs";
import * as path from "node:path";
import { checkBrief } from "./check.js";
import { INIT_BRIEF, INIT_CONFIG, loadConfig } from "./config.js";
import { render, type Format } from "./report.js";

const VERSION = "0.1.0";

const HELP = `brief-check ${VERSION} — audit a task brief before handing it to a coding agent.

Usage:
  brief-check check [BRIEF] [options]   grade a brief (default file: TASK.md, BRIEF.md, brief.md, task.md; else stdin)
  brief-check init [--force]            scaffold TASK.md + .brief-check.json in the current directory
  brief-check --help | --version

Options:
  --repo DIR              repo the brief's files/symbols are checked against (default: config repo, else ".")
  --no-repo               skip repo linking (named files/symbols are not verified)
  --format text|json|markdown   output format (default: text)
  --fail-on missing|vague       fail when a required dimension is at or below this verdict (default: missing)
  --required a,b,c      dimensions that gate readiness (default: goal,scope,acceptance)
  --min-words N         warn when the brief is shorter than N words (default: 40)
  --output FILE         also write the report to FILE
  --force               init: overwrite existing TASK.md / .brief-check.json

Exit codes: 0 READY, 1 NOT READY, 2 usage error.
`;

const DEFAULT_FILES = ["TASK.md", "BRIEF.md", "brief.md", "task.md"];

function fail(message: string): never {
  process.stderr.write(`brief-check: ${message}\n`);
  process.exit(2);
}

interface Args {
  positional: string[];
  flags: Map<string, string | boolean>;
}

function parseArgs(argv: string[]): Args {
  const positional: string[] = [];
  const flags = new Map<string, string | boolean>();
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--") {
      positional.push(...argv.slice(i + 1));
      break;
    }
    if (arg.startsWith("--")) {
      const eq = arg.indexOf("=");
      const name = eq >= 0 ? arg.slice(2, eq) : arg.slice(2);
      if (eq >= 0) {
        flags.set(name, arg.slice(eq + 1));
      } else if (["no-repo", "force", "help", "version"].includes(name)) {
        flags.set(name, true);
      } else {
        const next = argv[i + 1];
        if (next === undefined || next.startsWith("--")) fail(`--${name} needs a value`);
        flags.set(name, next);
        i++;
      }
    } else if (arg.startsWith("-") && arg.length > 1) {
      fail(`unknown option ${arg}`);
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function readBriefInput(fileArg: string | undefined, repoDir: string): { raw: string; label: string } {
  if (fileArg) {
    const full = path.resolve(fileArg);
    if (!fs.existsSync(full)) fail(`brief file not found: ${fileArg}`);
    return { raw: fs.readFileSync(full, "utf8"), label: fileArg };
  }
  for (const name of DEFAULT_FILES) {
    const candidate = path.join(repoDir, name);
    if (fs.existsSync(candidate)) return { raw: fs.readFileSync(candidate, "utf8"), label: name };
  }
  if (!process.stdin.isTTY) {
    return { raw: fs.readFileSync(0, "utf8"), label: "(stdin)" };
  }
  fail("no brief file given and none of TASK.md, BRIEF.md, brief.md, task.md found; pass a file or pipe one on stdin");
}

function cmdInit(force: boolean): number {
  const briefPath = path.join(process.cwd(), "TASK.md");
  const configPath = path.join(process.cwd(), ".brief-check.json");
  for (const [p, content] of [
    [briefPath, INIT_BRIEF],
    [configPath, JSON.stringify(INIT_CONFIG, null, 2) + "\n"],
  ] as const) {
    if (fs.existsSync(p) && !force) {
      process.stderr.write(`brief-check: ${path.basename(p)} already exists (use --force to overwrite)\n`);
      return 2;
    }
    fs.writeFileSync(p, content);
    process.stdout.write(`wrote ${path.basename(p)}\n`);
  }
  return 0;
}

function cmdCheck(positional: string[], flags: Map<string, string | boolean>): number {
  const formatRaw = (flags.get("format") as string | undefined) ?? "text";
  if (!["text", "json", "markdown"].includes(formatRaw)) fail(`--format must be text, json or markdown`);
  const format = formatRaw as Format;
  const failOnRaw = (flags.get("fail-on") as string | undefined) ?? undefined;
  if (failOnRaw !== undefined && !["missing", "vague"].includes(failOnRaw)) {
    fail(`--fail-on must be missing or vague`);
  }
  const minWordsRaw = flags.get("min-words") as string | undefined;
  let minWords: number | undefined;
  if (minWordsRaw !== undefined) {
    minWords = Number(minWordsRaw);
    if (!Number.isInteger(minWords) || minWords < 0) fail(`--min-words must be a non-negative integer`);
  }
  const requiredRaw = flags.get("required") as string | undefined;
  const required = requiredRaw ? requiredRaw.split(",").map((s) => s.trim()).filter(Boolean) : undefined;

  let config;
  try {
    config = loadConfig(process.cwd()).config;
  } catch (e) {
    fail((e as Error).message);
  }
  const repoOpt = flags.get("repo") as string | undefined;
  const repo = repoOpt ?? config.repo;
  const { raw, label } = readBriefInput(positional[0], path.resolve(repo));

  const result = checkBrief(raw, label, {
    repo,
    required: required ?? config.required,
    failOn: (failOnRaw as "missing" | "vague" | undefined) ?? config.failOn,
    minWords: minWords ?? config.minWords,
    noRepo: flags.get("no-repo") === true,
  });
  const out = render(result, format);
  process.stdout.write(out);
  const outputFile = flags.get("output") as string | undefined;
  if (outputFile) fs.writeFileSync(outputFile, out);
  return result.exitCode;
}

export function main(argv: string[]): number {
  const [cmd, ...rest] = argv;
  if (cmd === undefined || cmd === "--help" || cmd === "-h") {
    process.stdout.write(HELP);
    return 0;
  }
  if (cmd === "--version" || cmd === "-V") {
    process.stdout.write(`brief-check ${VERSION}\n`);
    return 0;
  }
  if (cmd === "init") {
    const { flags } = parseArgs(rest);
    return cmdInit(flags.get("force") === true);
  }
  if (cmd === "check") {
    const { positional, flags } = parseArgs(rest);
    if (flags.get("help") === true) {
      process.stdout.write(HELP);
      return 0;
    }
    if (positional.length > 1) fail("check takes at most one brief file");
    return cmdCheck(positional, flags);
  }
  fail(`unknown command ${cmd} (try --help)`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  process.exit(main(process.argv.slice(2)));
}
