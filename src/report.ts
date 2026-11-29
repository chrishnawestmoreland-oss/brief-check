// Render a CheckResult as human-readable text, JSON, or Markdown.
// All quoted evidence passes through redact() in check.ts already; the
// renderers never print raw brief lines themselves.

import type { CheckResult, Dimension } from "./check.js";

export type Format = "text" | "json" | "markdown";

const MARK: Record<Dimension["verdict"], string> = {
  present: "✓ present",
  vague: "~ vague  ",
  missing: "✗ missing",
};

export function render(result: CheckResult, format: Format): string {
  if (format === "json") return JSON.stringify(result, null, 2) + "\n";
  if (format === "markdown") return renderMarkdown(result);
  return renderText(result);
}

function renderText(result: CheckResult): string {
  const lines: string[] = [];
  lines.push(`brief-check — ${result.briefPath}`);
  lines.push(
    result.ready
      ? `READY (score ${result.score}/100, ${result.wordCount} words)`
      : `NOT READY (score ${result.score}/100, ${result.wordCount} words)`,
  );
  if (result.repoRoot) lines.push(`repo: ${result.repoRoot}`);
  lines.push("");
  lines.push("Dimensions:");
  for (const d of result.dimensions) {
    lines.push(`  ${MARK[d.verdict]}  ${d.label}`);
    if (d.evidence) lines.push(`             evidence: "${d.evidence}"`);
    if (d.verdict !== "present") lines.push(`             fix: ${d.suggestion}`);
  }
  if (result.findings.length > 0) {
    lines.push("");
    lines.push("Findings:");
    for (const f of result.findings) {
      const tag = f.severity === "error" ? "ERROR  " : "warning";
      lines.push(`  [${tag}] ${f.message}`);
      if (f.detail) lines.push(`           ${f.detail}`);
    }
  }
  if (!result.ready) {
    lines.push("");
    lines.push("Fix the errors and the missing dimensions above, then re-run.");
  }
  return lines.join("\n") + "\n";
}

function renderMarkdown(result: CheckResult): string {
  const lines: string[] = [];
  lines.push(`# brief-check — ${result.briefPath}`);
  lines.push("");
  lines.push(result.ready ? `**READY** — score ${result.score}/100` : `**NOT READY** — score ${result.score}/100`);
  lines.push("");
  lines.push("| Dimension | Verdict | Evidence |");
  lines.push("|---|---|---|");
  for (const d of result.dimensions) {
    lines.push(`| ${d.label} | ${d.verdict} | ${d.evidence ? `"${d.evidence.replace(/\|/g, "\\|")}"` : "—"} |`);
  }
  if (result.findings.length > 0) {
    lines.push("");
    lines.push("## Findings");
    lines.push("");
    for (const f of result.findings) {
      lines.push(`- **${f.severity}** — ${f.message}`);
      if (f.detail) lines.push(`  - ${f.detail}`);
    }
  }
  const missing = result.dimensions.filter((d) => d.verdict !== "present");
  if (missing.length > 0) {
    lines.push("");
    lines.push("## Suggested fixes");
    lines.push("");
    for (const d of missing) lines.push(`- **${d.label}**: ${d.suggestion}`);
  }
  return lines.join("\n") + "\n";
}
