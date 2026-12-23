# cc-forge

A personal reference collection of Claude Code skills and agents, built around a `/brainstorm → /blueprint → /work → [/doc-trim] → /quick-review | /deep-review → [/review-sweep] → /review-walk → /check → [/reflect] → /push → /land` loop with GitHub integration on top.

This is a **personal showcase**, not a package. Browse, copy the folders or ideas you want into your own `~/.claude/`, and adapt them. The workflows are tuned to one person's setup.

## How it's wired

The clone is symlinked into Claude Code's skills directory and loads in place as the `forge@skills-dir` plugin — every skill (namespaced `/forge:<name>`) and every agent:

```bash
ln -s /path/to/your/clone/cc-forge ~/.claude/skills/cc-forge
```

Editing a file or pulling a commit is the deploy. `SKILL.md` edits are live immediately; agent, hook, and manifest changes need `/reload-plugins`.

## Skills

Six reference docs sit alongside the commands and are not invocable: [`skills/issue-log/SKILL.md`](skills/issue-log/SKILL.md), the spec for the "stamp" comments workflow skills post to the linked GitHub issue so its thread becomes a work log; [`skills/glossary/SKILL.md`](skills/glossary/SKILL.md), the format of the personal glossary the learning skills write; [`skills/walk-protocol/SKILL.md`](skills/walk-protocol/SKILL.md), the rules the three walks share; [`skills/review-protocol/SKILL.md`](skills/review-protocol/SKILL.md), the rules `/deep-review` and `/quick-review` share; [`skills/work-protocol/SKILL.md`](skills/work-protocol/SKILL.md), the work doc `/work` writes; and [`skills/model-stamp/SKILL.md`](skills/model-stamp/SKILL.md), the `models:` field that records which model versions contributed to each workflow doc.

Skills are named by what they do to an artifact: producers take the name of what they write (`/brainstorm`, `/blueprint`, `/deep-review`, `/quick-review`), and skills that act on an artifact already on disk are `<artifact>-<action>` (`/blueprint-deepen`, `/review-walk`, `/review-sweep`, and the two other walks).

### Core workflow

