# Agents

Specialized subagents dispatched by skills via the `Task` tool. Each is a Markdown file with YAML frontmatter (`name`, `description`, `model`, optional `effort`) and a prompt body. Fully-qualified name: `forge:<category>:<agent-name>`. See [README.md](README.md) for the full catalog.

Categories: `research/ (8)`, `review/ (15)`, `vote/ (5)`, `workflow/ (7)`.

Model pins use **bare family aliases** (`opus`, `sonnet`, `haiku`, `fable`), never dated IDs — an alias tracks the latest model in its family, so pins never go stale and need no manual bumping. Every agent is pinned; none inherit. All of `review/` runs `sonnet` except `review-synthesizer` (`opus`) and `adversarial-reviewer` (`opus` + `high` — the fleet's hardest reasoning). In `vote/`, `generalist` runs `fable` + `high` and the other four `opus` + `high`. `workflow/lint` and `/stand-up`'s `stand-up-doc-reader` and `stand-up-email-reader` run `haiku`; `workflow/scope-observer` runs `sonnet` (a per-unit scope check against the plan, cheap enough to run after every unit). The research agents and `spec-flow-analyzer` carry an explicit `effort`, tiered by whether the work is mechanical or judgment: `sonnet` + `high` for `learnings-researcher` and `git-history-analyzer` (prescribed search-and-summarize); `opus` + `high` for `/blueprint`'s `repo-research-analyst`, `framework-docs-researcher`, `best-practices-researcher`, `spec-flow-analyzer` (output gates downstream decisions) and for `issue-intelligence-analyst` (root-cause clustering that grounds all of `/ideate`'s fan-out). See [README.md](README.md) for the full table.

Caveat: an alias resolves per-provider. On the Anthropic API `opus`→Opus 5 and `sonnet`→Sonnet 5, but on Bedrock and Google Cloud's Agent Platform `sonnet` resolves to Sonnet 4.5. Set `ANTHROPIC_DEFAULT_SONNET_MODEL` / `ANTHROPIC_DEFAULT_OPUS_MODEL` if that matters for your provider.

`/deep-review` runs every reviewer on every change, except those for a language the change does not contain. Its roster is the table in [its SKILL.md](../skills/deep-review/SKILL.md#the-roster); adding a reviewer means adding an agent file and a row there. `review-synthesizer` merges what they report and is not in the roster.

A reviewer file holds only the reviewer's role and what it looks for. The return format comes from the brief, and the user's preferences come from his [rule files](../skills/rule-files/SKILL.md), where an agent's own file is named after the last part of its full name. So renaming a reviewer or a voter also orphans its rule file.

Overlapping reviewers carry explicit scope boundaries in their intros to avoid duplicate findings.

`vote/` holds the five members of the vote, one role each, per [the vote protocol](../skills/vote-protocol/SKILL.md). They are separate files because the model is pinned per file and each can have its own rules. `/brainstorm autopilot`, `/blueprint`, `/work` and `/deep-review` hold votes.

`/debrief` follows the "Edits" section of `workflow/session-reflector.md` for its own suggestions and never starts the agent, so a change to that section changes both skills.

`tools:` is the second optional frontmatter field, and where an agent sets it, it is the design rather than a precaution. `workflow/scope-observer` holds `Read, Glob, Grep, Bash` and no `Write` or `Edit`, so it can flag deviations but never fix, revert, or gate them. The five voters hold only `Read, Glob, Grep`, so a vote is all they can produce. `workflow/browser-tester` holds only browser tools, so a page it reads cannot talk it into acting outside the app. `research/stand-up-doc-reader` holds only `Read`, and `research/stand-up-email-reader` only the two Outlook read tools, so neither can write a file or touch mail. The full table is in [README.md](README.md).

## Related

- **PR #51** (2026-07-13): add the rule of three to pattern-recognition-specialist — duplication is flagged for extraction only at the third occurrence, reconciling its prior second-copy bias with the reviewers' "simple duplication beats DRY" — [plan](docs/plans/2026-07-13-001-feat-rule-of-three-pattern-agent-plan.md). **No longer holds:** that agent is deleted and the reviewers' line is gone. `reuse-reviewer` owns duplication now, and the user's rule files decide what is worth a finding
- **PR #50** (2026-07-09): pin all 14 review agents to claude-sonnet-5 and extract /deep-review synthesis into a dedicated review-synthesizer agent (claude-opus-4-8) that writes the review doc; tier-table summary, dead todo-step removed — [plan](docs/plans/2026-07-09-001-feat-review-model-pins-synthesizer-plan.md)
- **PR #42** (2026-06-24): overhaul review agents — 5 new specialists, security/perf split into python+ts, de-Rails'd, phantom refs removed — closes #41
