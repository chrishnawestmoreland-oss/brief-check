// Redact secret-looking values from quoted evidence so a report never leaks one.
const PATTERNS: Array<[RegExp, string]> = [
  [/sk-[A-Za-z0-9-_]{10,}/g, "[REDACTED]"],
  [/sk-(live|test)-[A-Za-z0-9-_]{8,}/g, "[REDACTED]"],
  [/ghp_[A-Za-z0-9]{20,}/g, "[REDACTED]"],
  [/gho_[A-Za-z0-9]{20,}/g, "[REDACTED]"],
  [/github_pat_[A-Za-z0-9_]{20,}/g, "[REDACTED]"],
  [/AKIA[0-9A-Z]{16}/g, "[REDACTED]"],
  [/xox[baprs]-[A-Za-z0-9-]{10,}/g, "[REDACTED]"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/g, "[REDACTED]"],
  [/Bearer\s+[A-Za-z0-9\-._~+/=]{10,}/gi, "Bearer [REDACTED]"],
  [/(api[_-]?key|password|passwd|secret|token)\s*[:=]\s*['"]?[^\s'"]{4,}['"]?/gi, "$1=[REDACTED]"],
];

export function redact(text: string): string {
  let out = text;
  for (const [re, replacement] of PATTERNS) out = out.replace(re, replacement);
  return out;
}

/** Trim a line for use as evidence: single line, capped, redacted. */
export function evidence(line: string, max = 120): string {
  const one = line.replace(/\s+/g, " ").trim();
  const cut = one.length > max ? one.slice(0, max - 1) + "…" : one;
  return redact(cut);
}