| Skill | What it does | When to use |
|---|---|---|
| `/brainstorm` | Explores requirements through dialogue, writes a right-sized requirements doc | A vague or ambitious idea; you want to think before committing to scope |
| `/brainstorm-walk` | **Optional.** Walks a requirements doc one `R`-bullet at a time with a plain-English teach moment, then accept / modify / remove / add term / skip. Non-`R` sections render once as read-only context; `remove` tombstones without renumbering; `add term` captures to the glossary without losing your place. Writes `**Reviewed:**` inline so it's resumable. Hard-stops on a doc whose requirements aren't `R`-numbered | You want to understand or correct requirements before they're planned |
| `/blueprint` | Turns a description or requirements doc into an implementation plan grounded in repo patterns | Requirements are roughly defined and you need a technical approach in units |
| `/blueprint-deepen` | Stress-tests a plan and strengthens weak sections with targeted research | A high-risk or deep plan needs more confidence |
| `/blueprint-walk` | **Optional.** Walks a plan one unit at a time with a plain-English teach moment, then accept / modify / remove / add term / skip. `remove` tombstones without renumbering; `add term` captures to the glossary without losing your place. Writes `**Reviewed:**` inline so it's resumable | You want to understand or correct a plan before any code is written |
| `/work` | Executes a plan unit by unit: one Opus subagent per unit, strictly serial, with the orchestrator reviewing each diff, committing, and stamping the issue. Records a work doc in `docs/work/` — changes, decisions, and deviation cards from a blind scope observer that flags but never blocks. Writes no tests and runs no suite | You have a plan and want it implemented |
| `/doc-trim` | **Optional.** Trims the branch's changed code comments, docstrings, and agent instruction files (agent pass) and changed human-doc prose (human pass) under `skills/doc-trim/doc-style.md`, the repo's own style guide winning for human docs. Zero prompts; lands its edits as one separate commit and posts no issue stamp | After `/work`, before review, when you want the new comments and docs cut to what a reader needs |
| `/deep-review` | Exhaustive multi-agent code review; writes a review doc | Complex, risky, or large changes |
| `/quick-review` | The lite sibling of `/deep-review`: a fixed roster of correctness + simplicity, plus at most one language reviewer picked by the diff's dominant extension (files changed, not lines). Same review doc, so the downstream skills consume it unchanged. Reviews what's checked out here — never creates a worktree or switches branches | A small diff where the full fleet is overkill |
| `/review-walk` | Walks a review doc one finding at a time (P1 → P2 → P3 → P4) as compact cards with a plain-text implement / defer / wont-fix / term / explain line; reads the cited code at each card and recommends a reply, side by side with the sweep's Fable call when there is one (agree, split, or Fable needs you); won't-fix replies read `3 <n>`, and a bare `3` accepts a won't-fix recommendation on a card with one call; updates `Status:` inline; defer files a tracking issue on the spot; writes no tests; `/review-walk batch` lists the walk-and-Fable agreed calls first and applies them on one yes; commits each fix as its own local commit and stamps the branch's full review roll-up on the issue | You have a `docs/reviews/*.md` and want to act on it |
| `/review-sweep` | **Optional.** Takes the quick wins from a review doc unattended: reads the cited code, implements only the cheap-and-certain findings (Small+high at any tier, Small+medium or non-architecture Medium+high at P1/P2) and every P4 nit it is sure of, closes reviewer misreads, already-fixed problems, ones tracked elsewhere, and ones whose only fix is test code `wont-fix`, recommends won't-fix on real findings it judges should not be fixed, and leaves the rest `open` with a `**Sweep:**` reason. The review policy (the required global `~/.claude/review-policy.md` plus an optional per-repo `review-policy.local.md`) closes never-fix matches at P3/P4 and unlocks always-fix ones; a read-only Fable `second-opinion` then adds a recommend-only `**Fable:**` line to each finding left open. Writes no tests. Zero prompts; commits its fixes as one local commit and never pushes | You want the cheap-and-certain fixes applied before walking the rest by hand |
| `/check` | Applies the [test policy](skills/check/test-policy.md) to the tests around the branch's changes: deletes, updates, and writes tests, fixes code a test proves wrong, and makes one local commit, all with zero prompts. Then, when the UI changed, goes through the critical browser flows with you, one at a time. Never runs the suite, never pushes, and posts no issue stamp | Once, after review and before `/push` |
| `/compound` | Documents a recently solved problem so the knowledge compounds | Right after solving something non-obvious |
| `/compact-prep` | Writes a fresh-agent handoff doc to `docs/handoff/` and prints the `@`-reference to paste after `/compact` | Context is getting full and you want the next session to resume cleanly |
| `/ideate` | Generates and critically evaluates improvement ideas for the project | "What should I improve?" |
| `/deprecate` | Plan-only safe removal of a named concept: finds every reference, outputs a leaves-first plan | "Rip out X" — hand the plan to `/work` |

### Strategic

| Skill | What it does | When to use |
|---|---|---|
| `/initiative` | Authors or resumes a living initiative doc at `docs/initiatives/` — workstreams, one altitude above `/blueprint`; optionally publishes as a parent issue with sub-tasks | Multi-feature efforts spanning many plans |

### GitHub integration

