# cc-forge

A personal reference collection of Claude Code skills and agents, built around a `/brainstorm → /blueprint → /work → /deep-review → /systems-check → [/reflect] → /preflight → /debrief → /land` loop with GitHub integration on top.

This is a **personal showcase**, not a package. Browse, copy the folders or ideas you want into your own `~/.claude/`, and adapt them. The workflows are tuned to one person's setup.

## How it's wired

The clone is symlinked into Claude Code's skills directory and loads in place as the `forge@skills-dir` plugin — every skill (namespaced `/forge:<name>`) and every agent:

```bash
ln -s /path/to/your/clone/cc-forge ~/.claude/skills/cc-forge
```

Editing a file or pulling a commit is the deploy. `SKILL.md` edits are live immediately; agent, hook, and manifest changes need `/reload-plugins`.

## Your rules

`/brainstorm autopilot`, `/blueprint`, `/work`, `/deep-review`, `/systems-check`, `/preflight` and `/debrief` use your own rules for how code is written and reviewed, and stop without them. Before you run any of these, create `~/.claude/flight-rules/general.md` with at least one bullet. Each bullet is one rule that says what to do and when, for example:

```markdown
- When a script deletes files, print their names first.
```

You can add rules for one repo in `repos/<repo>.md` and for one agent in `agents/<agent-name>.md`, in the same folder. Both are optional, and the narrower rule wins. The [rule-files spec](skills/rule-files/SKILL.md) has the details.

## Skills

Nine reference docs sit alongside the commands. The skills read them, and you don't invoke them:

