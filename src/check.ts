// The rubric. Six dimensions, graded from the brief's own text, plus
// findings that need the repo: unresolved references, contradictions, and
// over-constraint. The rubric is deliberately evidence-based: every verdict
// carries the line that earned it, so the author can see what the checker
// actually read.
//
// Grounding: Tang et al. (EMNLP 2026) found misread intent in 26.95% of
// 16,118 misalignment episodes from 20,574 real sessions, 44.10% of those
// traced to an underspecified instruction; a Google study of unsatisfactory
// code-editing prompts found five kinds of missing information — specifics,
// a plan, the location or scope of the change, codebase context, and the
// developer's intent. Ambig-SWE showed interactive clarification lifts
// resolution on underspecified tasks by up to 74%.

import { parseBrief, sectionContent, sectionExists, type Brief, type Reference } from "./brief.js";
import { evidence } from "./redact.js";
import { indexRepo, resolveReferences, type ResolvedReference } from "./repo.js";

export type Verdict = "present" | "vague" | "missing";
export type Severity = "error" | "warning";

export interface Dimension {
  id: string;
  label: string;
  verdict: Verdict;
  /** The line that earned the verdict, when one exists. */
  evidence?: string;
  suggestion: string;
}

export interface Finding {
  kind: "unresolved" | "contradiction" | "over-constrained" | "short-brief" | "unchecked-reference";
  severity: Severity;
  message: string;
  detail?: string;
}

export interface CheckResult {
  briefPath: string;
  repoRoot: string | null;
  ready: boolean;
  score: number; // 0..100, share of required dimensions present (vague counts half)
  dimensions: Dimension[];
  findings: Finding[];
  resolved: ResolvedReference[];
  wordCount: number;
  exitCode: 0 | 1 | 2;
}

export interface CheckOptions {
  repo?: string | null;
  /** Dimensions that gate readiness; others are reported but do not fail. */
  required?: string[];
  /** Fail when any required dimension is at or below this verdict. */
  failOn?: "missing" | "vague";
  minWords?: number;
  /** Skip repo linking entirely (no unresolved-reference findings). */
  noRepo?: boolean;
}

export const DIMENSIONS: Array<{ id: string; label: string; suggestion: string }> = [
  { id: "goal", label: "Goal — what must be true when done", suggestion: "State the outcome, not just the activity: \"Users should be able to …\" or a Goal section." },
  { id: "scope", label: "Scope — where the change lives", suggestion: "Name the files, modules or symbols involved, e.g. `src/auth.ts`, so the agent does not guess." },
  { id: "acceptance", label: "Acceptance — how success is proven", suggestion: "Add an Acceptance section: the command to run and the expected result." },
  { id: "constraints", label: "Constraints — what must not change", suggestion: "Say what is out of scope or must not be touched, e.g. \"Do not modify `src/cart.ts`\"." },
  { id: "context", label: "Context — why this matters", suggestion: "Add one or two sentences of why: who is affected, what happens today." },
  { id: "examples", label: "Example — a concrete case", suggestion: "Give one concrete example: input → output, an error message, or a code sketch." },
];

const GOAL_HEADING = /^(goal|objective|outcome|problem|what to do|desired outcome|definition of done)\b/i;
const SCOPE_HEADING = /^(scope|files|where|area|location|modules?)\b/i;
const ACCEPT_HEADING = /^(acceptance( criteria)?|done when|definition of done|verification|how to verify|tests?|expected (result|behaviou?r))\b/i;
const CONSTRAINT_HEADING = /^(constraints?|out of scope|non-goals?|limits?|do not|must not)\b/i;
const CONTEXT_HEADING = /^(context|background|why|motivation|problem)\b/i;
const EXAMPLE_HEADING = /^(examples?|e\.g\.|concrete (case|example))\b/i;

