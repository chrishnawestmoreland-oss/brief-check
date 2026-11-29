// Resolve the files and symbols a brief names against a real repo directory,
// so a navigational gap is evidence, not a guess. Best-effort and honest:
// a reference that cannot be checked is reported as UNCHECKED, never as
// resolved or unresolved.

import { execFileSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import type { Reference } from "./brief.js";

export type Resolution = "resolved" | "unresolved" | "unchecked";

export interface ResolvedReference extends Reference {
  resolution: Resolution;
  /** Where it resolved, when known (repo-relative path). */
  foundAt?: string;
}

export interface RepoIndex {
  root: string;
  isGit: boolean;
  /** Repo-relative tracked paths (git ls-files) or a walked file list. */
  files: string[];
}

const SKIP_DIRS = new Set([".git", "node_modules", "dist", "build", ".next", "coverage", "__pycache__", ".venv", "vendor"]);
const MAX_WALK_FILES = 5000;

export function indexRepo(root: string): RepoIndex {
  const abs = path.resolve(root);
  const gitDir = path.join(abs, ".git");
  const isGit = fs.existsSync(gitDir);
  let files: string[] = [];
  if (isGit) {
    try {
      const out = execFileSync("git", ["-C", abs, "ls-files"], { encoding: "utf8", timeout: 15000 });
      files = out.split("\n").map((l) => l.trim()).filter(Boolean);
    } catch {
      files = walkFiles(abs);
    }
  } else {
    files = walkFiles(abs);
  }
  return { root: abs, isGit, files };
}

function walkFiles(root: string): string[] {
  const out: string[] = [];
  const stack: string[] = [root];
  while (stack.length > 0 && out.length < MAX_WALK_FILES) {
    const dir = stack.pop() as string;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!SKIP_DIRS.has(entry.name) && !entry.name.startsWith(".")) stack.push(full);
      } else if (entry.isFile()) {
        out.push(path.relative(root, full).split(path.sep).join("/"));
      }
    }
  }
  return out;
}

export function resolveReferences(index: RepoIndex, refs: Reference[]): ResolvedReference[] {
  const byName = new Map<string, string>();
  for (const f of index.files) {
    const base = f.split("/").pop() as string;
    if (!byName.has(base)) byName.set(base, f);
  }
  return refs.map((ref) => {
    if (ref.kind === "path") {
      const exact = index.files.find((f) => f === ref.text || f.endsWith("/" + ref.text));
      if (exact) return { ...ref, resolution: "resolved", foundAt: exact };
      const bare = ref.text.split("/").pop() as string;
      if (fs.existsSync(path.join(index.root, ref.text))) {
        return { ...ref, resolution: "resolved", foundAt: ref.text };
      }
      if (byName.has(bare) && !ref.text.includes("/")) {
        return { ...ref, resolution: "resolved", foundAt: byName.get(bare) };
      }
      return { ...ref, resolution: "unresolved" };
    }
    // Symbol: search the repo for a definition/use. Prefer git grep; fall
    // back to a bounded scan of tracked files.
    const found = findSymbol(index, ref.text);
    if (found === true) return { ...ref, resolution: "resolved", foundAt: undefined };
    if (found === false) return { ...ref, resolution: "unresolved" };
    return { ...ref, resolution: "unchecked" };
  });
}

function findSymbol(index: RepoIndex, symbol: string): boolean | null {
  if (index.isGit) {
    try {
      execFileSync("git", ["-C", index.root, "grep", "-q", "-w", "--", symbol], {
        encoding: "utf8",
        timeout: 15000,
        stdio: ["ignore", "ignore", "ignore"],
      });
      return true;
    } catch (e) {
      const err = e as { status?: number };
      // git grep exits 1 when there is no match; anything else is a failure.
      if (err.status === 1) return false;
      return null;
    }
  }
  // Bounded plain-text scan for non-git directories.
  const word = new RegExp(`\\b${escapeRegExp(symbol)}\\b`);
  let scanned = 0;
  for (const rel of index.files) {
    if (scanned >= 2000) return null;
    const full = path.join(index.root, rel);
    let stat: fs.Stats;
    try {
      stat = fs.statSync(full);
    } catch {
      continue;
    }
    if (stat.size > 200_000) continue;
    let content: string;
    try {
      content = fs.readFileSync(full, "utf8");
    } catch {
      continue;
    }
    scanned++;
    if (word.test(content)) return true;
  }
  return scanned === 0 ? null : false;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