| Skill | What it does | When to use |
|---|---|---|
| `/tree` | Creates a git worktree for an issue on its own branch at `../<repo>-worktrees/<branch>/`, with `docs/` copied in, moves the session into it, and prints the issue's number, title, two-sentence summary, and URL | Work you want in its own directory, e.g. several branches at once |
| `/issue-from-context` (alias `/ifc`) | Creates a GitHub issue from conversation context. `--prefix <str>` prepends a title prefix; `--who <names>` assigns teammates by first name | Something worth tracking surfaced mid-conversation |
| `/triage-issue` | Investigates whether an issue is still present, fixed, or needs digging; writes to `docs/triage/` | Verifying a report still reproduces |
| `/push` | Commits whatever is still uncommitted in logical groups, pushes — the suite runs once in CI, on the PR it opens — and creates a PR whose pre-merge checklist holds only what CI cannot run, or comments on the branch's open PR with what is new. Lists the tests `/check` deleted. Zero prompts; stops on a secret-looking file | Once, after review and `/check` (and `/reflect`, if you run it) |
| `/land` | Merges an open PR with zero prompts: runs the PR's pre-merge checklist, waits on CI, squash-merges, tears down the worktree's `/stack` and removes the worktree, syncs `main`, stamps the issue and links it in the report. Red halts | A PR is ready to merge |

GitHub skills shell out to `gh`; have it installed and authenticated.

### Git utilities

| Skill | What it does | When to use |
|---|---|---|
| `/commit-all` | Commits all changes, one commit per file | Granular commits without hand-staging |

### Project tracking

| Skill | What it does | When to use |
|---|---|---|
| `/side-quest` | Files a `follow-up` tracking issue for out-of-scope work and stamps the originating issue | Something worth tracking but out of scope right now |
| `/stand-up` | Recaps your work since the previous weekday at 10:00 on one living Artifact page, with each PR's prod status, then prints a four-line stand-up note | Before stand-up; `--since <date>` for a longer window |
| `/reflect` | End-of-session retro: names at most 3 blunt friction items with citations and proposes CLAUDE.md/AGENTS.md adds and cuts under a size budget, in `docs/reflections/` plus a local HTML report. Nothing applied or filed until you reply `<ID>-<n>`; each reply's in-repo edits are committed locally | After `/check`, before `/push` |

### Response mode

| Skill | What it does | When to use |
|---|---|---|
| `/tldr` | Caps **one** response at N sentences in plain language; identifiers and paths never paraphrased | `/tldr <n> [question]` for a straight short answer; `/tldr <n> each [question]` caps each list item instead |
| `/tf` | Verifies a claim first, then answers **one** response with a single word: `true`, `partial`, `false`, or `unknown` | `/tf <question>` for a checked yes-or-no verdict |

### Utilities

| Skill | What it does | When to use |
|---|---|---|
| `/stack` | Runs a configured app worktree's own web, LangGraph backend, and Postgres on its own slot (default 1–9) with its own ports (by default web `300N`, backend `2024+N`, Postgres `5435+N`), web optionally on a configured HTTPS origin (failing fast when its certificate or DNS is missing), as launchd jobs that outlive the session and stop 12 hours after the last start, keeping the data. The database is copied once, with the copy's background work neutralized, from main's or, when a folder of seed SQL files is configured, from a seeded database rebuilt nightly from the app's main and kept for 30 nights; `refresh` rebuilds it on demand. App specifics live in `~/.config/cc-forge/stack.conf`, outside every checkout, copied from `skills/stack/stack.example.conf`. No argument shows `status` for every stack | `/stack [up\|down [slot]\|restart\|status\|logs\|refresh]` when a worktree needs its own running app |
| `/lorem` | Generates deterministic lorem ipsum at an exact count of chars, words (default), or paragraphs — the same input always gives the same text — and copies it to the clipboard. `tokens` is an estimate measured by Haiku 5.5's token counter and needs `ANTHROPIC_API_KEY` in the repo-root `.env` | `/lorem <n> [chars\|words\|paragraphs\|tokens]` when you need filler text of a known size |
| `/later` | Captures a dated todo or an undated idea into attn, and lists, closes, snoozes, or edits them. Mac-only; needs `attn` on PATH | `/later <text> [when]` to note something; `/later list`, `ideas`, or `todos` to see them |

### Learning

