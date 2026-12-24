# Agents

Specialized subagents the skills dispatch via the `Task` tool. Each is a Markdown file with YAML frontmatter (`name`, `description`, `model`, optional `effort`) and a prompt body. Fully-qualified name: `forge:<category>:<agent-name>`.

Models are pinned per agent using **bare family aliases** (`opus`, `sonnet`, `haiku`, `fable`) rather than dated model IDs. An alias always resolves to the latest model in its family, so pins track model releases automatically instead of needing a manual bump each generation.

| Agents | Pin |
|---|---|
| all of `review/` except the synthesizer, the adversarial reviewer, and the second opinion | `sonnet` — 1M context, opus-level review quality at lower cost |
| `review/review-synthesizer` | `opus` — highest-judgment step in `/deep-review` |
| `review/adversarial-reviewer` | `opus` + `effort: high` — race conditions, TOCTOU, and cascade failures are the fleet's hardest reasoning; runs only on large or sensitive diffs, so the cost is bounded |
| `review/second-opinion` | `fable` + `effort: high` — Fable's own read of every finding `/review-sweep` leaves open, so the walk can show where two calls agree or split; read-only, and a rejected pin only skips the pass |
| `workflow/lint` | `haiku` — mechanical, fast |
| `research/stand-up-doc-reader`, `research/stand-up-email-reader` | `haiku` — extract at most 10 cited facts each; `/stand-up` drops any fact whose source it did not hand over, so the judgment stays in the main context |
| `workflow/scope-observer` | `sonnet` — compares one unit's diff to its plan fields after every unit; flags and never acts, so the judgment cost stays small |
| `workflow/browser-tester` | `sonnet` — tries listed behaviors and reports what it saw; the main session judges and fixes |
| `workflow/session-event-reader`, `workflow/session-doc-reader` | `sonnet` — list cited friction events from one digest file or a branch's docs; never rank or judge, so the judgment stays with the reflector |
| `workflow/session-reflector` | `opus` — ranks at most 3 friction items and drafts exact CLAUDE.md/AGENTS.md edits that land in the user's context files |
| `research/learnings-researcher` | `sonnet` + `effort: high` — deterministic grep-filter-read pipeline |
| `research/git-history-analyzer` | `sonnet` + `effort: high` — runs prescribed git incantations and summarizes; callers supply the commands |
| `research/repo-research-analyst`, `research/framework-docs-researcher`, `research/best-practices-researcher`, `workflow/spec-flow-analyzer` | `opus` + `effort: high` — `/blueprint`'s research fan-out, whose output gates downstream planning decisions |
| `research/issue-intelligence-analyst` | `opus` + `effort: high` — clusters issues by root cause rather than symptom; grounds all of `/ideate`'s fan-out |

No agent uses `inherit`; every model is pinned so a run's cost and quality don't shift with the session model.

Pins are plain frontmatter — edit them if your org's model allowlist differs. Note a pin also applies when *other* skills dispatch the same agent, and it overrides (even downgrades) whatever model the main session runs. `effort` accepts `low`/`medium`/`high`/`xhigh`/`max` and overrides the session effort level.

`tools:` is an optional frontmatter field naming the exact tools an agent may use. Omit it and the agent inherits every tool available to subagents; list tools and it gets only those. Nine agents restrict it, and in every case the restriction is the design rather than a precaution — an agent that cannot reach something cannot be talked into reaching it:

| Agent | `tools:` | Why |
|---|---|---|
| `review/review-synthesizer` | `Read, Write, Glob, Grep` | consolidates findings and writes one document; it has no reason to run commands |
| `review/second-opinion` | `Read, Glob, Grep` | reads the review doc and the cited code; **no `Write`, `Edit`, or `Bash`**, so a verdict is all it can produce — `/review-sweep` checks and writes it, and no code changes on its say |
| `workflow/scope-observer` | `Read, Glob, Grep, Bash` | reads the diff and the plan; **no `Write` or `Edit`**, so a deviation card is all it can produce — it never fixes, reverts, or gates |
| `research/stand-up-doc-reader` | `Read` | reads the docs and PR bodies it is handed; no `Write`, `Edit`, or `Bash`, so a cited fact is all it can produce |
| `research/stand-up-email-reader` | `mcp__compass-devtools-dev__Outlook_List_Emails, mcp__compass-devtools-dev__Outlook_Get_Email_Details` | lists and opens sent mail; **no draft tools**, so it can never draft, send, or change a message |
| `workflow/browser-tester` | the Playwright browser tools, without the ones that run scripts, upload files, or read network or console output | reads untrusted pages while signed in as the user; **no shell, file, or mail tool**, so a page can never talk it into acting outside the browser |
| `workflow/session-event-reader`, `workflow/session-doc-reader` | `Read` | read the digest file or docs they are handed; no `Write`, `Edit`, or `Bash`, so a cited event is all they can produce |
| `workflow/session-reflector` | `Read, Glob, Grep` | reads events and the context files it proposes to change; **no `Write` or `Edit`**, so `/reflect` applies an edit only on a reply |

An alias resolves per-provider, and not every provider is current: on the Anthropic API `opus`→Opus 5 and `sonnet`→Sonnet 5, but `sonnet` resolves to Sonnet 4.6 on Claude Platform on AWS and Sonnet 4.5 on Bedrock and Google Cloud's Agent Platform. Set `ANTHROPIC_DEFAULT_SONNET_MODEL` / `ANTHROPIC_DEFAULT_OPUS_MODEL` to override, or `CLAUDE_CODE_SUBAGENT_MODEL` to force every subagent onto one model for a session.

