# brief-check

**Audit a task brief before handing it to a coding agent — not after it guessed wrong.**

Every other check in this family grades the agent's *output*: the diff, the tests, the report, the plan. `brief-check` grades the *input*. A vague brief is the cheapest failure in the whole pipeline to catch and the most expensive to discover late: you only learn what the model assumed after it has finished building on the assumption.

## The loophole

The research is blunt. Tang et al. (EMNLP 2026) analysed 20,574 real developer–agent sessions and found misread intent in 26.95% of the 16,118 misalignment episodes — and 44.10% of those traced to an underspecified instruction. A Google study of unsatisfactory code-editing prompts found five kinds of missing information: specifics, a plan, the location or scope of the change, codebase context, and the developer's intent. Ambig-SWE showed interactive clarification lifts resolution on underspecified tasks by up to 74%. And Claude Code asks for clarification in only ~3% of turns — the agent will not save you from your own brief.

The advice is everywhere, but the implementations are all the same shape: an LLM skill the agent reads *after* it has already started (`clarify`, `ask-questions-if-underspecified`, `prompt-audit`), or a protocol document. A skill asks the model to grade its own prompt. `brief-check` is the deterministic alternative: a small offline CLI that grades the brief against a fixed rubric and the actual repo, exits non-zero in CI or a pre-commit hook, and never needs a model — so the brief gets graded *before* the agent starts, by something that cannot flatter it.

## Install

```sh
npm install -g brief-check
# or run from source:
npm install --no-save typescript@5 @types/node && npm run build
```

Requires Node 18+.

## Usage

```sh
brief-check check TASK.md --repo .        # grade a brief (default file: TASK.md, BRIEF.md, brief.md, task.md; else stdin)
brief-check check --format json           # machine-readable report
brief-check init                          # scaffold TASK.md + .brief-check.json
```

Exit codes: `0` READY, `1` NOT READY, `2` usage error.

## The rubric

Six dimensions, each `present` / `vague` / `missing`, with the exact line that earned the verdict:

| Dimension | What it checks |
|---|---|
| Goal | A statement of what must be true when done — not just the activity |
| Scope | The files, modules or symbols involved, named exactly |
| Acceptance | How success is proven: the command to run and the expected result |
| Constraints | What must not change, and what is out of scope |
| Context | Why this matters: who is affected, what happens today |
| Examples | One concrete case: input → output, an error message, a sketch |

On top of the rubric, three findings come from cross-checking the brief against the repo:

- **Unresolved reference** (error) — a file or symbol the brief names that does not exist in the repo (`src/billing.ts`, `chargeCard`). The agent would have to guess what you meant. Resolved via `git ls-files`, falling back to a filesystem walk and a bounded content search for symbols.
- **Contradiction** (error) — the same file is both to change and not to touch ("Refactor `src/auth.ts`" … "Do not touch `src/auth.ts`").
- **Over-constrained** (warning) — the brief dictates the implementation step by step (numbered micro-instructions naming exact variables) or pastes a full function body. A short sketch is an example; a transcription task is not a brief.

Secrets pasted into a brief (API keys, tokens, passwords) are redacted from every quoted line in the report.

## Example

```sh
$ brief-check check TASK.md
brief-check — TASK.md
NOT READY (score 17/100, 4 words)

Dimensions:
  ~ vague    Goal — what must be true when done
             evidence: "Fix the login bug"
             fix: State the outcome, not just the activity: "Users should be able to …" or a Goal section.
  ✗ missing  Scope — where the change lives
             fix: Name the files, modules or symbols involved, e.g. `src/auth.ts`, so the agent does not guess.
  ✗ missing  Acceptance — how success is proven
             fix: Add an Acceptance section: the command to run and the expected result.
  ...
```

## Configuration

`.brief-check.json` (searched upward from the repo root):

```json
{
  "required": ["goal", "scope", "acceptance"],
  "failOn": "missing",
  "minWords": 40,
  "repo": "."
}
```

- `required` — dimensions that gate readiness; others are reported but do not fail.
- `failOn` — `missing` (default) or `vague` for a stricter gate.
- `minWords` — warn when the brief is shorter than this.
- `repo` — default repo for reference resolution.

CLI flags override config: `--repo`, `--no-repo`, `--required`, `--fail-on`, `--min-words`, `--format text|json|markdown`, `--output FILE`.

## Where it sits

| Tool | Gates | Question it answers |
|---|---|---|
| `brief-check` | the brief | Is this instruction complete enough to hand to an agent? |
| `plan-check` | the plan | Should this be built at all — does it already exist, renamed or removed? |
| `done-check` | the work | Did the agent actually finish, against a contract written beforehand? |
| `test-rewind` | the tests | Do the old tests still pass against the new code? |
| `claim-check` | the report | Is the agent's summary supported by the evidence? |
| `diff-triage` | the diff | What order should a human read this in? |

## Sources

- Tang et al., "How Coding Agents Fail Their Users: A Large-Scale Analysis of Developer-Agent Misalignment in 20,574 Real-World Sessions", EMNLP 2026 — https://arxiv.org/abs/2605.29442
- w.n14n.dev, "AI coding agents" — https://w.n14n.dev/ai-coding-agents/ (Google study of unsatisfactory prompts; 3% clarification rate)
- AgentPatterns.ai, "Interactive Clarification for Underspecified Tasks" — https://www.agentpatterns.ai/patterns/agent-design/interactive-clarification-underspecified-tasks/
- `clarify` skill, `ask-questions-if-underspecified` skill, `prompt-audit` skill — the in-agent approaches this replaces with a deterministic gate

## License

MIT
