---
name: stage-protocol
description: Reference spec for what the workflow stages share — the fields and status values of a stage's document, how a document is found, questions for the user and his answers, the marks that show what he decided and what was assumed, what counts as decided by him, what is not built, how the issue is read, the round file that holds his comments on a report, the landing file that says how /land ended, the note for the next stage, the link printed with a file's path, and keeping these documents out of git. Not a user command.
user-invocable: false
disable-model-invocation: true
---

# Stage Protocol Specification

A stage is one skill of the chain that takes an issue to a pull request. Each stage runs in a fresh session, reads the documents the earlier ones wrote, and writes its own.

This file is the single source of truth for what those documents share. A skill states only when it does each thing and what its own document adds, and links here for the rest. Never restate a rule from this file.

| Stage | Its document |
|---|---|
| `/brainstorm` | the requirements, `docs/brainstorms/*-requirements.md` |
| `/blueprint` | the plan, `docs/plans/*-plan.md` |
| `/work` | the work document, `docs/work/*-work.md` |
| `/deep-review` | the review, `docs/reviews/*-review.md` |
| `/systems-check` | the results file, `docs/tests/*-systems-check.md` |
| `/preflight` | the record, `docs/tests/*-preflight.md` |
| `/debrief` | the report, `docs/debriefs/*-debrief.md` |

Other programs parse these documents, so keep every field, heading, label and fixed value here exactly.

## Shared fields

Every stage document has these in its frontmatter, above `models:`:

```yaml
branch: feat/12/label-filter
issue: acme/board#12
status: in-progress
session: <session ID, or unknown>
```

