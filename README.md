# cc-forge

A personal reference collection of Claude Code skills and agents, built around a `/brainstorm → /blueprint → /work → /test-plan → [/test-plan-walk] → /test-plan-run → /open-pr → /quick-review | /deep-review → [/review-sweep] → /review-walk → /review-push → /land` loop with GitHub integration on top.

This is a **personal showcase**, not a package. Browse, copy the folders or ideas you want into your own `~/.claude/`, and adapt them. The workflows are tuned to one person's setup.

## How it's wired

The clone is symlinked into Claude Code's skills directory and loads in place as the `forge@skills-dir` plugin — every skill (namespaced `/forge:<name>`) and every agent:

```bash
ln -s /path/to/your/clone/cc-forge ~/.claude/skills/cc-forge
```

Editing a file or pulling a commit is the deploy. `SKILL.md` edits are live immediately; agent, hook, and manifest changes need `/reload-plugins`. The dashboard is run by hand in its own terminal tab and is not plugin-loaded, so `/reload-plugins` does not apply to it. Launch it with `ccdash` — a one-line `~/.local/bin` wrapper you install once per machine, named that because `/bin/dash` shadows `dash` on PATH ([`dashboard/CLAUDE.md`](dashboard/CLAUDE.md) has the two commands) — or directly with `node dashboard/dash.js`. The table is `STATE AGE NAME SKILL AGENTS DIR SUMMARY` — SKILL is the slash command the session is on, AGENTS the number of subagents it has running, and SUMMARY wraps to two lines and is summarized by Haiku. That summary is one outbound Anthropic API call per session turn (~$0.0004, so pennies a day) billed to **your own** key, taken from `ANTHROPIC_API_KEY` or an `ANTHROPIC_API_KEY=` line in a repo-root `.env` (gitignored, so a clone needs its own); with no key configured the dashboard runs as it always did and shows the raw transcript text instead. Live keys: Up/Down to move the highlight (arrows only), Space to expand the highlighted session into one line per running agent — one session at a time — Enter to focus that session's iTerm tab, `r` to rename that tab, `q` to quit. Flags: `--once`, `--width <n>`, `--fixture <path>`, `--alert-idle` to bell on idle transitions as well as waiting ones, `--listen <port>` to move the VM listener off its default 45801, and `--no-listen` to turn it off. Devbox sessions sit in the same table by default — the `hooks/cc-forge-session-emitter.cjs` hook posts each state transition from the VM over an ssh reverse forward, so a permission prompt there rings the same bell. [`dashboard/CLAUDE.md`](dashboard/CLAUDE.md) has the ssh-config block, the shared token, and the VM-side install.

## Skills

Six reference docs sit alongside the commands and are not invocable: [`skills/issue-log/SKILL.md`](skills/issue-log/SKILL.md), the spec for the "stamp" comments workflow skills post to the linked GitHub issue so its thread becomes a work log; [`skills/glossary/SKILL.md`](skills/glossary/SKILL.md), the format of the personal glossary the learning skills write; [`skills/walk-protocol/SKILL.md`](skills/walk-protocol/SKILL.md), the rules the four walks share; [`skills/review-protocol/SKILL.md`](skills/review-protocol/SKILL.md), the rules `/deep-review` and `/quick-review` share; [`skills/test-protocol/SKILL.md`](skills/test-protocol/SKILL.md), the rules `/test-plan`, `/test-plan-walk`, and `/test-plan-run` share; and [`skills/work-protocol/SKILL.md`](skills/work-protocol/SKILL.md), the work doc `/work` writes.

Skills are named by what they do to an artifact: producers take the name of what they write (`/brainstorm`, `/blueprint`, `/test-plan`, `/deep-review`, `/quick-review`), and skills that act on an artifact already on disk are `<artifact>-<action>` (`/test-plan-walk`, `/test-plan-run`, `/review-walk`, `/review-sweep`, `/review-push`, and the two other walks).

