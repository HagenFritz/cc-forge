# The report

One file per branch, written by `/debrief`. Other programs and skills parse it, so keep every heading, label and fixed value exactly.

This file owns the report's name, layout, items, and the form of an exact edit. [SKILL.md](SKILL.md) says what goes into each section.

## The file name

`docs/debriefs/YYYY-MM-DD-NNN-<slug>-debrief.md`

The slug and the number follow the rules of [the review document](../deep-review/review-document.md#the-slug), with `docs/debriefs/` as the folder. The name never changes afterwards, because [the round files](../stage-protocol/SKILL.md#the-round-file) are named after it.

## The layout

Create the file with every heading below, in this order. An empty section holds `None.`

`````markdown
---
title: <what the branch does, in a few words>
branch: feat/12/label-filter
issue: <owner>/<repo>#<n>
status: in-progress
session: <left out until the final status is written>
round: 1
pr: <number, or none>
head_commit: <full sha>
date: YYYY-MM-DD
updated: YYYY-MM-DD
plan: <plan file name, or none>
models:
  - {skill: debrief, role: main, model: <exact model ID>, effort: <number>}
---

# Debrief: <the title>

## What this does now

<a few plain sentences>

## Still broken

### I1: The filter is lost when the board reloads
**Status:** open
**Changed in round:** 1
**Source:** 2026-01-15-001-feat-12-label-filter-systems-check.md, R12

<what does not work, what was tried, and what he has to decide, if anything>

## Things to click

**App address:** <address, or none>

<how to start the app again>

### I2: Pick two labels
**Status:** open
**Changed in round:** 1
**Source:** 2026-01-15-001-feat-12-label-filter-systems-check.md, R14

<what to do, and what should happen>

## Screenshots and recordings

- `docs/tests/2026-01-15-001-feat-12-label-filter-systems-check/R12-filter-menu.png`: <what it shows>

## Decisions

<how many questions were settled without a vote>

### I3: Should a failed upload be tried again?
**Status:** open
**Changed in round:** 1
**Source:** 2026-01-15-001-feat-12-label-filter-review.md, V3; 2026-01-15-001-feat-12-label-filter-review.md, P2-4
**Commits:** <full sha>

<what won and by how much, the best reason for it, and the losing argument>

## Suggested rules

### I4: Try a failed upload once more
**Status:** open
**Changed in round:** 1
**Source:** 2026-01-15-001-feat-12-label-filter-review.md, note
**File:** /Users/<name>/.claude/flight-rules/repos/board.md
**Before:**
```text
- <the last rule in that file>
```
**After:**
```text
- <the last rule in that file>
- <the new rule>
```

<why he might want it>

## Suggested CLAUDE.md edits

### I5: Say where label colors live
**Status:** open
**Changed in round:** 1
**Source:** 2026-01-15-001-feat-12-label-filter-work.md, note
**File:** web/CLAUDE.md
**Before:**
```text
## Styling
```
**After:**
```text
## Styling

- Label colors come from the server, never from the theme file.
```

<why a fresh agent needs it>

## Rules you went against

### I6: You kept a second copy of the filter code
**Status:** open
**Changed in round:** 1
**Source:** 2026-01-15-001-feat-12-label-filter-review.md, P3-1
**File:** /Users/<name>/.claude/flight-rules/general.md
**Before:**
```text
- <the rule as it stands>
```
**After:**
```text
- <the rule, worded so that it allows what he chose>
```

<what he chose, and which part of the rule it goes against>

## Pull request

<the number, the address, how CI ended, and what the PR does not hold yet>

## Your comments

### Round 2, C1:
**About:** I1
**Comment:** Keep the filter when I switch boards.
**Result:** done
**Answer:** The filter now stays on when you switch boards. It was tried in the app and works.

## Stages

- `/deep-review`: complete, `2026-01-15-001-feat-12-label-filter-review.md`. <what it does not cover, or what went wrong>

## Note for the next stage

None.
`````

### Frontmatter

- `branch`, `issue`, `status` and `session` follow [the stage protocol](../stage-protocol/SKILL.md#shared-fields).
- `round` is the latest round whose comments the report answers. It is 1 for the first report, and moves only in the edit that writes the final `status`.
- `head_commit` is `HEAD` when the report was written.
- `date` is the day the file was created, and `updated` the day a run last finished it.
- `models:` stays the last key, per [the model-stamp spec](../model-stamp/SKILL.md#when-to-stamp). The only role is `main`.

## An item

Everything he can point at in a comment or a reply is an item. The sections with items are "Still broken", "Things to click", "Decisions", "Suggested rules", "Suggested CLAUDE.md edits" and "Rules you went against". Any other text in them stands above their first item.

The heading is `### I<n>: <title>`. The labels follow directly below it, one per line, in the order shown above. Then comes a blank line and the text.

- **`I<n>`** counts through the whole report. A new item gets the number after the highest one in it. Never renumber, reuse or delete one, and never move an item to another section. The order within a section does not follow the numbers.
- **`Changed in round`** is the round in which a run of `/debrief` last wrote the item new or changed what it says. A [reply](SKILL.md#when-he-replies) does not change it.
- **`Source`** is a document's file name, a comma, and the ID in it: `P2-4`, `V3`, `Q2`, `R12`, `D1-2`, `Unit 3`. In a round file it is `C1`. For something with no ID, use the heading it stands under, or `note` for the note. Put `; ` between several, and repeat the file name for each. For a vote about a finding, name both. `/work send-back` follows this line and hands it on to `/deep-review`, so it has to lead to the exact place.
- **`Commits`** is the full sha of each commit the item describes and that he may want undone, with commas between. Leave the line out when there is none, or when you cannot tell which it is. When a commit holds more than this item, the text says what else.
- **`File`, `Before` and `After`** are on every item of the last three of these sections, and on no other. They are [an exact edit](#an-exact-edit).

### `Status` values

| Value | Meaning |
|---|---|
| `open` | It stands as written, or waits for his reply |
| `resolved` | It was dealt with or no longer applies, and the text says how |
| `approved` | He approved this `CLAUDE.md` edit, and `/land` has yet to commit it |
| `applied` | The edit is in its file |
| `dropped` | He turned it down, or left the rule as it is |
| `stale` | Its `Before` no longer matches the file, so it cannot be applied |

`approved` is only for a suggested `CLAUDE.md` edit, and `resolved` only for the first three sections with items. `applied`, `dropped` and `stale` are only for the last three.

## An exact edit

`File` is one file. For a rule file it is the absolute path. For a `CLAUDE.md` or `AGENTS.md` it is the path from the repo root, so it holds in every checkout.

`Before` and `After` each hold exact text in a fenced `text` block, copied character for character and never [made safe](../stage-protocol/SKILL.md#text-you-write). The fence is one backtick longer than the longest run of backticks in either text, and at least three. The line breaks next to the fences are not part of the text. An empty text is an opening fence with the closing fence on the next line.

Both hold whole lines. Which of them is empty says what the edit does:

| The edit | `Before` | `After` |
|---|---|---|
| Adds lines | An existing line, or as many as it takes to be unique | The same lines, with the new ones directly after them |
| Changes lines | The lines as they are | The lines as they will be |
| Cuts lines | The lines to cut | empty |
| Creates a file | empty | The whole file |

So an edit that cuts a line looks like this:

````markdown
**File:** web/CLAUDE.md
**Before:**
```text
- Run the old build script first.
```
**After:**
```text
```
````

And one that creates a file:

````markdown
**File:** api/CLAUDE.md
**Before:**
```text
```
**After:**
```text
# API

- Every date in a response is in UTC.
```
````

### Applying one

Take the first line that fits:

1. **It is already in the file:** `After` is not empty, the file holds it, and holds `Before` nowhere outside it. For an edit that creates a file, the file holds exactly `After`. When `After` is empty, `Before` is gone, and this edit took it out. For a rule file, `After` was already empty in the report before this reply, which shows that an earlier run had checked `Before` and started on the removal; the whole file may be gone with its last rule. For a `CLAUDE.md` or `AGENTS.md`, a commit in `git log -p origin/<base>..HEAD -- <File>` has to have taken out exactly those lines and put nothing in their place, with the branch the PR merges into as `<base>`, or the default branch. Write nothing. The edit counts as applied, because an earlier run was cut short.
2. **`Before` is empty:** write a new file that holds `After` and one line break at its end. When the file exists, the edit is `stale`.
3. **The file is missing, or does not hold `Before` exactly once, as whole lines:** the edit is `stale`. Write nothing.
4. **`After` is empty:** remove `Before` and the line break after it, or the one before it when `Before` ends the file.
5. **Otherwise** replace `Before` with `After`.

## A comment

One entry for each comment he sent, under `## Your comments`, latest round first, in the order of their numbers. The heading is `### Round <n>, C<n>:`.

- **`About` and `Comment`** are copied from the round file, word for word.
- **`Result`** is `done`, `answered` or `not done`.
- **`Answer`** says in one or two plain sentences what it does now, what he asked to know, or why it is not done.
