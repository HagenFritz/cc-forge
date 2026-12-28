---
name: work-protocol
description: >
  Shared specification for the work document — the durable record /work writes
  while it builds. Owns the rules every writer obeys identically: the filename and
  frontmatter, the six sections and their formats, the D-card, the severity rubric and
  Status vocabulary, the scope-observer dispatch contract and its visibility wall, the
  observed-unit marker and resume, the reply verbs, and the terminal one-liners. Not
  user-invocable; the callers cite it and restate none of it.
user-invocable: false
disable-model-invocation: true
---

# Work Protocol Specification (v1)

`/work` writes one work document while it builds. `/deep-review` reads it and takes its
open `D1` and `D2` cards as findings, `/systems-check` tests for what a `kept` card chose,
`/preflight` reads it to see which uncommitted files the run accounts for, `/debrief` reads
it for the report, `/reflect` for friction, and `/stand-up` for its decisions and open
questions. None of them edits it.

| Caller | Does | With the doc |
|---|---|---|
| [`work`](../work/SKILL.md) | builds a plan unit by unit, or a round of the user's comments, with zero prompts | writes it, one per plan or round; acts on deviations when the user replies |

This file is the single source of truth for every rule that applies to more than one of
them. Callers embed only their own prose — where in their loop each step fires, their own
brief and return contract wording, and their own terminal wording — and reference this
spec for everything below. **Never restate a rule from this file inside a caller**, not
even paraphrased.

Throughout, **the orchestrator** means `/work`'s main session — it holds `Bash` and runs
every command; **the observer** means
`forge:workflow:scope-observer`; **a card** means one `D<severity>-<n>` block.

## Scope and non-goals

- **Deviations never leave the machine.** The review document may name a card. They never enter a PR body, are never stamped on the
  issue, and add no event to [the issue-log registry](../issue-log/SKILL.md). The work doc
  is a local artifact, and the one comment `/work` posts per run never mentions them.
- **The observer flags and never blocks.** It never gates a commit, reverts, edits, or
  re-dispatches. A card is acted on by a human reply in `/work`, or as a finding in
  `/deep-review`.
- **No "Unverified" section and no unchecked-line count.** A `Verification` line the
  observer cannot check statically is skipped silently — `/systems-check` covers
  behavior, not this doc.
- **No interactive deviation walk.** A card's `Status:` moves by a one-line reply, never a
  walk.

## Prerequisites

- A git repository. `git rev-parse --show-toplevel` resolves the repo root; `docs/work/`
  is always `<repo root>/docs/work/`. Inside a `/tree` worktree that is the worktree's own
  `docs/`.
