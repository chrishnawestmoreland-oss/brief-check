// Parse a task brief (Markdown or plain text) into sections, sentences and
// the files / symbols it names, so the rubric can grade it deterministically.

export interface Section {
  heading: string;
  level: number;
  lines: string[];
}

export interface Reference {
  /** The literal text as written, e.g. "src/auth.ts" or "login". */
  text: string;
  kind: "path" | "symbol";
  line: number;
}

export interface Brief {
  raw: string;
  lines: string[];
  sections: Section[];
  sentences: string[];
  references: Reference[];
  /** Every occurrence, including repeats — needed to spot contradictions. */
  occurrences: Reference[];
  wordCount: number;
  codeFences: Array<{ lang: string; lines: string[]; startLine: number }>;
}

const HEADING = /^(#{1,6})\s+(.*\S)\s*$/;
const PATH_EXT = /\.(ts|tsx|js|jsx|mjs|cjs|py|go|rs|rb|java|kt|swift|md|json|yaml|yml|toml|css|scss|html|sh|sql|vue|svelte)\b/;
const PATH_LIKE = /(?:^|[\s"'(`])([A-Za-z0-9_.\-][A-Za-z0-9_.\-/]*\/[A-Za-z0-9_.\-/]+)/g;
const BACKTICK = /`([^`\n]+)`/g;
const IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

export function parseBrief(raw: string): Brief {
  // HTML comments are author notes, not brief content: strip them so they
  // can never count as evidence or carry references (templates use them).
  const lines = raw
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.replace(/<!--.*?-->/g, ""));
  const sections: Section[] = [];
  let current: Section | null = null;
  const codeFences: Brief["codeFences"] = [];
  let fence: { lang: string; lines: string[]; startLine: number } | null = null;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fenceMatch = /^```(\S*)\s*$/.exec(line);
    if (fenceMatch) {
      if (fence) {
        codeFences.push(fence);
        fence = null;
      } else {
        fence = { lang: fenceMatch[1] ?? "", lines: [], startLine: i + 1 };
      }
      continue;
    }
    if (fence) {
      fence.lines.push(line);
      continue;
    }
    const heading = HEADING.exec(line);
    if (heading) {
      current = { heading: heading[2].trim(), level: heading[1].length, lines: [] };
      sections.push(current);
    } else if (current) {
      current.lines.push(line);
    }
  }
  if (fence) codeFences.push(fence);

  const sentences: string[] = [];
  let inFence = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    if (!trimmed || trimmed.startsWith("#")) continue;
    // Strip list markers for sentence purposes, keep the content.
    const content = trimmed.replace(/^(\d+[.)]|[-*+])\s+/, "");
    for (const part of content.split(/(?<=[.!?])\s+/)) {
      const s = part.trim();
      if (s) sentences.push(s);
    }
  }

  const references: Reference[] = [];
  const occurrences: Reference[] = [];
  const seen = new Set<string>();
  const add = (text: string, kind: Reference["kind"], line: number) => {
    // Template placeholders (`src/...`, `<module>.ts`) are not references:
    // they name nothing, so grading them would punish scaffolds for being scaffolds.
    if (text.includes("...") || text.includes("<") || text.includes(">")) return;
    occurrences.push({ text, kind, line });
    const key = `${kind}:${text}`;
    if (seen.has(key)) return;
    seen.add(key);
    references.push({ text, kind, line });
  };

  lines.forEach((line, idx) => {
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      return;
    }
    if (inFence) return;
    // Backticked spans: paths, or bare identifiers (symbols).
    for (const m of line.matchAll(BACKTICK)) {
      const inner = m[1].trim();
      if (!inner || inner.includes(" ") || inner.includes("\n")) continue;
      if (inner.includes("/") || PATH_EXT.test(inner)) add(inner, "path", idx + 1);
      else if (IDENTIFIER.test(inner)) add(inner, "symbol", idx + 1);
    }
    // Bare path-like tokens: src/auth.ts, packages/foo/bar.py
    for (const m of line.matchAll(PATH_LIKE)) {
      if (m[1].includes("...")) continue; // template placeholder, e.g. src/...
      const token = m[1].replace(/[.,;:!?)]+$/, "");
      if (PATH_EXT.test(token) || token.split("/").length >= 2) add(token, "path", idx + 1);
    }
  });

  const wordCount = raw.split(/\s+/).filter(Boolean).length;
  return { raw, lines, sections, sentences, references, occurrences, wordCount, codeFences };
}

/** Lines of a named section (heading match, case-insensitive, prefix match). */
export function sectionLines(brief: Brief, pattern: RegExp): string[] {
  const out: string[] = [];
  for (const section of brief.sections) {
    if (pattern.test(section.heading)) out.push(...section.lines);
  }
  return out;
}

export function sectionExists(brief: Brief, pattern: RegExp): boolean {
  return brief.sections.some((s) => pattern.test(s.heading));
}

/** Non-empty content lines of a section, or [] when the section is absent/empty. */
export function sectionContent(brief: Brief, pattern: RegExp): string[] {
  return sectionLines(brief, pattern)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
}