| Skill | What it does | When to use |
|---|---|---|
| `/term-add` | Captures a term into `~/.claude/glossary.md`: normalizes it (typos fixed, glossary casing), drafts a two-sentence plain-English definition, an example, a near-miss, and a related term, and prints the entry back. Never asks you to define it | You hit a word you don't know |
| `/term-quiz` | Quizzes you with Leitner spaced repetition (boxes at 1/3/7/14/30/90 days): overdue terms first, question type escalating with the box, Claude grades on meaning, state written back per item. Misses get a multiple-choice scaffold after grading and a re-ask at the close | `/term-quiz [n]` (default 8). Intervals are minimum waits, so sporadic use is fine |

The glossary is one unversioned file outside every repo, yours to hand-edit. The `add term` action in `/brainstorm-walk`, `/blueprint-walk`, and `/review-walk` writes to it through `/term-add`.

## Agents

Subagents live in `agents/`, grouped by category. Skills reference them as `forge:<category>:<agent>`, so copy the referenced category along with any skill that dispatches agents.

| Category | Agents | Purpose |
|---|---|---|
| `research/` | best-practices-researcher, framework-docs-researcher, git-history-analyzer, issue-intelligence-analyst, learnings-researcher, repo-research-analyst, stand-up-doc-reader, stand-up-email-reader | External docs, git archaeology, issue analysis, institutional learnings, repo conventions, and `/stand-up`'s cited-fact readers |
| `review/` | adversarial-reviewer, architecture-strategist, code-simplicity-reviewer, correctness-auditor, data-integrity-guardian, pattern-recognition-specialist, performance-oracle-{python,typescript}, python-reviewer, reliability-engineer, review-synthesizer, second-opinion, security-sentinel-{python,typescript}, typescript-reviewer | Review specialists across correctness, security, performance, architecture, reliability, simplicity, and language idioms, the synthesizer that writes the review doc, and `/review-sweep`'s read-only Fable second opinion |
| `workflow/` | lint, scope-observer, session-doc-reader, session-event-reader, session-reflector, spec-flow-analyzer | Linting, per-unit scope observation, spec/flow analysis, and `/reflect`'s session readers and reflector |

## Typical flows

**Feature development** (bracketed steps optional; the primary checkout stays on `main`):
```
/brainstorm → [/brainstorm-walk] → /blueprint → [/blueprint-deepen] → [/blueprint-walk] → /tree <issue> → /work → [/doc-trim] → /quick-review | /deep-review → [/review-sweep] → /review-walk → /check → [/reflect] → /push → /land
```

Each step that changes files commits its own work locally, so review runs on the branch with no PR and `/check` judges tests against reviewed code. `/push` runs once, at the end, so CI runs once, on the PR it opens. Review again if `/check` turns up a bug.

**Multi-feature initiative:**
```
/initiative → /blueprint <workstream> → /work → [/doc-trim] → review → /check → /push → /initiative <path>   # repeat per workstream
```

`/tree` puts the issue's branch in its own worktree directory and moves the session into it; `/land` tears down its `/stack` and removes the worktree on merge.

## Structure

```
skills/          Slash commands (one SKILL.md per skill)
agents/          Subagents grouped by category (research/review/workflow)
hooks/           Hook scripts + hooks.json (auto-wired when the plugin loads; declares attn's session emitter)
.claude-plugin/  Plugin manifest (makes the symlinked clone load as forge@skills-dir)
scripts/         sync-workflows.sh (run by the git pre-commit hook; regenerates .devin/workflows/); backfill-models.cjs (one-time backfill of the models: field; a dry run unless --write is given)
docs/            Plans, brainstorms, reviews, work, reflections, initiatives generated at runtime
```

## Credits

Scaffolded from [EveryInc/compound-engineering-plugin](https://github.com/EveryInc/compound-engineering-plugin) by [Every Inc](https://every.to) (Kieran Klaassen, T.M. Chow), MIT-licensed — the core workflow, the agent categories, and several skills derive from it.