Several were ported from [EveryInc/compound-engineering-plugin](https://github.com/EveryInc/compound-engineering-plugin), whose stack is Rails/Ruby. The Rails-specific language has been generalized; security and performance reviewers are split into Python and TypeScript variants to match this repo's stack.

## research/

| Agent | Does | Used by |
|-------|------|---------|
| `best-practices-researcher` | External best practices, conventions, implementation guidance for a tech/framework | blueprint, compound |
| `framework-docs-researcher` | Official docs, version constraints, patterns for a framework/library/dependency | blueprint, compound |
| `git-history-analyzer` | Archaeology of git history — why code evolved, who, when | triage-issue, deprecate |
| `issue-intelligence-analyst` | Fetches/analyzes GitHub issues for recurring themes and pain patterns | ideate |
| `learnings-researcher` | Searches `docs/solutions/` for relevant past solutions | blueprint, deep-review, ideate |
| `repo-research-analyst` | Repo structure, conventions, implementation patterns | triage-issue, blueprint, deprecate |
| `stand-up-doc-reader` | Reads one issue's linked docs and PR bodies into at most 10 cited facts; a blockers-only mode batches idle issues | stand-up |
| `stand-up-email-reader` | Reads the mail sent in the stand-up window into at most 10 cited facts | stand-up |

## review/

| Agent | Does | Used by |
|-------|------|---------|
| `security-sentinel-python` | Python security: injection, validation, auth/authz, secrets, OWASP | deep-review, compound |
| `security-sentinel-typescript` | TS/JS security: injection, XSS, validation, auth/authz, secrets, OWASP | deep-review, compound |
| `performance-oracle-python` | Python perf: complexity, ORM/N+1, memory, async, scalability | deep-review, compound |
| `performance-oracle-typescript` | TS/JS perf: complexity, queries, memory, async, bundle/render | deep-review, compound |
| `architecture-strategist` | Pattern compliance, design integrity, cross-boundary effects | deep-review |
| `data-integrity-guardian` | Schema constraints, transaction boundaries, consistency invariants, data lifecycle | compound |
| `correctness-auditor` | Logic bugs, broken contracts, off-by-one, branching, return values | deep-review, quick-review, systems-check, preflight |
| `reliability-engineer` | Error handling, retries, timeouts, partial failure, background-job robustness | deep-review |
| `adversarial-reviewer` | Abuse cases, race conditions, cascade failures (≥50 lines or sensitive ops) | deep-review |
| `pattern-recognition-specialist` | Design patterns, anti-patterns, naming, duplication | compound |
| `code-simplicity-reviewer` | Final pass — YAGNI violations, simplification opportunities | deep-review, quick-review, compound |
| `review-synthesizer` | Consolidates all reviewer findings into the `docs/reviews/` document (dedupe, severity, fix dependencies) | deep-review, quick-review |
| `second-opinion` | Returns one verdict (implement, wont-fix with a code, needs you) per finding the sweep left open; writes nothing | review-sweep |
| `python-reviewer` | High-bar Python: Pythonic patterns, type safety, maintainability | quick-review, compound; deep-review _opt-in via `cc-forge.local.md`_ |
| `typescript-reviewer` | High-bar TypeScript: type safety, modern patterns, maintainability | quick-review, compound; deep-review _opt-in via `cc-forge.local.md`_ |

## workflow/

| Agent | Does | Used by |
|-------|------|---------|
| `spec-flow-analyzer` | User-flow completeness, edge-case/gap discovery in a spec or plan | blueprint |
| `lint` | Detects and runs the project's linter/formatter/type-checker on changed files | preflight |
| `scope-observer` | Audits each unit's diff against its plan unit, blind to the worker's account; returns `D1`/`D2`/`D3` deviation cards and checks `Verification` lines at wrap-up | work |
| `browser-tester` | Tries the behaviors it is handed in the running app and reports what it saw; holds browser tools only | systems-check |
| `session-event-reader` | Lists every cited friction event in one file of a session transcript digest | reflect |
| `session-doc-reader` | Lists the friction a branch's workflow docs record, cited to path and line | reflect |
| `session-reflector` | Ranks at most 3 friction items and drafts exact CLAUDE.md/AGENTS.md adds and cuts under a size budget; writes nothing | reflect |

## How `/deep-review` selects reviewers

`/deep-review` does **not** hard-code its review roster. It reads `review_agents` from each project's `cc-forge.local.md` frontmatter, plus an always-run set (correctness, reliability, learnings-researcher) and conditional ones (adversarial on large/sensitive diffs). The `python-reviewer` / `typescript-reviewer` agents are opt-in: a project lists them only if it's a Python/TS codebase. Pick the matching `-python` or `-typescript` variant of the security/performance reviewers per the project's stack.

Synthesis is delegated to `review-synthesizer` — always-run infrastructure dispatched after the reviewers finish, never listed in `review_agents`. It owns the review-doc template and writes the document itself.

## Porting notes

The Rails/upstream cleanup is done:

- `lint` generalized to detect and run the project's own linter/formatter/type-checker (was Ruby+ERB only).
- `security-sentinel` and `performance-oracle` de-Rails'd and split into `-python` / `-typescript` variants.
- `kieran-python-reviewer` / `kieran-typescript-reviewer` renamed to `python-reviewer` / `typescript-reviewer` with the author-persona framing trimmed.
- `bug-reproduction-validator` and `pr-comment-resolver` deleted (no skill dispatched them).
