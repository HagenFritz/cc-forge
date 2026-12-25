# The review document

One file per branch, written by `/deep-review`. Other programs parse it, so keep every heading, label and fixed value exactly.

This file owns the document's name, layout, statuses, codes, and the formats of `## Fixes` and `## Reviewers`. [The synthesizer](../../agents/review/review-synthesizer.md) owns what it writes itself: the Summary table, a finding's text fields, and the `## Dropped` lines. [The vote protocol](../vote-protocol/SKILL.md#the-record) owns `## Votes`.

## The file name

`docs/reviews/YYYY-MM-DD-NNN-<slug>-review.md`

### The slug

Take the branch name in lowercase, turn each run of characters outside `[a-z0-9-]` into one `-`, collapse repeated `-`, and strip `-` from both ends. When nothing is left, the slug is `unnamed`. So `feat/foo` becomes `feat-foo`.

### The number

`NNN` is that day's highest number in `docs/reviews/` plus 1, starting at `001`. Ignore a file whose number is not three digits.

## The layout

Create the file with every heading below. An empty section holds `None.`

````markdown
---
title: <what the branch does, in a few words>
branch: feat/12/label-filter
target: feat/12/label-filter
issue: <owner>/<repo>#<n>
status: in-progress
reviewed_commit: <full sha>
session: <left out until the final status is written>
date: YYYY-MM-DD
plan: <plan file name, or none>
models:
  - {skill: deep-review, role: main, model: <exact model ID>, effort: <number>}
---

# Review: <the title>

## Summary

<the synthesizer's table, or "No problems were found.">

## Issues

### P2-4: <short title>

**Status:** `done`

**Settled by:** vote V3, 4-1

**Outcome:** <one line: what was changed, and what the covering tests showed>

**Card:** D1-2 in 2026-01-15-001-feat-12-label-filter-work.md

<the synthesizer's fields: Category, Raised by, Confidence, and so on>

---

## Dropped

<the synthesizer's lines>

## Votes

None.

### Skipped

None.

## Fixes

- `<full sha>` (P2-4, behavior, reviewed): <what was fixed>

## Reviewers

| Reviewer | Model | Raised | Fixed | Left alone | Waiting | Dropped |
|---|---|---|---|---|---|---|
| correctness-auditor | claude-sonnet-5-6 | 5 | 3 | 1 | 0 | 1 |
| reuse-reviewer | claude-sonnet-5-6 | found nothing | - | - | - | - |

## Note for the next stage

<see SKILL.md, "Ending">
````

### Frontmatter

- `branch`, `issue`, `status` and `session` follow [the stage protocol](../stage-protocol/SKILL.md#shared-fields). `target` holds the branch's name too.
- `status` is `in-progress` or `complete`. It is `complete` even when findings wait for the user.
- `reviewed_commit` is `HEAD` when the file is created. After that it moves only when a round ends or the user's answer is carried out, so during a later round it still holds where the last one ended.
- `date` is the day the file was created.
- `models:` stays the last key, per [the model-stamp spec](../model-stamp/SKILL.md#when-to-stamp). Beside `main`, the roles are each reviewer's name, `review-synthesizer`, and the five voters' names.

## A finding

The heading `### P<tier>-<n>:`, a blank line, then `**Status:**` is what every edit and every reader anchors on. Never put anything between them. Never renumber or delete a finding.

| `Status` | Meaning |
|---|---|
| `open` | Not finished. Only while the document is `in-progress` |
| `done` | The problem is gone |
| `wont-fix` | Left alone, with a `Skip reason` |
| `needs-you` | Waits for the user |

These go below `**Status:**`, in this order, each with a blank line before it:

- **`Settled by`** says what decided the finding: `rule`, `quick fix`, `vote V3, 4-1` (the vote's number and its score), `test code only`, or `you`. `you` covers his answer and his comment on a report. For a comment, the `Outcome` or `Skip reason` names its round and number, such as "round 2, C1". Leave the line out while nothing has decided it, which includes a `needs-you` finding the user must decide, and on a finding that only says something not built yet is missing. An `open` finding with this line is decided and not yet fixed.
- **`Outcome`** is on every `done` and `needs-you` finding. For `done`, it says what was changed and what the covering tests showed, or names the fix that already solved it. For `needs-you`, it says what the user has to decide, or what was tried and what happened.
- **`Skip reason`** is on every `wont-fix` finding: `<code> — <why>`.
- **`Card`** is on a finding that came from the work document's deviation cards, and holds each one's ID and its work document's file name, with commas between.

### Skip reason codes

One of these eight, and nothing else. Use a code only when you can show what it needs.

| Code | Means | What the reason must show |
|---|---|---|
| `misread` | The problem is not there | What the code actually does |
| `by-design` | The behavior is intended | The comment, convention file, document or rule that says so. For a finding whose only fix is test code: `test code only, reviews create no test work` |
| `not-worth-it` | Real, but the fix is out of proportion | A reason a person can check |
| `accepted-risk` | Real, understood, and carried as it is | A reason a person can check |
| `pre-existing` | Real, but this branch did not cause it | That the branch's diff touches neither the code nor anything that calls it |
| `already-fixed` | Real, but gone before this review touched it | The commit that removed it |
| `duplicate` | The same as another finding here | That finding's ID |
| `tracked-elsewhere` | Already covered by an issue or a document | The issue number or the document |

The last column does not bind the user. When he gives a reason, in an answer or a comment, keep his words and choose the code that fits them best.

### Text you write

`Outcome`, `Skip reason`, a `Fixes` line and the note are free text beside labels that programs parse. Make each safe as [the vote protocol](../vote-protocol/SKILL.md#making-text-safe) does. In a `Skip reason`, write a comma for any long dash after the first.

## Fixes

One line per commit the review made, in the order made: the full sha, then in brackets the finding's ID; `behavior` or `no behavior change`; and `reviewed`, `not reviewed` or `undone`. A line that is `no behavior change` stays `not reviewed`, because no one reads those. When unsure whether a fix changes behavior, it does.

A correction to a fix gets its own line, under the same finding. So does a commit that carries out the user's answer. A revert the review makes on its own gets no line: the lines of the commits it reversed become `undone`. Commits `/work` made for his comments get no line either.

## Reviewers

One row per reviewer in the roster, in the roster's order.

- **`Model`** is from the reviewer's latest entry in `models:`, or `-` when it never ran.
- **`Fixed`, `Left alone` and `Waiting`** count the `done`, `wont-fix` and `needs-you` findings whose `Raised by:` names it. **`Dropped`** counts its lines under `## Dropped`. **`Raised`** is the four added up. Counts are filled in when the run ends; until then a new row has `-` in all five.
- **A reviewer with nothing to count** has one of these under `Raised`, and `-` in the columns after it:

  | Value | Meaning |
  |---|---|
  | `found nothing` | It ran and reported no problem |
  | `did not run` | It failed. Never shown as `found nothing` |
  | `language not in this change` | It was not needed |

- **`did not run` replaces the counts** when the reviewer failed in the latest round, even if it raised findings in an earlier one.
