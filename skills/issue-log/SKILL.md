---
name: issue-log
description: Reference spec for the cc-forge issue-log stamp convention — the marker format, event registry, and reader contract. Not a user command.
user-invocable: false
disable-model-invocation: true
---

# Issue-Log Stamp Specification (v1)

The issue-log convention makes a GitHub issue's comment thread a reconstructable work log. Participating skills post **one comment per stage run** — a "stamp" — with a hidden machine-readable marker on line 1 and a plain-language body below, written for someone who has only GitHub access. A reader (the `/stand-up` skill) parses the markers to rebuild what happened without inference.

This file is the single source of truth for every rule that applies to more than one skill. Writer skills embed only their own filled-in stamp template inline and reference this spec for everything else. Never restate a shared rule in a writer skill — not even paraphrased.

## Envelope

```
<!-- cc-forge-log v1: {"skill":"<skill>","event":"<event>"[, optional keys]} -->

### <glyph> <plain name>

<One plain sentence: what is different now. One or two more when the reader needs them.>

<details><summary>What the list holds (count)</summary>

- …

</details>
```

Rules:
- The marker is **line 1** of the comment body, a **single line**, followed by a blank line. Never inside a code fence or blockquote.
- The marker is an index, not the content: counts and keys in the JSON; lists and prose in the human section.
- The heading is the glyph and plain name from the [registry](#event-registry) and nothing else: no slash command, no outcome.
- The first line under the heading is a plain sentence about what is different now, never a field label or a count alone.
- **No local paths in the body**: no worktree path, no path to a workflow doc under `docs/`, no path outside the repo. Code files are named by their repo-relative path. A workflow doc's file name goes in the marker's `docs` only.
- Name each unit, finding or requirement by what it is, never by its ID alone; the IDs point into a doc the reader cannot open.
- A list longer than a few lines goes in `<details>` (blank line required after `<summary>` for inner markdown to render).
- Comment bodies cap at 65,536 characters; truncate the human section if ever near it, never the marker.

## Marker schema (v1)

Required keys:

| Key | Type | Meaning |
|---|---|---|
| `skill` | string | Writer skill name (see registry) |
| `event` | string | Event name (see registry) |

Optional keys:

| Key | Type | Meaning |
|---|---|---|
| `docs` | array | File names of the workflow docs this event produced or relies on, with no folder, e.g. `["2026-07-21-001-feat-issue-log-standard-plan.md"]`. On `work-complete` and `work-blocked`, exactly one name: the plan the run built, or the spec or todo file when there is no plan (see [Dedupe semantics](#dedupe-semantics)). |
| `followup` | bool | Marks the stamp as follow-up material for the daily reviewer |
| `blocked_by` | array | Refs gating a follow-up or a blocked run, each `owner/repo#N` |
| `pr` | number | PR number for pr events |
| `tracking` | string | `owner/repo#N` of a tracking issue this event created |

**Retired keys.** Writers no longer emit these; readers still accept them on stamps already
posted, which are never rewritten. `paths` (array) held local doc and worktree paths; `docs`
replaces it. `unit` (string) held a plan unit's ordinal and title on the retired per-unit
`work` events. `implemented`, `skipped` and `surfaced` (numbers) held how many findings
`sweep-complete` had fixed, closed without a change, and left open.

**Versioning:** additive-only within v1 — new optional keys, new event names, and new skills never bump the version. A **v2** is required only when an existing key's meaning or read type changes (e.g. `tracking` string → array). Readers skip unknown versions with a warning.

## Event registry

"Folded" means inside `<details>`; keys in parentheses go in the marker. A row that gives only the opening leaves the layout to the writer's own template.

| Skill | Event | Glyph and plain name | Human section, opening sentence first |
|---|---|---|---|
| tree | `worktree-created` | 🌳 Tree | Work has started, and the branch it is on |
| brainstorm | `requirements-written` | 🧠 Brainstorm | What will be built, or was agreed; every requirement, folded (`docs`) |
| brainstorm-walk | `brainstorm-walk-complete` | 🚶 Brainstorm walk | How the requirements changed when read through; counts accepted, modified, retired, unreviewed; glossary terms added (`docs`) |
| blueprint | `plan-written` | 📋 Blueprint | What will be built and in how many parts, or how many decisions it needs first; those decisions and each part in one sentence, folded (`docs`) |
| blueprint-walk | `blueprint-walk-complete` | 🚶 Blueprint walk | How the plan changed when read through; counts accepted, modified, retired, unreviewed; glossary terms added (`docs`) |
| work | `work-complete` | 🔨 Work | What the feature now does, and that it is not yet reviewed or tested. One per run, never per unit (`docs`) |
| work | `work-blocked` | ⚠️ Work | What stopped the run and what is needed to go on. Posted instead of `work-complete` (`docs`, optional `blocked_by`) |
| deep-review | `review-written` | 🔍 Deep review | How many of the problems found are fixed, and what the most serious one did; what was fixed, what was left alone and why, and what waits for a decision, each folded (`docs`) |
| systems-check | `systems-check-complete` | 🧪 Systems check | What was tested, and whether it works (`docs`) |
| preflight | `preflight-complete` | 🚀 Preflight | What is still broken, if anything, then the PR and how CI ended (`docs`, `pr` when one exists) |
| land | `pr-merged` | ✅ Land | What shipped, in 2-3 sentences; follow-ups (`pr`) |
| side-quest | `side-quest-filed` | 🧭 Side quest | What was found, and a link to its tracking issue (`docs`, `tracking`, `followup:true`) |
| reflect | `reflection-written` | 🪞 Reflect | How many things got in the way this session, and the files it proposes to change (`docs`) |

**Renamed events.** The retired `review-walk`'s event was `walk-complete` before it was
renamed to `review-walk-complete` for consistency with the two other walks. Stamps already posted
to GitHub carry the old name and are not rewritten — a reader encountering
`"event":"walk-complete"` on a `review-walk` marker should treat it as the same event.
No other event has been renamed; `plan-deepened` and `blueprint-walk-complete` kept their
names through the skill renames precisely so history stays readable.

**Retired events.** `test-plan-written` (`test-plan`), `test-plan-walk-complete`
(`test-plan-walk`), and `tests-run` (`test-plan-run`, with a `scope` key of `auto` or
`browser`) are no longer written. Neither are `unit-complete` and `unit-blocked` (`work`,
one per plan unit), `pr-created` (`push`, and before its renames `open-pr`, `pr` and
`ship`), `plan-deepened` (`blueprint-deepen`, earlier `deepen-blueprint`), `sweep-complete`
(`review-sweep`), or `review-walk-complete` (`review-walk`, with `followup:true` when a
finding was deferred). `review-written` is still written by `deep-review`; the retired
`quick-review` wrote it too. Stamps already posted to GitHub keep their events and keys and
are never rewritten.

Event names are these exact strings. New events join this table before any skill emits them.

## Encoding rules

- The marker line must never contain `--` outside its own delimiters — it can terminate the HTML comment early and expose the marker. When serializing string values (including `docs` file names), replace **every** occurrence, including runs: `---` → `- - -`, `Add --verbose flag` → `Add - -verbose flag`. This applies to the marker line only; the body below it may contain `--` freely.
- Marker string values are JSON: escape embedded double quotes and backslashes so the payload parses under a strict JSON parser — the reader skips unparseable stamps.

## Issue-number resolution

Precedence, evaluated top-down; first hit wins:

1. Explicit argument to the skill
2. Branch name: split on `/`, second segment if a positive integer (`feat/57/issue-log-stamps` → 57)
3. PR body: any GitHub closing-keyword reference (`close`/`fix`/`resolve` and their variants, followed by `#N`), or a `Related to #N` line. **Read-only** — skills parse these, never write a closing keyword into a body (see [preflight's pr-template.md](../preflight/pr-template.md): `Related to #N` is the only issue line a skill writes).
4. Doc frontmatter (`issue:` in side-quest docs)
5. Issue established in session context (e.g. via `/triage-issue`) — last resort: a number derived from the branch or PR always outranks a remembered one, so a stale earlier issue never wins over the branch you're on.

Before posting, verify the resolved issue exists (`gh issue view <n>`); if it errors, treat the number as unresolved — this guards against coincidentally-numeric branch segments (`feat/2026/year-name`).

If nothing resolves, **skip the stamp silently** — no error, no prompt. Skills that predate the issue (brainstorm on `main`) skip routinely; this is normal.

## Posting

- **What may leave the machine.** This covers everything a skill posts or pushes: comments, PR titles and bodies, issue text, commit messages, and images. It never contains raw log or error output (describe the error in your own words), tokens or other credentials, local or internal addresses, or personal data. Four things are private and are never mentioned, not even reworded: the user's [rule files](../rule-files/SKILL.md#privacy), [votes](../vote-protocol/SKILL.md#privacy), [the user's comments on a report](../stage-protocol/SKILL.md#privacy), and [deviations from the plan](../work-protocol/SKILL.md#scope-and-non-goals). Put any `@name` or tag in backticks, since a bare one notifies whoever owns that account, and never put a closing keyword before an issue number.
- **An unfixed security problem is only counted in a public repo,** in comments and PR bodies alike: "1 security problem waits for a decision", with no word on what or where it is. A repo is public unless `gh repo view <owner>/<repo> --json visibility -q .visibility` prints `PRIVATE` or `INTERNAL`.
- Compose the full body as text, write it to a temp file with the Write tool, and post with `gh issue comment <n> --repo <owner>/<repo> --body-file <temp-file>`. **Never inline the body in shell** — no `--body "…"`, no heredocs: ported free text (requirements, findings, defer reasons) can contain quotes, backticks, or a line that is literally `EOF`, and none of it may ever be shell-parsed.
- All stamps post **unconfirmed** — composed, written to the temp file, and posted without a preview step.
- **Failure is never fatal and never silent**: if the comment fails after the skill's real work succeeded, report one line — `couldn't stamp #<n>: <reason>` — plus the manual command, and continue. Closed issues accept comments; locked ones don't.

### Screenshots

- The main session opens every image before posting it. Images show seeded data only, never the user's real mail, calendar or files; one that shows them, or breaks the rule on what may leave the machine, is not posted.
- **None goes to a public repo.** Attach only when `gh repo view <owner>/<repo> --json visibility -q .visibility` prints `PRIVATE` or `INTERNAL`; on any other output, or an error, post without images.
- **A recording never leaves the machine.** Attach only files listed under `## Screenshots` in the results file, never one under `## Recordings` or any other `.gif`.
- Add one `--attach '<file>#<alt text>'` per image to the posting command, which needs push access. Alt text is a few plain words you write yourself, letters, digits and spaces only, because the shell parses it. For the same reason the file name holds only letters, digits and hyphens before its extension; rename one that does not fit. Do not reference the images in the body; `gh` appends them.
- If posting with images fails, post the same comment once more without them, adding a sentence that the screenshots could not be attached. If that fails too, the failure rule above applies.

## Dedupe semantics

Writers never dedupe; re-runs may emit duplicate events (re-running `/preflight`, worktree recreate, a resumed `/work`). Concurrent sessions are safe by construction — comments are append-only. The **reader** applies latest-wins per issue and `(skill, event)`, narrowed for `/work` so that two plans on one issue do not hide each other:

- `work-complete` and `work-blocked`: also by the file names in `docs`.
- The retired `unit-complete` and `unit-blocked`: also by `unit` and the plan path in `paths`.

## Reader contract

Consumers (the `/stand-up` skill) must:

1. Fetch comments via `gh api repos/{owner}/{repo}/issues/{n}/comments --paginate` (raw bodies; `gh issue view --json comments` caps at ~100).
2. Keep only comments whose author is the authenticated login **and** whose first line matches `^<!-- cc-forge-log v(\d+): (\{.*\}) -->$` — both checks, always (quote-replies copy raw markers into human comments).
3. Dispatch on the version capture; skip unknown versions and unparseable JSON with a one-line warning, never fail the run.
4. Apply latest-wins dedupe as above.
5. Accept both `docs` and the retired `paths`. Both are machine-scoped: a `docs` name is looked up under the repo's `docs/` folders, a `paths` value is used as written. Check existence before presenting; label dead ones ("worktree removed" / "not on this machine").

## Worked example

A `/work` stamp at the end of a run, posted to the plan's issue:

```markdown
<!-- cc-forge-log v1: {"skill":"work","event":"work-complete","docs":["2026-07-21-001-feat-board-label-filter-plan.md"]} -->

### 🔨 Work

The board can now be filtered by label, and the filter stays on after a refresh. It has not been reviewed or tested yet.

<details><summary>What was built in each part (2)</summary>

- **Label filter:** a menu above the board shows only the tasks with the chosen labels.
- **Remembering the filter:** the chosen labels are kept in the page address, so a refresh or a shared link keeps them.

</details>
```

Round-trip check: the REST API returns this body byte-identical; the reader regex captures version `1` and valid JSON.