const OUTCOME_RE = /\bso that\b|\bshould\b[^.!?]{0,120}\b(when|after|before|if|so that)\b|\bmust\b[^.!?]{0,80}\b(be|return|show|support|allow|prevent|reject|handle)\b/i;
const TASK_RE = /^(fix|add|implement|create|update|refactor|remove|change|build|write|make|support|allow|prevent|handle|migrate|rename|delete)\b/i;
const VERIFY_RE = /\b(run|execute)\s+(`[^`]+`|npm|npx|pytest|go test|cargo test|make test)\b|\btest(s|ing)?\b[^.!?]{0,60}\b(pass|green|succeed)\b|\bexpected\b[^.!?]{0,80}\b(return|render|show|equal|be)\b|\bshould\b[^.!?]{0,60}\b(return|render|equal|throw|respond)\b/i;
const GENERIC_VERIFY_RE = /\b(make sure|test it|check (it|that)|verify (it|that)|works? (correctly|as expected))\b/i;
const CONSTRAINT_RE = /\b(don't|do not|must not|mustn't|avoid|out of scope|leave (it|this|that|them) (alone|untouched|as is)|do not (touch|modify|change|edit|delete)|don't (touch|modify|change|edit|delete)|never (touch|modify|change|edit|delete|use|call|add|remove|deploy|ship|commit|merge|run|push))\b/i;
const CONTEXT_RE = /\b(because|so that|currently|users? (need|want|can't|cannot|are locked|hit|see)|the problem is|today,? (users?|we)|right now)\b/i;
const EXAMPLE_RE = /\b(e\.g\.|for example|example:?)\b|→|=>|input\b[^.!?]{0,40}\boutput\b/i;
const DENY_RE = /\b(don't|do not|must not|mustn't|avoid|leave (it|this|that|them) (alone|untouched|as is)|do not (touch|modify|change|edit|delete)|don't (touch|modify|change|edit|delete)|never (touch|modify|change|edit|delete|use|call|add|remove|deploy|ship|commit|merge|run|push))\b/i;
const ALLOW_RE = /\b(create|modify|update|change|refactor|edit|rewrite|delete|remove|add|move|rename)\b/i;
const STEP_LINE = /^\s*(\d+[.)]|[-*+])\s+\S/;
const MICRO_STEP_RE = /`[^`]+`|\b(set|name|call|assign|declare|use a|use an)\b[^.!?]{0,60}\b(to|=|as)\b/i;

function firstLineMatching(lines: string[], re: RegExp): string | undefined {
  return lines.find((l) => re.test(l));
}

function checkGoal(brief: Brief): Dimension {
  const base = DIMENSIONS[0];
  const content = sectionContent(brief, GOAL_HEADING);
  if (content.length > 0) {
    return { ...base, verdict: "present", evidence: evidence(content[0]) };
  }
  const hit = firstLineMatching(brief.sentences, OUTCOME_RE);
  if (hit) return { ...base, verdict: "present", evidence: evidence(hit) };
  const task = firstLineMatching(brief.sentences, TASK_RE);
  if (task) return { ...base, verdict: "vague", evidence: evidence(task) };
  if (brief.wordCount >= 10) {
    return { ...base, verdict: "vague", evidence: evidence(brief.sentences[0] ?? brief.lines[0] ?? "") };
  }
  return { ...base, verdict: "missing" };
}

function checkScope(brief: Brief, resolved: ResolvedReference[], linked: boolean): Dimension {
  const base = DIMENSIONS[1];
  const headingContent = sectionContent(brief, SCOPE_HEADING);
  const named = brief.references.length;
  const resolvedCount = resolved.filter((r) => r.resolution === "resolved").length;
  if (named > 0 && (!linked || resolvedCount > 0)) {
    const ref = resolved.find((r) => r.resolution === "resolved") ?? brief.references[0];
    return { ...base, verdict: "present", evidence: evidence(brief.lines[ref.line - 1] ?? ref.text) };
  }
  if (headingContent.length > 0) {
    return { ...base, verdict: "vague", evidence: evidence(headingContent[0]) };
  }
  if (named > 0) {
    // Named locations, none of which resolve — the unresolved finding says why.
    const ref = brief.references[0];
    return { ...base, verdict: "vague", evidence: evidence(brief.lines[ref.line - 1] ?? ref.text) };
  }
  return { ...base, verdict: "missing" };
}

function checkAcceptance(brief: Brief): Dimension {
  const base = DIMENSIONS[2];
  const content = sectionContent(brief, ACCEPT_HEADING);
  if (content.length > 0) return { ...base, verdict: "present", evidence: evidence(content[0]) };
  const hit = firstLineMatching(brief.sentences, VERIFY_RE);
  if (hit) return { ...base, verdict: "present", evidence: evidence(hit) };
  const generic = firstLineMatching(brief.sentences, GENERIC_VERIFY_RE);
  if (generic) return { ...base, verdict: "vague", evidence: evidence(generic) };
  return { ...base, verdict: "missing" };
}

function checkConstraints(brief: Brief): Dimension {
  const base = DIMENSIONS[3];
  const content = sectionContent(brief, CONSTRAINT_HEADING);
  if (content.length > 0) return { ...base, verdict: "present", evidence: evidence(content[0]) };
  const hit = firstLineMatching(brief.sentences, CONSTRAINT_RE);
  if (hit) return { ...base, verdict: "present", evidence: evidence(hit) };
  return { ...base, verdict: "missing" };
}

function checkContext(brief: Brief): Dimension {
  const base = DIMENSIONS[4];
  const content = sectionContent(brief, CONTEXT_HEADING);
  if (content.length > 0) return { ...base, verdict: "present", evidence: evidence(content[0]) };
  const hit = firstLineMatching(brief.sentences, CONTEXT_RE);
  if (hit) return { ...base, verdict: "present", evidence: evidence(hit) };
  return { ...base, verdict: "missing" };
}

function checkExamples(brief: Brief): Dimension {
  const base = DIMENSIONS[5];
  const content = sectionContent(brief, EXAMPLE_HEADING);
  if (content.length > 0) return { ...base, verdict: "present", evidence: evidence(content[0]) };
  if (brief.codeFences.length > 0) {
    const fence = brief.codeFences[0];
    return { ...base, verdict: "present", evidence: evidence(fence.lines[0] ?? "(code example)") };
  }
  const hit = firstLineMatching(brief.sentences, EXAMPLE_RE);
  if (hit) return { ...base, verdict: "present", evidence: evidence(hit) };
  return { ...base, verdict: "missing" };
}

function findContradictions(brief: Brief): Finding[] {
  const denied = new Map<string, string>();
  const allowed = new Map<string, string>();
  // Classify each reference by the clause it sits in, so one line can both
  // allow one file ("Refactor `a.ts` but do not touch `b.ts`") and deny another.
  // Uses every occurrence, not the deduplicated list: a file named twice —
  // once to change, once not to touch — is exactly the contradiction.
  for (const ref of brief.occurrences) {
    const line = brief.lines[ref.line - 1] ?? "";
    const clauses = line.split(/\bbut\b|,|;|\band\b/i);
    for (const clause of clauses) {
      if (!clause.includes(ref.text)) continue;
      if (DENY_RE.test(clause)) denied.set(ref.text, line);
      else if (ALLOW_RE.test(clause)) allowed.set(ref.text, line);
    }
  }
  const out: Finding[] = [];
  for (const [text, denyLine] of denied) {
    if (allowed.has(text)) {
      out.push({
        kind: "contradiction",
        severity: "error",
        message: `Contradiction: \`${text}\` is both to change and not to touch.`,
        detail: `Do not touch: "${evidence(denyLine)}" — but also: "${evidence(allowed.get(text) as string)}"`,
      });
    }
  }
  return out;
}

function findOverConstraint(brief: Brief): Finding[] {
  const microSteps: string[] = [];
  for (const line of brief.lines) {
    if (STEP_LINE.test(line) && MICRO_STEP_RE.test(line)) microSteps.push(line.trim());
  }
  const longFences = brief.codeFences.filter((f) => f.lines.length > 15);
  if (microSteps.length >= 4) {
    return [{
      kind: "over-constrained",
      severity: "warning",
      message: `Over-constrained: ${microSteps.length} step-by-step micro-instructions dictate the implementation instead of the outcome.`,
      detail: `e.g. "${evidence(microSteps[0])}". Describe the goal and constraints; let the agent choose variable names and control flow.`,
    }];
  }
  if (longFences.length > 0) {
    return [{
      kind: "over-constrained",
      severity: "warning",
      message: `Over-constrained: a ${longFences[0].lines.length}-line code block prescribes the implementation.`,
      detail: "A short sketch is an example; a full function body is a transcription task. State the expected behaviour instead.",
    }];
  }
  return [];
}

export function checkBrief(raw: string, briefPath: string, options: CheckOptions = {}): CheckResult {
  const brief = parseBrief(raw);
  const required = options.required ?? ["goal", "scope", "acceptance"];
  const failOn = options.failOn ?? "missing";
  const minWords = options.minWords ?? 40;

  let resolved: ResolvedReference[] = [];
  let repoRoot: string | null = null;
  let linked = false;
  const findings: Finding[] = [];

  if (!options.noRepo && brief.references.length > 0) {
    try {
      const index = indexRepo(options.repo ?? process.cwd());
      repoRoot = index.root;
      resolved = resolveReferences(index, brief.references);
      linked = true;
      for (const ref of resolved) {
        if (ref.resolution === "unresolved") {
          findings.push({
            kind: "unresolved",
            severity: "error",
            message: `Unresolved reference: \`${ref.text}\` (${ref.kind}) is named in the brief but does not exist in the repo.`,
            detail: `Line ${ref.line}. The agent would have to guess which file or symbol you meant.`,
          });
        } else if (ref.resolution === "unchecked") {
          findings.push({
            kind: "unchecked-reference",
            severity: "warning",
            message: `Could not verify symbol \`${ref.text}\` against the repo.`,
            detail: `Line ${ref.line}. Repo search failed; treated as unknown, not as missing.`,
          });
        }
      }
    } catch {
      // Repo unreadable: report the dimensions without repo linking.
      repoRoot = null;
      resolved = brief.references.map((r) => ({ ...r, resolution: "unchecked" as const }));
    }
  } else if (!options.noRepo) {
    // No references at all: still record the repo root for the report.
    try {
      repoRoot = indexRepo(options.repo ?? process.cwd()).root;
    } catch {
      repoRoot = null;
    }
  }

  const dimensions: Dimension[] = [
    checkGoal(brief),
    checkScope(brief, resolved, linked),
    checkAcceptance(brief),
    checkConstraints(brief),
    checkContext(brief),
    checkExamples(brief),
  ];

  findings.push(...findContradictions(brief));
  findings.push(...findOverConstraint(brief));
  if (brief.wordCount > 0 && brief.wordCount < minWords) {
    findings.push({
      kind: "short-brief",
      severity: "warning",
      message: `Brief is very short (${brief.wordCount} words, minimum ${minWords}).`,
      detail: "Short briefs compress intent the agent cannot recover. Add goal, scope and acceptance.",
    });
  }

  const score = scoreDimensions(dimensions, required);
  const failingDimensions = dimensions.filter(
    (d) => required.includes(d.id) && (d.verdict === "missing" || (failOn === "vague" && d.verdict === "vague")),
  );
  const errors = findings.filter((f) => f.severity === "error");
  const ready = failingDimensions.length === 0 && errors.length === 0;
  return {
    briefPath,
    repoRoot,
    ready,
    score,
    dimensions,
    findings,
    resolved,
    wordCount: brief.wordCount,
    exitCode: ready ? 0 : 1,
  };
}

function scoreDimensions(dimensions: Dimension[], required: string[]): number {
  const gated = dimensions.filter((d) => required.includes(d.id));
  if (gated.length === 0) return 100;
  let points = 0;
  for (const d of gated) {
    if (d.verdict === "present") points += 1;
    else if (d.verdict === "vague") points += 0.5;
  }
  return Math.round((points / gated.length) * 100);
}

/** Re-export for tests. */
export { parseBrief };
export type { Brief, Reference };
export { sectionExists };