- [`skills/issue-log/SKILL.md`](skills/issue-log/SKILL.md): the "stamp" comments that workflow skills post to the linked GitHub issue, so its thread becomes a work log.
- [`skills/glossary/SKILL.md`](skills/glossary/SKILL.md): the format of the personal glossary the learning skills write.
- [`skills/walk-protocol/SKILL.md`](skills/walk-protocol/SKILL.md): the rules the two walks share.
- [`skills/work-protocol/SKILL.md`](skills/work-protocol/SKILL.md): the work doc `/work` writes.
- [`skills/model-stamp/SKILL.md`](skills/model-stamp/SKILL.md): the `models:` field that records which model versions contributed to each workflow doc.
- [`skills/secret-guard/SKILL.md`](skills/secret-guard/SKILL.md): the scan for secrets that `/preflight` and `/land` run before they push.
- [`skills/rule-files/SKILL.md`](skills/rule-files/SKILL.md): how [your rules](#your-rules) are read and which one wins.
- [`skills/vote-protocol/SKILL.md`](skills/vote-protocol/SKILL.md): the five-agent vote that settles a question without asking you.
- [`skills/stage-protocol/SKILL.md`](skills/stage-protocol/SKILL.md): what the documents of the workflow's stages share, from their status fields to your questions, answers, and comments, the file that says how a `/land` run ended, and the link printed with a file's path when `attn` is on PATH.

Skills are named by what they do to an artifact: producers take the name of what they write (`/brainstorm`, `/blueprint`, `/deep-review`, `/debrief`), and skills that act on an artifact already on disk are `<artifact>-<action>` (`/brainstorm-walk`, `/blueprint-walk`). `/systems-check` and `/preflight` act on a branch, so neither pattern applies to them.

### Core workflow

| Skill | What it does | When to use |
|---|---|---|
| `/brainstorm` | Reads the code, then explores requirements in rounds of about four related questions. Writes a right-sized requirements doc that marks what you did not decide as assumed. `/brainstorm autopilot <issue>` asks nothing: what the issue plainly asks for is decided, and votes settle the rest | A vague or ambitious idea; you want to think before committing to scope. `autopilot` when an issue already says what you want |
| `/brainstorm-walk` | **Optional.** Walks a requirements doc one `R`-bullet at a time with a plain-English teach moment, then accept / modify / remove / add term / skip. Non-`R` sections render once as read-only context; `remove` tombstones without renumbering; `add term` captures to the glossary without losing your place. Writes `**Reviewed:**` inline so it's resumable. Hard-stops on a doc whose requirements aren't `R`-numbered | You want to understand or correct requirements before they're planned |
| `/blueprint` | Turns a description, issue, or requirements doc into an implementation plan grounded in repo patterns. Asks nothing while it runs: votes settle open questions, and the ones only you can answer are printed at the end. Run it again with `Q1: A, Q2: ...` to finish the plan. `/blueprint autopilot` settles those too, and lists what cannot be built as you decided it | Requirements are roughly defined and you need a technical approach in units |
| `/blueprint-walk` | **Optional.** Walks a plan one unit at a time with a plain-English teach moment, then accept / modify / remove / add term / skip. `remove` tombstones without renumbering; `add term` captures to the glossary without losing your place. Writes `**Reviewed:**` inline so it's resumable | You want to understand or correct a plan before any code is written |
| `/work` | Executes a plan unit by unit, with zero prompts. One Opus subagent builds each unit, strictly in order, and the orchestrator reviews each diff and commits it. Votes settle open choices. A unit that can't be built, or needs a decision only you can make, waits for you at the end. Posts one issue comment per run. Records a work doc in `docs/work/`, with deviation cards from a blind scope observer that flags but never blocks. `/work send-back <comments>` makes the changes you ask for after reading the `/debrief` report. Writes no tests and runs no suite | You have a plan and want it implemented; `send-back` when you want a finished branch changed |
| `/deep-review` | Reviews the branch checked out here and settles everything it finds, with zero prompts. Up to 14 reviewers run; then your rules, a tiny safe fix, or a five-agent vote settles each finding. Makes the fixes, one local commit per finding so you can revert any of them, and has a reviewer read those that change behavior. What only you can decide is listed for you. Writes one document per branch to `docs/reviews/`; a later run reviews only what changed since. Never pushes | After `/work` and before `/systems-check`; again after more commits |
| `/systems-check` | Tests what the branch was meant to do, with zero prompts. Applies the [test policy](skills/systems-check/test-policy.md) to the tests around the changes, starts the app through `/stack`, and has testing agents try every agreed behavior in your Chrome, through Claude in Chrome. Fixes what fails, at most two tries each, and has a reviewer read the fixes. The agents are signed in as you, but never send or post anything or type credentials, and only read mail and calendar; steps they may not do are listed for you. Writes a results file to `docs/tests/`; never runs the suite and never pushes | After review and before `/preflight` |
| `/debrief` | Writes one report on the branch to `docs/debriefs/`, with zero prompts. It says what the branch does now, what is still broken, what to try, and how each vote went. It also suggests rules and CLAUDE.md edits, and answers each comment you sent. Changes no code and posts nothing. `/debrief approve I9` accepts a suggestion: a rule is written at once, a CLAUDE.md edit when you run `/land` | After `/preflight` and before `/land`; again after each `/work send-back` round |
| `/carry-on` | Finishes a stage you stopped, in the same conversation and with zero prompts. Writes what you decided there into the stage's document as your decisions, then finishes the stage as its own skill says | After you stopped a stage and talked with it |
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
| `/preflight` | Takes a tested branch to a PR with finished CI, with zero prompts: commits what is left over, trims the comments and docs the branch changed, runs CI's lint, format, and type checks locally, pushes, and opens the PR or updates the open one. Then watches CI and fixes what the branch broke, at most two tries per check. The PR says first what is still broken, and lists the tests `/systems-check` deleted. Writes a record to `docs/tests/`; stops on a likely secret; never merges, rebases, or force-pushes | After `/systems-check` (and `/reflect`, if you run it); again any time to update the PR |
| `/land` | Merges an open PR with zero prompts. It commits and pushes the CLAUDE.md and AGENTS.md edits you approved in the `/debrief` report. Then it runs the PR's pre-merge checklist and waits on CI; red halts. After the squash-merge it tears down the worktree's `/stack`, removes the worktree, and syncs `main`. It stamps the issue and links it in its report. Merged or halted, it writes a [landing file](skills/stage-protocol/SKILL.md#the-landing-file) to `docs/debriefs/` that says how the run ended | A PR is ready to merge |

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
| `/reflect` | End-of-session retro: names at most 3 blunt friction items with citations and proposes CLAUDE.md/AGENTS.md adds and cuts under a size budget, in `docs/reflections/` plus a local HTML report. Nothing applied or filed until you reply `<ID>-<n>`; each reply's in-repo edits are committed locally | After `/systems-check`, before `/preflight` |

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

The glossary is one unversioned file outside every repo, yours to hand-edit. The `add term` action in `/brainstorm-walk` and `/blueprint-walk` writes to it through `/term-add`.

## Agents

Subagents live in `agents/`, grouped by category. Skills reference them as `forge:<category>:<agent>`, so copy the referenced category along with any skill that dispatches agents.

| Category | Agents | Purpose |
|---|---|---|
| `research/` | best-practices-researcher, framework-docs-researcher, git-history-analyzer, issue-intelligence-analyst, learnings-researcher, repo-research-analyst, stand-up-doc-reader, stand-up-email-reader | External docs, git archaeology, issue analysis, institutional learnings, repo conventions, and `/stand-up`'s cited-fact readers |
| `review/` | adversarial-reviewer, architecture-strategist, code-simplicity-reviewer, consistency-reviewer, correctness-auditor, data-integrity-guardian, performance-oracle-{python,typescript}, python-reviewer, reliability-engineer, reuse-reviewer, review-synthesizer, security-sentinel-{python,typescript}, typescript-reviewer | Review specialists across correctness, security, performance, architecture, reliability, data safety, simplicity, reuse, consistency, and language idioms, and the synthesizer that merges their findings into the review doc |
| `vote/` | generalist, maintainer, pragmatist, risk-officer, user-advocate | The five members of a vote, each judging one question from a different role |
| `workflow/` | browser-tester, lint, scope-observer, session-doc-reader, session-event-reader, session-reflector, spec-flow-analyzer | `/systems-check`'s browser tester, linting, per-unit scope observation, spec/flow analysis, and `/reflect`'s session readers and reflector |

## Typical flows

**Feature development** (bracketed steps optional; the primary checkout stays on `main`):
```
/brainstorm → [/brainstorm-walk] → /blueprint → [/blueprint-walk] → /tree <issue> → /work → /deep-review → /systems-check → [/reflect] → /preflight → /debrief → /land
```

Each step that changes files commits its own work locally, so review runs on the branch with no PR and `/systems-check` tests reviewed code. `/preflight` pushes, and CI first runs on the PR it opens, then again on each fix it pushes. The only other push is `/land`'s, for the CLAUDE.md edits you approved.

**From an issue, without questions:** in the issue's worktree, `/brainstorm autopilot <issue>`, then `/blueprint autopilot`, then the same steps from `/work` on. You start each step yourself.

**Sending a branch back:** after `/debrief`, run `/work send-back <comments>`, then every step from `/deep-review` to `/debrief` again. The report answers each comment. Repeat as often as you like.

**Multi-feature initiative:**
```
/initiative → /blueprint <workstream> → /work → /deep-review → /systems-check → /preflight → /debrief → /land → /initiative <path>   # repeat per workstream
```

`/tree` puts the issue's branch in its own worktree directory and moves the session into it; `/land` tears down its `/stack` and removes the worktree on merge.

## Structure

```
skills/          Slash commands (one SKILL.md per skill)
agents/          Subagents grouped by category (research/review/vote/workflow)
hooks/           Hook scripts + hooks.json (auto-wired when the plugin loads; declares attn's session emitter)
.claude-plugin/  Plugin manifest (makes the symlinked clone load as forge@skills-dir)
scripts/         sync-workflows.sh (run by the git pre-commit hook; regenerates .devin/workflows/); backfill-models.cjs (one-time backfill of the models: field; a dry run unless --write is given)
docs/            Plans, brainstorms, reviews, work, tests, debriefs, reflections, initiatives generated at runtime
```

## Credits

Scaffolded from [EveryInc/compound-engineering-plugin](https://github.com/EveryInc/compound-engineering-plugin) by [Every Inc](https://every.to) (Kieran Klaassen, T.M. Chow), MIT-licensed — the core workflow, the agent categories, and several skills derive from it.
