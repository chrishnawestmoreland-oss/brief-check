// `.brief-check.json` — which dimensions gate readiness, how strict the
// gate is, and how short is too short. Searched upward from the repo root,
// then the current directory.

import * as fs from "node:fs";
import * as path from "node:path";
import { DIMENSIONS } from "./check.js";

export interface BriefCheckConfig {
  required?: string[];
  failOn?: "missing" | "vague";
  minWords?: number;
  repo?: string;
}

export const CONFIG_NAME = ".brief-check.json";

export function defaultConfig(): Required<BriefCheckConfig> {
  return {
    required: ["goal", "scope", "acceptance"],
    failOn: "missing",
    minWords: 40,
    repo: ".",
  };
}

export function findConfig(startDir: string): string | null {
  let dir = path.resolve(startDir);
  for (;;) {
    const candidate = path.join(dir, CONFIG_NAME);
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

export function loadConfig(startDir: string): { config: Required<BriefCheckConfig>; path: string | null } {
  const found = findConfig(startDir);
  const base = defaultConfig();
  if (!found) return { config: base, path: null };
  let parsed: BriefCheckConfig;
  try {
    parsed = JSON.parse(fs.readFileSync(found, "utf8")) as BriefCheckConfig;
  } catch (e) {
    throw new Error(`Cannot parse ${found}: ${(e as Error).message}`);
  }
  const known = new Set(DIMENSIONS.map((d) => d.id));
  const required = (parsed.required ?? base.required).filter((id) => known.has(id));
  return {
    config: {
      required: required.length > 0 ? required : base.required,
      failOn: parsed.failOn === "vague" ? "vague" : "missing",
      minWords: typeof parsed.minWords === "number" && parsed.minWords >= 0 ? Math.floor(parsed.minWords) : base.minWords,
      repo: typeof parsed.repo === "string" && parsed.repo.length > 0 ? parsed.repo : base.repo,
    },
    path: found,
  };
}

export const INIT_CONFIG: BriefCheckConfig = {
  required: ["goal", "scope", "acceptance"],
  failOn: "missing",
  minWords: 40,
  repo: ".",
};

export const INIT_BRIEF = `# Task

## Goal
<!-- What must be true when this is done, in one or two sentences. Who uses the result? -->
Users should be able to ...

## Scope
<!-- Which files, modules or symbols change. Name them exactly, e.g. \`src/auth.ts\`. -->
- \`src/...\`

## Acceptance
<!-- How success is proven: the command to run and the expected result. -->
- Run \`npm test\` — all tests pass.
- ...

## Constraints
<!-- What must not change, and what is out of scope. -->
- Do not modify \`...\`.

## Context
<!-- Why this matters: who is affected, what happens today. -->
Currently ...

## Example
<!-- One concrete case: input → output, an error message, or a short sketch. -->
\`\`\`
...
\`\`\`
`;