### Core workflow

| Skill | What it does | When to use |
|---|---|---|
| `/brainstorm` | Explores requirements through dialogue, writes a right-sized requirements doc | A vague or ambitious idea; you want to think before committing to scope |
| `/brainstorm-walk` | **Optional.** Walks a requirements doc one `R`-bullet at a time with a plain-English teach moment, then accept / modify / remove / add term / skip. Non-`R` sections render once as read-only context; `remove` tombstones without renumbering; `add term` captures to the glossary without losing your place. Writes `**Reviewed:**` inline so it's resumable. Hard-stops on a doc whose requirements aren't `R`-numbered | You want to understand or correct requirements before they're planned |
| `/blueprint` | Turns a description or requirements doc into an implementation plan grounded in repo patterns | Requirements are roughly defined and you need a technical approach in units |
| `/blueprint-deepen` | Stress-tests a plan and strengthens weak sections with targeted research | A high-risk or deep plan needs more confidence |
| `/blueprint-walk` | **Optional.** Walks a plan one unit at a time with a plain-English teach moment, then accept / modify / remove / add term / skip. `remove` tombstones without renumbering; `add term` captures to the glossary without losing your place. Writes `**Reviewed:**` inline so it's resumable | You want to understand or correct a plan before any code is written |
| `/work` | Executes a plan unit by unit: one Opus subagent per unit, strictly serial, with the orchestrator reviewing each diff, committing, and stamping the issue. Records a work doc in `docs/work/` — changes, tests to revisit, decisions, and deviation cards from a blind scope observer that flags but never blocks. Writes no tests and runs no suite | You have a plan and want it implemented |
| `/test-plan` | Proposes the test cases for the branch: three lenses in parallel — spec (no file tools), blast-radius, surface — into a synthesizer that tags each case `browser` (interaction and exact outcomes) or `auto` (DOM-free logic), applies the keep and drop rules, turns the work doc's tests to revisit into revise cases, and writes `docs/tests/*.md` with a Drop List; a read-only judge then grades each kept case by severity and cuts cosmetic cases, duplicates, and anything past a per-mode budget, marking each keep or cut in the document, a cut case staying in place with its reason. Stops for review; writes no test files | Work is done and you want a reviewable list of what to test |
| `/test-plan-walk` | **Optional.** Walks a test plan one `T-NNN` case at a time as compact cards with a recommendation and the judge's line, skipping the cases the judge cut, then keep / explain / cut / term. Cut takes one of twelve coded reasons; `/test-plan-run` never runs a cut case. Writes `**Walk:**` inline so it's resumable | You want to cut the tests not worth writing before any of them run |
| `/test-plan-run` | Runs one scope of a reviewed test plan — `auto` writes the tests through an outside-observer writer that never sees the diff and runs the assurance filters (collect, pass, N reruns), `browser` drives the flows (against the worktree's `/stack` when one is configured). Records `Status:`, a `**Filter:**` line, and a `## Receipts` block in the doc, and reports receipts rather than "tests pass"; an `auto` run's pre-run first runs each touched test file once and flags any failing `uncovered stale test` under a `⚠️` heading. Leaves the tests uncommitted for `/open-pr` | `/test-plan-run [auto\|browser]`; no argument runs auto then browser |
| `/deep-review` | Exhaustive multi-agent code review; writes a review doc | Complex, risky, or large changes |
| `/quick-review` | The lite sibling of `/deep-review`: a fixed roster of correctness + simplicity, plus at most one language reviewer picked by the diff's dominant extension (files changed, not lines). Same review doc, so the downstream skills consume it unchanged. Reviews what's checked out here — never creates a worktree or switches branches | A small diff where the full fleet is overkill |
| `/review-walk` | Walks a review doc one finding at a time (P1 → P2 → P3 → P4) as compact cards with a plain-text implement / defer / wont-fix / term / explain line; reads the cited code at each card and recommends a reply, side by side with the sweep's Fable call when there is one (agree, split, or Fable needs you); won't-fix replies read `3 <n>`, and a bare `3` accepts a won't-fix recommendation on a card with one call; updates `Status:` inline; defer files a tracking issue on the spot | You have a `docs/reviews/*.md` and want to act on it |
| `/review-sweep` | **Optional.** Takes the quick wins from a review doc unattended: reads the cited code, implements only the cheap-and-certain findings (Small+high at any tier, Small+medium or non-architecture Medium+high at P1/P2) and every P4 nit it is sure of, closes reviewer misreads, already-fixed problems, and ones tracked elsewhere `wont-fix`, recommends won't-fix on real findings it judges should not be fixed, and leaves the rest `open` with a `**Sweep:**` reason. The review policy (the required global `~/.claude/review-policy.md` plus an optional per-repo `review-policy.local.md`) closes never-fix matches at P3/P4 and unlocks always-fix ones; a read-only Fable `second-opinion` then adds a recommend-only `**Fable:**` line to each finding left open. Zero prompts; edits inline and uncommitted | You want the cheap-and-certain fixes applied before walking the rest by hand |
| `/review-push` | Commits and pushes the review fixes and posts a PR comment of what was fixed, deferred, and skipped | After `/review-walk`, before landing from another machine |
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
| `/open-pr` | Commits in logical groups (tests included), pushes — the suite runs once, in CI, off that push — and creates a PR whose pre-merge checklist holds only what CI cannot run, or comments on the branch's open PR with what is new. Zero prompts; stops on a secret-looking file | Work is done and tests are written |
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
| `/reflect` | End-of-session retro: names at most 3 blunt friction items with citations and proposes CLAUDE.md/AGENTS.md adds and cuts under a size budget, in `docs/reflections/` plus a local HTML report. Nothing applied or filed until you reply `<ID>-<n>` | Near the end of a session, before `/land` |

### Response mode

| Skill | What it does | When to use |
|---|---|---|
| `/tldr` | Caps **one** response at N sentences in plain language; identifiers and paths never paraphrased | `/tldr <n> [question]` for a straight short answer |
| `/tf` | Verifies a claim first, then answers **one** response with a single word: `true`, `partial`, `false`, or `unknown` | `/tf <question>` for a checked yes-or-no verdict |

### Utilities

| Skill | What it does | When to use |
|---|---|---|
| `/stack` | Runs a configured app worktree's own web, LangGraph backend, and Postgres on its own slot (default 1–9) with its own ports (by default web `300N`, backend `2024+N`, Postgres `5435+N`), web optionally on a configured HTTPS origin (failing fast when its certificate or DNS is missing), as launchd jobs that outlive the session and stop 12 hours after the last start, keeping the data. The database is seeded once from main's with the copy's background work neutralized; app specifics live in `~/.config/cc-forge/stack.conf`, outside every checkout, copied from `skills/stack/stack.example.conf`. No argument shows `status` for every stack | `/stack [up\|down [slot]\|restart\|status\|logs]` when a worktree needs its own running app |
| `/lorem` | Generates deterministic lorem ipsum at an exact count of chars, words (default), or paragraphs — the same input always gives the same text — and copies it to the clipboard. `tokens` is an estimate measured by Haiku 5.5's token counter and needs `ANTHROPIC_API_KEY` in the repo-root `.env` | `/lorem <n> [chars\|words\|paragraphs\|tokens]` when you need filler text of a known size |
| `/later` | Captures a dated todo or an undated idea into attn, and lists, closes, snoozes, or edits them. Mac-only; needs `attn` on PATH | `/later <text> [when]` to note something; `/later list`, `ideas`, or `todos` to see them |

### Learning

| Skill | What it does | When to use |
|---|---|---|
| `/term-add` | Captures a term into `~/.claude/glossary.md`: normalizes it (typos fixed, glossary casing), drafts a two-sentence plain-English definition, an example, a near-miss, and a related term, and prints the entry back. Never asks you to define it | You hit a word you don't know |
| `/term-quiz` | Quizzes you with Leitner spaced repetition (boxes at 1/3/7/14/30/90 days): overdue terms first, question type escalating with the box, Claude grades on meaning, state written back per item. Misses get a multiple-choice scaffold after grading and a re-ask at the close | `/term-quiz [n]` (default 8). Intervals are minimum waits, so sporadic use is fine |

The glossary is one unversioned file outside every repo, yours to hand-edit. The `add term` action in `/brainstorm-walk`, `/blueprint-walk`, `/test-plan-walk`, and `/review-walk` writes to it through `/term-add`.

## Agents

Subagents live in `agents/`, grouped by category. Skills reference them as `forge:<category>:<agent>`, so copy the referenced category along with any skill that dispatches agents.

| Category | Agents | Purpose |
|---|---|---|
| `research/` | best-practices-researcher, framework-docs-researcher, git-history-analyzer, issue-intelligence-analyst, learnings-researcher, repo-research-analyst, stand-up-doc-reader, stand-up-email-reader | External docs, git archaeology, issue analysis, institutional learnings, repo conventions, and `/stand-up`'s cited-fact readers |
| `review/` | adversarial-reviewer, architecture-strategist, code-simplicity-reviewer, correctness-auditor, data-integrity-guardian, pattern-recognition-specialist, performance-oracle-{python,typescript}, python-reviewer, reliability-engineer, review-synthesizer, second-opinion, security-sentinel-{python,typescript}, typescript-reviewer | Review specialists across correctness, security, performance, architecture, reliability, simplicity, and language idioms, the synthesizer that writes the review doc, and `/review-sweep`'s read-only Fable second opinion |
| `workflow/` | lint, scope-observer, session-doc-reader, session-event-reader, session-reflector, spec-flow-analyzer | Linting, per-unit scope observation, spec/flow analysis, and `/reflect`'s session readers and reflector |
| `test-plan/` | blast-radius-lens, spec-lens, surface-lens, test-judge, test-synthesizer, test-writer | Three lenses propose test cases from different views of a change, a synthesizer filters and writes the plan, a judge returns a keep-or-cut verdict on each kept case, and a writer turns the `auto` cases into tests |

## Typical flows

**Feature development** (bracketed steps optional; the primary checkout stays on `main`):
```
/brainstorm → [/brainstorm-walk] → /blueprint → [/blueprint-deepen] → [/blueprint-walk] → /tree <issue> → /work → /test-plan → [/test-plan-walk] → /test-plan-run → /open-pr → /quick-review | /deep-review → [/review-sweep] → /review-walk → /review-push → /land
```

**Multi-feature initiative:**
```
/initiative → /blueprint <workstream> → /work → /test-plan → /test-plan-run → /initiative <path>   # repeat per workstream
```

`/tree` puts the issue's branch in its own worktree directory and moves the session into it; `/land` tears down its `/stack` and removes the worktree on merge.

## Structure

```
skills/          Slash commands (one SKILL.md per skill)
agents/          Subagents grouped by category (research/review/workflow/test)
hooks/           Hook scripts + hooks.json (auto-wired when the plugin loads; currently empty)
dashboard/       Live terminal dashboard for monitoring sessions (run as `ccdash`, not plugin-loaded)
.claude-plugin/  Plugin manifest (makes the symlinked clone load as forge@skills-dir)
docs/            Plans, brainstorms, reviews, tests, reflections, initiatives generated at runtime
```

## Credits

Scaffolded from [EveryInc/compound-engineering-plugin](https://github.com/EveryInc/compound-engineering-plugin) by [Every Inc](https://every.to) (Kieran Klaassen, T.M. Chow), MIT-licensed — the core workflow, the agent categories, and several skills derive from it.
