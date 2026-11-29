import assert from "node:assert/strict";
import { test } from "node:test";
import { parseBrief, sectionContent } from "../src/brief.js";

test("parseBrief splits sections and counts words", () => {
  const brief = parseBrief("# Task\n\n## Goal\n\nShip the thing.\n\n## Scope\n\nTouch `src/a.ts`.\n");
  assert.equal(brief.sections.length, 3);
  assert.equal(brief.sections[1].heading, "Goal");
  assert.equal(sectionContent(brief, /^goal/i)[0], "Ship the thing.");
  assert.ok(brief.wordCount > 5);
});

test("parseBrief extracts path and symbol references", () => {
  const brief = parseBrief("Refactor the `login` function in `src/auth.ts` and in src/cart.ts too.");
  const paths = brief.references.filter((r) => r.kind === "path").map((r) => r.text);
  const symbols = brief.references.filter((r) => r.kind === "symbol").map((r) => r.text);
  assert.deepEqual(paths.sort(), ["src/auth.ts", "src/cart.ts"]);
  assert.deepEqual(symbols, ["login"]);
});

test("parseBrief deduplicates references and skips code fences", () => {
  const brief = parseBrief("Touch `src/a.ts`.\n\n```\n`src/b.ts` inside a fence\n```\n\nTouch `src/a.ts` again.\n");
  assert.deepEqual(brief.references.map((r) => r.text), ["src/a.ts"]);
  assert.equal(brief.codeFences.length, 1);
  assert.equal(brief.codeFences[0].lines[0], "`src/b.ts` inside a fence");
});

test("parseBrief ignores non-identifier backticks", () => {
  const brief = parseBrief("Run `npm test` and then check the `login` flow.");
  assert.deepEqual(brief.references.map((r) => r.text), ["login"]);
});