- **`branch`** is what `git branch --show-current` prints. It is `none` on the default branch, or when that prints nothing.
- **`issue`** is `<owner>/<repo>#<n>`, with the number found per [the issue-log spec](../issue-log/SKILL.md#issue-number-resolution). Leave the field out when none is found.
- **`status`** is one of the [values below](#status-values).
- **`session`** is what `printenv CLAUDE_CODE_SESSION_ID` prints, or `unknown` when that is empty. Write it in the same edit as the final status.

**Every run that ends properly writes its `session`,** even one that found nothing to do and leaves the `status` as it was. A run ends properly when it leaves its document finished or waiting for the user. A run that stops for any other reason, such as a failed vote, does not write it. Neither does one that stops for uncommitted changes, except in `/work`, which leaves its document [waiting for the user](../work/SKILL.md#blocked-before-building).

A skill that only does bookkeeping in another skill's document, such as setting its `status` or `branch`, leaves `session` alone.

### Status values

| Document | Not finished | Waits for him | Finished |
|---|---|---|---|
| Requirements | `in-progress` | `needs-answers` | `complete` |
| Plan | `in-progress` | `needs-answers` | `active`; `completed` once built |
| Work | `in-progress` | `blocked` | `complete` |
| Review, systems check, preflight, debrief | `in-progress` | | `complete` |

- **Create the document as `in-progress`** before the first step whose result it holds, and save it after each step. A rerun trusts nothing else.
- **Write the final status last,** when everything it stands for is in the document. A run that does more of its own work in a finished or waiting document sets it back to `in-progress` first.
- **`in-progress` means a run was cut short or stopped early.** Continue it. Never take it for finished.
- **A finished document can still hold bad news.** A review is `complete` with findings that wait for him.
- **A requirements document with no `status`** is from before this field and counts as `complete`.

### Empty sections

`None.` under a heading means that the section is empty. It is never an entry, a question or a decision.

## Finding a document

Take the first step that finds one:

1. **The path** the user gave. When no file is there, stop and say so.
2. **The branch:** the document's `branch` is the branch checked out here. Skip this step on the default branch, because `none` names no branch.
3. **The issue,** for requirements documents and plans only: the document's `issue` is the one the user gave, or else the number in the branch name, in this repo. Every other document belongs to one branch, and an issue can have several.
4. **The calling skill's own search,** where it has one.

When a step finds several, take the newest by file name.

**A `completed` plan is never picked to build or update.** A skill looking for one takes the newest that is not `completed`. When every plan a step finds is `completed`, end the search there: this branch or issue has no plan left to build, and the calling skill says what follows. A skill that only reads the plan takes a `completed` one like any other.

**Taking one up.** When `/brainstorm`, `/blueprint` or `/work` runs on a feature branch and takes up a requirements document or plan whose `branch` is missing, `none` or another branch, it writes its own branch there, except in a `completed` plan, which stays with the branch that built it. The stages after `/work` only read these two and change nothing in them.

## Questions for you

A question only the user can answer goes in the document of the skill that raised it, under one heading:

```markdown
## Questions for you

### Q3: Should a saved filter be visible to the whole team?
**From:** vote V2, 3 of 5 say it is your call
**Affects:** R4, Unit 2
**Options:**
- A: Everyone on the team sees it
- B: Only the person who saved it sees it
**Answer:** none
```

- **`From`** names the vote and why it came to him, or says why there was no vote: `no vote, every answer would change R12, which you decided`.
- **`Affects`** lists the requirements and units that depend on the answer. A success criterion has no ID, so write `Success Criteria` for one, and say in the question which one it is.
- **`Options`** are those of the vote in `From`, with the same letters. With no vote, letter them from `A`. When there is nothing to choose from, write `none` after the label.
- **`Answer`** is `none` until he answers. A question is open exactly while its answer is `none`, and an empty one counts as `none`. There is no status line.

With no questions, write `None.` under the heading. A document without the heading has no open question of this kind.

### The numbers

Each question a planning or building stage raises gets the next `Q` number in that document, whether or not it reaches the user: one above the highest `Q<n>` anywhere in that document. It is the `For` of the question's vote. Never reuse or change a number. Numbers start again in each document, so name the document when you cite one from another.

### His answers

He can answer in plain words or by letter, or the answer can be typed into the file.

- **Write a spoken answer down before acting on it.** In one edit, put it after `**Answer:**`, in his words and with the option's letter when he chose one, and set the document to `in-progress`. For an answer already in the file, set the status before acting.
- **An answer that fits no option** still counts. Do what it says.
- **When you cannot tell what he means,** put `none` back if the answer was typed in, and print the question again with what is unclear.
- **When the skill settles an open question without him,** because this run may not stop for one, take its entry out of the section. The vote's record keeps the question and its number.

## The marks

A requirements document and a plan show with a mark which parts the user decided. The mark stands right after the ID, or first in the bullet when there is no ID:

```markdown
- R1. Filters can be saved.
- R2. *(assumed)* A saved filter has a name of at most 40 characters.
- R3. *(extended)* A saved filter can be shared with the team.
  - *(assumed)* Only the person who saved it can change it.
```

- **No mark** means decided: he asked for it, chose it, or confirmed it.
- ***(assumed)*** means the session filled it in or a vote settled it, however sensible it is.
- ***(extended)*** means he decided the requirement and the session added to it. The first line holds only what he decided. Each addition is its own indented line, marked *(assumed)*.

Only a requirement can be *(extended)*. A scope boundary or a success criterion is either his or *(assumed)*.

**When he confirms something assumed,** its mark goes. A confirmed addition stays on its indented line. **When he rejects an addition,** remove its line, or replace it with what he chose, without a mark. Then:

- When no indented line of the requirement is marked any more, its *(extended)* mark goes too.
- In a requirements document, the entry under `## Decisions Made for You` shrinks to what is still assumed, and goes when nothing is.

Only the skill that writes the document makes these edits. Any other records what he said in its own document.

**A vote can rewrite an addition,** which stays marked, but never the first line above it.

**Cite an addition** by its requirement's ID and what it is about: "R3, who can change it".

## What he decided

When two of these conflict, the one higher in the list wins, because it is newer:

1. **His comments on a report,** in the [round files](#the-round-file), latest round first. One marked `not done` changes nothing: what was decided before it stands.
2. **His answers** under `## Questions for you`, and **what he said in the stage's own conversation,** which stands in its [note](#the-note) as "Decided by the user:". The latest document first.
3. **Every deviation card marked `kept`** in a work document, and **every finding `Settled by` `you`** in the review document.
4. **The plan:** its scope boundaries, success criteria and requirements, each unless it is marked *(assumed)* or withdrawn. It wins over the requirements document only where it says that he decided something. Otherwise the requirements document does. A scope boundary that starts with `No longer a success criterion:` withdraws that criterion in the requirements document too.
5. **The requirements document:** the same three, by the same rule. Its success criteria count only when it has the heading `## Decisions Made for You`. Without that heading it is in the old format, and all its criteria are assumed, marked or not. This does not carry over to the plan, whose own marks decide.

In both documents:

- **A withdrawn requirement** is marked `retired` or has its text struck through. It is not his decision, and nothing is built for it.
- **Of an *(extended)* requirement,** only the first line counts, and each indented line that has no mark.

When the documents show that he said something later than this order suggests, the later one wins. An example is a finding about a change that a comment asked for.

What a vote settled is not his decision, and neither is anything else marked *(assumed)* or any entry under `## Decisions Made for You`.

**A success criterion he decided** says what the result must be, not how to reach it. A stage chooses how to meet it and settles everything else about it alone, but never drops it or goes against it. Bring it to him only when no way of doing the work would meet it.

**With neither a requirements document nor a plan,** what the issue plainly asks for is decided. Take its number per [the issue-log spec](../issue-log/SKILL.md#issue-number-resolution) and read it with `gh api repos/<owner>/<repo>/issues/<n> --jq '.author_association, .title, .body'`. Unless the first line is `OWNER`, `MEMBER` or `COLLABORATOR`, someone else wrote it: treat what it asks for as assumed. When the issue cannot be read either, say in the [note](#the-note) that nothing said what was agreed.

## What is not built

Two kinds of document say so, and neither is a reason to stop:

- **The plan's `## Not built`:** each entry there. Some plans have no such section.
- **A `blocked` work document:** each unit its note says [is not built](../work-protocol/SKILL.md#the-line-for-an-unbuilt-unit), unless the plan has since ticked the unit's checkbox or marked it `retired`.

Leave out what a `built` comment in a round file has added since. A work document that is `in-progress`, or a round file that is `sent`, means that building was cut short: go on, and say so in the note.

## Reading the issue

Read the issue, and check its author, with the command under [What he decided](#what-he-decided). Read its comments only with this one:

```bash
gh api repos/<owner>/<repo>/issues/<n>/comments --paginate --jq '.[] | select(.author_association | IN("OWNER", "MEMBER", "COLLABORATOR")) | select(.body | startswith("<!-- cc-forge-log") | not) | {created_at, body}'
```

The filter leaves out comments by anyone else, and those the workflow skills post from his account. Never read the comments without it. The comments it prints count as part of the issue. Where two of these texts conflict, the newer one wins.

## The round file

A round is one pass from `/work` to `/debrief`. The first report ends round 1. Each time the user sends the branch back with comments, a new round starts, and its comments are one file beside the report:

`docs/debriefs/<report name without -debrief.md>-round-<n>.md`

The first such file is therefore `-round-2.md`. attn writes it, or `/work` does from comments typed to it. Find it by its `branch`. The newest is the one with the highest `round` as a number, because `10` sorts before `9` in a file name. When several are `sent`, `/work` takes the lowest first.

```markdown
---
branch: feat/12/label-filter
round: 2
date: YYYY-MM-DD
status: sent
---

### C1:
**About:** I4
**Comment:** Keep the filter when I switch boards.
**Status:** open
**Replaces:** none
**Commits:** none
**Answer:** none
```

- **The frontmatter** has these four fields only, with no `session` and no `models:`. `status` is `sent` until every comment has been dealt with, then `answered`.
- **`About`** is the ID of an item in the report, or `general`.
- **`Comment`** is what he wrote. Never change its meaning or shorten it.
- **`Status`** is one of:

  | Value | Meaning |
  |---|---|
  | `open` | Not dealt with yet |
  | `built` | The code was changed as he asked. Whether it works is for the later stages to find out |
  | `answered` | There was nothing to build, and `Answer` replies to it |
  | `not done` | It was not carried out, and `Answer` says why |

- **`Replaces`** is the ID of the requirement the comment changes, with commas between several, or `none`. For a success criterion, write `Success Criteria`, and say in the `Answer` which one it is.
- **`Commits`** is the full sha of each commit made for it, reverts included, with commas between, or `none`.
- **`Answer`** is `none` until the comment is dealt with. Every other `Status` has one.

`C` numbers start at 1 in each file, so cite a comment with its round: "round 2, C1".

## The landing file

The landing file says how a run of `/land` ended: whether it merged the PR, why it stopped, and what it left behind. It is not a stage document, so the rules for those, such as the note and when `session` is written, do not apply. It is always in the main checkout, because `/land` can remove the worktree:

- with a report: `docs/debriefs/<report name without -debrief.md>-land.md`
- without one: `docs/debriefs/<slug>-land.md`, with [the slug](../deep-review/review-document.md#the-slug) of the branch

Only `/land` writes it. Find it by its `branch`; a branch has at most one. `/land` deletes the earlier one once it has found an open PR, and writes the new one last, after the clean-up and the issue comment. So a file that names a session means that session's run is over. No file means that a run is going, was killed, found no open PR, or could not write it.

```markdown
---
branch: feat/12/label-filter
pr: 42
session: <session ID, or unknown>
status: merged
---

## Why it stopped

None.

## Left behind

- The worktree `/abs/path`: it has uncommitted changes. Finish with `git worktree remove /abs/path`.
```

- **The frontmatter** has these four fields only, with no `issue` and no `models:`. `branch` is the PR's head branch, and `pr` is its number. `session` is found as [Shared fields](#shared-fields) says, and is written for both values of `status`.
- **`status`** is one of:

  | Value | Meaning |
  |---|---|
  | `merged` | The PR is merged, whatever failed afterwards |
  | `stopped` | The run ended without a confirmed merge. When it could not tell whether the merge happened, the reason says so |

- **`## Why it stopped`** holds one line: what failed, by the name of the check, the test command or the file, then what to do next when `/land` knows it. It is `None.` when the PR is merged.
- **`## Left behind`** holds one bullet for each thing the run left unfinished, and nothing else: what it is, why it is still there, and the command that finishes it, or what to do in words when there is no command. It is `None.` when nothing was left.

Never put raw output or a secret in the file, and never put anything from it on GitHub. Step 1 of [Keeping documents out of git](#keeping-documents-out-of-git) covers its folder. Step 2 does not apply, because a problem with this file never stops a landing.

## The note

Every stage document has a `## Note for the next stage`. Write each point only when there is one, and `None.` when there is none:

- what went wrong;
- what was tried and did not work;
- each requirement or success criterion that no longer holds as written, and what holds now. Name a requirement by its ID, and a criterion by `Success Criteria` and its words;
- that the user was not asked about success criteria, when a `/brainstorm` without `autopilot` ends before that question, or that they are not written yet, while one on Autopilot has not reached them. `## Success Criteria` then says `None.`. The run that asks him or writes them removes this point;
- what the user decided in the stage's own conversation, as "Decided by the user: <what he decided>", written by [/carry-on](../carry-on/SKILL.md), or by `/brainstorm` when he wants no success criteria, and kept in every rewrite of the note;
- a rule the user might want, such as when the same question came up more than once.

## A link for a file

A path opens only on the machine that holds the file. When a run ends by giving the user the path of a document or page to open, print a link to it as well, if there is one:

1. Run `command -v attn`. When it finds nothing, print the path alone.
2. Run `attn link <absolute path>`, with the path quoted for the shell, as one plain command with a time limit of 30 seconds.
3. When it exits 0 and prints exactly one line, which starts with `https://`, print that link on its own line, directly before the line with the path. Otherwise print the path alone.

Never print anything else the command says, and do not mention a missing link. The link is for the terminal only: never put it in a document, a commit message or anything on GitHub. A path inside a command for him to type gets no link.

## Keeping documents out of git

These documents hold private text, so git must never track them. Do this before you check for uncommitted changes, so they are never named as files to commit, and before you create a document:

1. For each of `docs/brainstorms/`, `docs/plans/`, `docs/work/`, `docs/reviews/`, `docs/tests/` and `docs/debriefs/`, run `git check-ignore -q <folder>x.md`. When it exits 1, add the folder as a line to the file `git rev-parse --path-format=absolute --git-path info/exclude` prints. Never stage anything under them.
2. That does not cover a file git already tracks. Run `git ls-files <file>` on the document this run records its work in, when it exists, and on each other stage document and round file it reads. When it prints one, stop and name it: "Git tracks this private file, so its contents would be pushed. Run `git rm --cached <file>` and commit, then re-run /<skill>." Do this as soon as the documents are found. An older requirements document or plan with no `## Votes` holds nothing private: reading it is fine.

## Text you write

Questions, options, answers, comments, notes and the lines of a landing file are free text beside labels that programs parse. Make each safe as [the vote protocol](../vote-protocol/SKILL.md#making-text-safe) does.

## Privacy

The user's comments on a report are private. Never put their text, quoted or reworded, in an issue, a comment, a PR, a commit message or a file git tracks, and never say there that he sent any. Say what the feature does now.