- `docs/work/` is [kept out of git](../stage-protocol/SKILL.md#keeping-documents-out-of-git),
  scratch under `docs/work/.raw/` included. Work docs are local working artifacts, never
  committed.

## The document

One file per plan, and one per round of the user's comments, at:

```
docs/work/YYYY-MM-DD-NNN-<slug>-work.md
```

`<slug>` is the branch name, made into a slug as
[the review document's](../deep-review/review-document.md#the-slug) is, so `feat/foo`
becomes `feat-foo`. `NNN` is the highest same-date sequence in `docs/work/`
plus 1, starting at `001`; a sequence segment that is not a zero-padded integer is ignored. [Resume](#resume) finds docs by this convention — never change it.

### Frontmatter

```yaml
---
title: <one line naming the plan or round>
target: <branch name>
date: YYYY-MM-DD
plan: <repo-relative path of the plan, or of the spec, todo file or round file when there is no plan>
base: <SHA HEAD pointed at when the run started>
branch: <the same branch name>
issue: <owner>/<repo>#<n>
status: in-progress   # in-progress | blocked | complete
session: <left out until the final status is written>
models:
  - {skill: work, role: main, model: <exact model ID>, effort: <number>}
---
```

- `target:` is what [resume](#resume) matches against the current branch.
- `plan:` is [the round file](../stage-protocol/SKILL.md#the-round-file) when the user sent
  the branch back with comments. Each round has its own work document, beside the plan's.
- `base:` makes every Changes number recomputable from git alone, so resume never trusts
  in-context state.
- `branch:`, `issue:`, `status:` and `session:` follow
  [the stage protocol](../stage-protocol/SKILL.md#shared-fields). `status:` becomes
  `complete` only when every unit the plan does not mark `retired` is built and
  [the wrap-up pass](#wrap-up-mode) has been recorded. When a run ends with an unbuilt
  unit, it becomes `blocked`, also when it was
  [blocked before building](../work/SKILL.md#blocked-before-building) any. A round has no
  units: its document becomes `complete` when no comment is `open`, and `blocked` only
  before building.
- `models:` is the model stamp, in
  [the model-stamp spec's format](../model-stamp/SKILL.md#the-field), written at
  [the stamp points](#the-model-stamp).

### The model stamp

[Take the model line off](../model-stamp/SKILL.md#taking-the-line-off-a-return) every worker
and observer return and keep it for the doc update that records that return. The stamp
points, each per [the model-stamp spec](../model-stamp/SKILL.md#when-to-stamp):

- **Creation** — `main`, which every point below also stamps.
- **A unit's doc update** — `worker` and `scope-observer`, straight after the unit's
  [observed marker](#the-observed-marker) is written. A unit whose marker was already there
  is never stamped again. A committed unit recorded on [resume](#resume) whose worker return
  is lost gets one `worker` run with `model: unknown`.
- **A vote** — each member, as its short name, with the write that adds the vote's record.
- **The wrap-up pass** — `scope-observer`, straight after the wrap-up marker, under the same
  guard, plus `worker` for any dispatch made after the last unit's update.
- **A `fix` or `revert`** — `worker`, straight after the card's `Status:` moves. A `keep`
  stamps nothing.

A worker return counts when its changes are in the commit, even if it was sent back. One
that handed back a choice, or whose failed try the doc records, counts too, with the write
that records it. A
[failed](#failure) observer dispatch is never stamped. A run with no plan has no markers:
stamp `worker` straight after each update, and on resume add none for earlier work.

### Lifecycle

- **Created at the end of `/work`'s Phase 1,** before the first vote or worker, with
  frontmatter and empty sections, or earlier in Phase 1 when the run is
  [blocked before building](../work/SKILL.md#blocked-before-building). A blocked first unit or a kill still leaves a doc.
- **Updated as soon as a choice is settled, a question for the user comes up, or a unit
  fails,** so a rerun repeats no vote and loses no question.
- **Updated after every unit's commit**: `## Changes` rewritten, `## Decisions`
  rewritten, new cards appended, and the unit's
  [observed marker](#the-observed-marker) written, then
  [the model stamp](#the-model-stamp). The doc is written incrementally, never
  only at the end, so a compaction or a kill loses at most one unit's record — and resume
  rebuilds that from git.
- **Closed at wrap-up**: wrap-up cards and the note written, the issue comment posted, then
  the final `status:` and `session:`.

### Sections

Six, in this order, every heading always present:

1. `## Changes`
2. `## Decisions`
3. `## Deviations`
4. `## Questions for you`, in [the stage protocol's format](../stage-protocol/SKILL.md#questions-for-you)
5. `## Votes`, in [the vote protocol's format](../vote-protocol/SKILL.md#the-record), with its `### Skipped`
6. `## Note for the next stage`, with [what the stage protocol asks for](../stage-protocol/SKILL.md#the-note)
   and a line for each unbuilt unit

A resumed doc that lacks one of these, or `branch:`, is older. Add what is missing.

#### The line for an unbuilt unit

Later stages read it, so keep the opening words exactly. A unit that failed, and one that waits:

```markdown
- Unit 3 is not built: <what does not work>. Tried: 1. <what, and what happened> 2. <the same>. Needed: <what would clear the way>. Committed: none.
- Unit 4 is not built: waits for <Q3, or Unit 3>.
```

`Committed:` holds the full sha of a commit that holds part of the unit, or `none`.

#### The line for a comment's source

A round's document has one for each comment about an item of the report. It holds the item's `**Source:**` as it was when the round began, because `/debrief` can give the item a new one later, and `/deep-review` follows this line:

```markdown
- C1 is about <the item's Source, word for word>
```

## Changes

The complete per-file table for the plan or round, **never truncated in the doc** — a terminal copy
may truncate; the doc may not.

| File | +/- | Unit | Summary |
|---|---|---|---|
| `/absolute/path/to/repo/src/auth.ts` | +45 / -12 | 2 | Added token refresh to the middleware |

- **File** — the full absolute path, `git rev-parse --show-toplevel` joined to the
  repo-relative path, in backticks.
- **+/-** — from `git diff --numstat <base>..HEAD`.
- **Unit** — the ordinal of every unit that touched the file, comma-separated; `—` when
  there is no plan.
- **Summary** — one line, accumulated across units: the orchestrator carries a one-line
  summary per file from each worker's return and merges a later unit's line into the
  earlier one rather than appending a second.

**Rewritten wholesale on every update**, never patched: numbers from git, summaries from
the accumulated lines. A total line follows the table:
`N files changed, X insertions(+), Y deletions(-)`.

## Decisions

The run's digest: resolved `Deferred to Implementation` questions and the patterns and
constraints the run established. Bullets, **rewritten wholesale** from the orchestrator's
digest on every update,
so the doc always holds the consolidated digest rather than a log of every revision of it.

A choice with a `Q` number keeps its own line through every rewrite:
`- Q3, <question>: <answer> (<what settled it>)`. What settled it is `vote V2, 4-1`, `rule`,
`your answer`, or `the tree is clean`.

None: `_None recorded._`

## Deviations

### The D-card

```markdown
### D<severity>-<n>: <title>
**Status:** `open`   <!-- open | kept | reverted | fixed -->
**Category:** <extra | missing | changed>
**Unit:** <ordinal>: <unit title>
**Files:**
- <absolute path>
**Deviation:** <one sentence>
**Reason:** <one sentence, or "none given">
```

- **One sentence per field.** `**Files:**` is always a hyphenated list, even for one file.
- **Neutralize before writing.** `**Deviation:**` and `**Reason:**` are agent prose beside
  the anchor every reader keys on: collapse each to one line and escape heading-shaped,
  code-fence, and bold-field-label fragments, as
  [the review synthesizer](../../agents/review/review-synthesizer.md#neutralizing) does.
- `### D<severity>-<n>:` with `**Status:**` on the line directly below is the anchor every
  reply edits against. A new per-card field goes below `**Status:**`, never between it and
  the heading.
- **Cards are ordered by severity** — every `D1` card, then `D2`, then `D3` — and by `n`
  within a severity.

### Severity

| Level | When |
|---|---|
| `D1` | Crossed a plan `Scope Boundary`, or skipped or reshaped what a unit asked for — including a `Verification` line that failed at wrap-up |
| `D2` | A behavior change, or a file change, outside the unit's listed `Files` |
| `D3` | An incidental extra file touch with no behavior change |

The levels deliberately parallel review's `P1`/`P2`/`P3` while staying visibly distinct
from review findings. The rubric is tuned here, never in a caller.

### Category

Every card carries exactly one, independent of severity — the way a review finding carries
a `Category:` beside its `P` tier. The three collapse the HAZOP guide words for a deviation
from design intent.

| Category | Means |
|---|---|
| `extra` | Did something the unit did not ask for — an unlisted file, an added behavior, a crossed `Scope Boundary` |
| `missing` | Skipped part of what the unit asked for — including a `Verification` line that failed at wrap-up |
| `changed` | Did the asked-for thing differently from the unit's `Approach` |

The category picks the [reply verbs](#reply-verbs).

### Numbering

`n` is a **per-severity sequence in discovery order**: the first `D2` found is `D2-1`, the
next `D2-2`, independent of how many `D1`s exist. A card's ID never changes once written —
no renumbering, no re-grading, no deletion; cards are cited by ID in replies. On resume,
each severity continues at its highest existing `n` + 1.

### `Status:` values

`open | kept | reverted | fixed`

- `open` — the user has not replied. The initial value for every card. A card the review
  settled stays `open` here; [its verdict](#reply-verbs) is in the review document.
- `kept` — the user accepted the deviation as built.
- `reverted` — the deviating hunks were removed by a dispatched revert.
- `fixed` — **`missing` and `changed` cards only**: a dispatched fix did what the unit
  asked for.

### `Reason:`

The observer never writes `Reason:` — it never sees the worker's account. The orchestrator
fills it after the observer returns: from the worker's reported deviation when the worker
reported one matching the card, otherwise the literal `none given`. `none given` is the
signal that a deviation went unreported; there is no separate source field.

A deviation the worker reported but the observer did not flag also becomes a card: the
orchestrator assigns its severity per [the rubric](#severity) and fills `Reason:` from the
report. Only what is in the committed diff counts — a reported deviation that the
orchestrator's own review sent back and a re-dispatch removed is not carded.

### Section states

- No cards and the observer ran: `_None — the observer flagged nothing._` under the
  heading.
- No plan units to observe (the input was a spec, a todo file or a round file): `_No plan — observer not
  run._` under the heading, and no observer is dispatched for the run.
- An observer dispatch that failed: `_Unit <ordinal>: observer failed._` (or
  `_Wrap-up: observer failed._`) below the cards — distinguishable from a clean pass.

## The scope observer

`forge:workflow:scope-observer` holds `Read, Glob, Grep, Bash` and no `Write` or `Edit`,
so flagging is all it can do. It has two modes.

**The observer gets this spec's path.** The caller resolves
`${CLAUDE_SKILL_DIR}/../work-protocol/SKILL.md` to an absolute path and passes it as the
first value of every observer dispatch, in both modes. The observer reads the spec before
anything else and stops with `spec not readable: <path>` when it cannot; the caller handles
that stop as [an observer failure](#failure).

**The observer gets the model-stamp [brief line](../model-stamp/SKILL.md#the-brief-line)**
as the last value of every dispatch, in both modes. The inputs listed below are the other
values.

**In a worktree, one plain command per call.** The observer runs each `grep`, `ls`, or `git`
check as its own `Bash` call — no heredocs, chained commands, functions, or `git` inside
`$(…)` — since the worktree isolation check refuses those forms.

### `unit` mode

Audits one unit's diff against that unit's plan fields.

| Caller | When | The diff |
|---|---|---|
| `/work` | after the orchestrator's conformance review, **before** the unit's commit | the uncommitted working tree: `git diff HEAD` plus the untracked files `git status --porcelain` lists, which `git diff` never shows |
| `/work` (resume) | on resume, for a committed unit with no [observed marker](#the-observed-marker), before any new work | that unit's commit range, `git diff <base>..<head>` |

**Inputs:** this spec's absolute path, the absolute plan path, the unit ordinal, the diff or range, the
orchestrator's addenda list (empty when there are none), and optionally the working
directory — the absolute path of the tree to audit, defaulting to the current directory.

**Addenda are allowed extras.** A drive-by fix the orchestrator rode on the worker's brief
is in scope for that unit; the observer flags nothing it lists. Addenda are the
orchestrator's words, not the worker's return, so passing them does not breach the wall.
The list also holds each settled choice and each answer of the user's that bears on the
unit, stated as what to build, because it replaces what the unit's fields say.

**A unit that an earlier, failed try built in part** has commits of its own already. The
diff then also covers each of them, `git show --format= <sha>`.

### `wrap-up` mode

Runs once per doc, when every unit is built, over every unit built since `base:`. A run that
ends `blocked` leaves it to the run that builds the last unit. Units the plan marks
`retired` are not checked.

**Inputs:** this spec's absolute path, the absolute plan path, the unit ordinals to check, and optionally the working
directory, as in [`unit` mode](#unit-mode). It checks each unit's `Verification`
lines against the tree **with read-only commands only** — `grep`, `ls`, `git`, and file
reads. A line that would need project code executed is behavioral and is **skipped
silently**. A miss becomes a `D1` card naming the failed line in `**Deviation:**`. A
passing line leaves no trace.

### What the observer sees

**May see:** the plan's fields for the unit or units under audit, the plan's
`Scope Boundaries`, the diff or range, and the addenda list.

**May not see:** the worker's return — its account of what it did and why, and its model
line. A persuasive rationale would suppress the flag the card exists to raise.

**Where the wall is controlled and where it is only instructed** — stated plainly, because
an instructed wall is weaker than it looks:

- **Controlled, for the current `/work` unit's brief.** Only what the orchestrator puts in
  the brief is controlled: when the observer runs, that worker's return exists nowhere on disk and no commit message has been written from it. The next
  worker is never dispatched until the observer returns, so it never sees half-finished
  edits either.
- **Instruction-only, everywhere else.** Earlier units' `Reason:` lines and the digest sit
  in `docs/work/`, and earlier units' commit messages are in git. The observer is
  told to read git only through `git diff` and `git show --format=` (no messages), never
  `git log` messages, and never to open `docs/work/`. It holds the tools to do otherwise.

### Returns

Cards in [the D-card shape](#the-d-card) **without** `**Reason:**` and without `n` — the
orchestrator assigns `n` per [numbering](#numbering) — or the explicit line
`no deviations`. Only the model line the dispatch asks for may follow either one.

### Failure

**An observer failure never blocks.** The unit commits as it would have, the doc records
the failure per [section states](#section-states), and the run continues. The unit's
marker is written with `failed` so resume does not retry it.

## The observed marker

After a unit's doc update, the orchestrator writes one HTML comment directly under
`## Deviations`, one per line, above the cards:

```markdown
<!-- observed: <ordinal> -->
<!-- observed: <ordinal> failed -->
<!-- observed: wrap-up -->
```

**The doc update
— and so the marker — is written after the unit's commit**, so a marker's presence always
means the unit is committed and recorded. A kill between commit and doc write leaves a
committed unit with no marker, which resume repairs.

## Resume

- **Which doc.** An existing doc whose `target:` matches the current branch and whose
  `plan:` matches the plan being run is continued, never replaced; with several, the
  newest by the filename convention. `base:` is kept as written, except that a run that
  was [blocked before building](../work/SKILL.md#blocked-before-building) sets it to `HEAD`
  once the tree is clean, when nothing has been committed for a unit or a comment yet.
- **Committed but unobserved units go first.** Each committed unit with no marker is
  observed in `unit` mode against its commit range, then recorded, before any new work. A
  unit the note says [is not built](#the-line-for-an-unbuilt-unit) does not count as
  committed, because its commit holds only part of it.
- **Numbering continues** per severity at the highest existing `n` + 1.
- **Changes is recomputed** from `git diff --numstat <base>..HEAD` — never from memory.

## Reply verbs

The user replies with a verb and a card ID
(`revert D2-1`, `keep D3-2`, `fix D1-1`).

| Category | Verbs | Result |
|---|---|---|
| `extra` | `revert`, `keep` | `revert` dispatches a worker to remove it → `reverted` |
| `missing`, `changed` | `fix`, `keep` | `fix` dispatches a worker to do what the unit asked → `fixed` |

- `keep` → `kept`, with no dispatch.
- **A revert brief names the hunks, never whole files.** A file can carry in-scope and
  out-of-scope changes together.
- **A fix or revert commit is never observed.** The user ordered it, so the observer
  could only flag the correction itself. The orchestrator commits it, rewrites
  `## Changes`, and moves the card's `Status:`.
- **Before acting on any verb, `keep` included,** look for a review document
  (`docs/reviews/*.md`) whose `target:` is the branch. Read only its `status:` and the
  finding whose `**Card:**` line names the card and this work doc's file name:
  - **Its review is `in-progress`:** nothing is dispatched and no card changes, because the
    review reads and commits the same files. Say to finish `/deep-review` first.
  - **That finding is not `open`:** the review's verdict stands. Nothing is dispatched, and
    the card stays as it is.
    The reply names the finding, its `Status`, and its `Outcome` or `Skip reason`, and says
    that `/deep-review` is where to change it.
  - **Otherwise** go on. Before a `fix` or `revert`, warn that the document describes the
    tree this is about to change.
- A verb that does not apply to the card is not acted on; the reply names the verbs that
  do.
- **Silence leaves `open`.** No reply is ever inferred.

## Terminal one-liners

- **`/work`** ends with the change table — which may truncate in the terminal — then
  [the doc's link](../stage-protocol/SKILL.md#a-link-for-a-file), when there is one, followed
  by exactly: `N deviations — see <doc path>.`, the absolute doc path in backticks, `N`
  the number of cards in the doc. A run that stops before Phase 4 prints neither.

No other surface — PR body, stamp, PR comment — mentions deviations.

## Rules every work doc inherits

- **The orchestrator is the sole writer.** The observer returns cards; workers return
  reports; only the orchestrator writes the doc.
- **The observer flags, never blocks.** A failure records `observer failed` and the unit
  commits anyway.
- **The observer never sees the worker's return.** Controlled through the brief for the
  current `/work` unit; instruction-only for earlier `Reason:` lines, the digest, and earlier units' commit
  messages — and the spec says so rather than pretending otherwise.
- **Write after every unit's commit, never only at the end.** Changes, Decisions, cards,
  and the marker, in one update.
- **Numbers come from git.** Changes is recomputed from `base:`, never carried in context.
- **Cards are never renumbered, re-graded, or deleted.** `n` is per severity, discovery
  order, and resumes at highest + 1.
- **`Reason:` is the orchestrator's**, from the worker's report or `none given`.
- **Deviations stay on the machine.** Never a PR body, never a stamp, never a new issue-log
  event.
- **Only a user reply moves a card off `open`.** A verdict in the review document still
  stands for its card.
- **Other skills only read the doc.**
