---
name: reflect
description: End-of-session friction retro and CLAUDE.md upkeep. Digests this session's transcript, has fresh readers list what went wrong with citations, has a reflector rank at most 3 blunt friction items and draft exact CLAUDE.md/AGENTS.md adds and cuts, then writes docs/reflections/, renders a local HTML report, and prints two tables to reply to. Use when the user says "reflect", "what tripped you up", "session retro", or invokes /reflect.
user-invocable: true
allowed-tools: Bash(node ${CLAUDE_SKILL_DIR}/digest.cjs *), Bash(printenv HOME), Bash(printenv CLAUDE_CODE_SESSION_ID), Bash(date +%F), Bash(git branch --show-current), Bash(git rev-parse --show-toplevel), Bash(git fetch origin main), Bash(git merge-base origin/main HEAD), Bash(git diff --stat *), Bash(git ls-files *), Bash(git remote get-url origin), Bash(wc -lw *), Bash(gh issue view *), Bash(gh issue comment *), Bash(gh pr view *), Bash(git status --porcelain), Bash(git add *), Bash(git commit -F *), Bash(git rev-parse HEAD), Bash(command -v attn), Bash(attn link *), Read, Write, Edit, Agent, Glob, Grep
---

`/reflect` looks back at this session only, the session being the branch's feature. A bundled script digests the transcript; fresh readers turn it and the branch's workflow docs into cited events; the reflector ranks friction and drafts context-file edits; this context writes the doc, the HTML and the tables. It never pushes or files anything on its own, it changes no CLAUDE.md until a reply says so, and it commits only the in-repo edits a reply applied.

Takes no arguments. Run it from the repo or one of its worktrees, by hand, near the end of the session.

## 1. Preflight

- `git rev-parse --show-toplevel` is `<repo>`. `git branch --show-current` is `<branch>`; empty (detached HEAD) stops the run: `reflect: not on a branch`.
- `<topic>` is the last `/`-segment of `<branch>`.
- `git fetch origin main` (a failure stops the run), then `git merge-base origin/main HEAD` and `git diff --stat <base>`: the diff stat, uncommitted changes included.
- `date +%F` is `<date>`. `printenv HOME` is `<home>`.
- `<work>` is `<scratchpad>/reflect`, `<scratchpad>` being the session scratchpad the system prompt names.

## 2. Digest

```
node ${CLAUDE_SKILL_DIR}/digest.cjs --out-dir <work>/digest
```

On a non-zero exit, print the script's stderr line and stop. On exit 0, stdout is the manifest path; `Read` it. `session_id`, `chunks[]` and `subagents` come from it. The manifest lists the files of this run; ignore anything else in the directory.

## 3. Select

**Workflow docs.** Work and review docs are selected by `target:`: every `<repo>/docs/{work,reviews}/*.md` whose frontmatter `target:` equals `<branch>`. Plans and brainstorms carry no `target:`, so they are selected by touch only: every `docs/` path the digest shows a `Write` or `Edit` to (`Grep` the digest files for `T: (Write|Edit) {"file_path":"` followed by a path under `<repo>/docs/`). De-dupe; drop paths that no longer exist and anything under `docs/reflections/`. `kind` is the directory: `brainstorm`, `plan`, `work` or `review`; a touched path in any other `docs/` directory is left out. No match is no docs, never a stop.

**Prior reflections.** Every `<repo>/docs/reflections/*-reflection.md` whose frontmatter `session_id` differs from this run's. The one whose `session_id` matches, if any, is `<existing>`.

**Context files.** `git ls-files -- '*CLAUDE.md' '*AGENTS.md'`, made absolute, plus `<home>/.claude/CLAUDE.md` when it exists. `wc -lw` gives `{path, lines, words}` for each.

## 4. Read, in parallel

Send every dispatch below in one message. No brief carries this context's account of the work; each holds only the inputs listed, then the model-stamp [brief line](../model-stamp/SKILL.md#the-brief-line).

- **Event readers.** `Agent` with `subagent_type: "forge:workflow:session-event-reader"`, one per `chunks[]` entry, and one for `subagents.file` when it is not `null`. The prompt is the absolute file path and its `lines` range.
- **Doc reader.** `Agent` with `subagent_type: "forge:workflow:session-doc-reader"`, once, with the workflow docs as `[{path, kind}]`. Skipped when there are no docs.

Each reader returns one fenced `json` block. Write each return verbatim to `<work>/returns/<chunk file name | subagents | docs>.json`. [Take the model line off](../model-stamp/SKILL.md#taking-the-line-off-a-return) in memory only; the saved file keeps it for the stamp in §6. A reader that errors or returns no block stops the run with its error, before any doc or stamp. When the Agent tool reports an unknown subagent type, the stop message adds one line: `Run /reload-plugins, then /reflect again.` Never swap in another agent or model.

## 5. Synthesize

`Agent` with `subagent_type: "forge:workflow:session-reflector"`, with these inputs, numbered as the agent's Inputs section numbers them:

1. every reader's events, each list labeled with the digest file it covered (the doc reader's labeled `docs`, its `notRead` included);
2. the workflow docs as `[{path, kind}]`, possibly empty;
3. the prior reflection paths, possibly empty;
4. the context files as `[{path, lines, words}]`;
5. `<repo>`;
6. the diff stat, inline;
7. the digest directory.

The model-stamp [brief line](../model-stamp/SKILL.md#the-brief-line) follows them, unnumbered.

Write the return verbatim to `<work>/returns/reflector.json`, [take the model line off](../model-stamp/SKILL.md#taking-the-line-off-a-return) in memory only, then check what is left:

- at most 3 `friction` items, IDs `F1`… in order; `edits` IDs `C1`… in order;
- every C `file` is absolute and exists, except on `create`, where it must not exist;
- every C `file` is one of the §3 context files, or, on `create`, a `CLAUDE.md` or `AGENTS.md` under `<repo>`;
- `add` has a single-line `before` and an `after` that starts with `before` plus a newline.

Then drop each C item for a file git tracks whose `after` holds one of the user's rules or one of his comments on a report, quoted or reworded, because [the rules](../rule-files/SKILL.md#privacy) and [the comments](../stage-protocol/SKILL.md#privacy) are private. Read the rule files and this branch's [round files](../stage-protocol/SKILL.md#the-round-file) that exist to compare; here a missing one stops nothing. Take a dropped item's `c_ref` off its F item.

A C item is **global** when its `file` is `<home>/.claude/CLAUDE.md`; that path alone decides it, everywhere below.

An error, a missing block or a failed check stops the run with no doc and no stamp.

`c_ref` is repaired, never checked. An item whose `fix_in` is not `CLAUDE.md` loses any `c_ref`. A `c_ref` that names no ID in `edits` is removed, and so is one an earlier F already names: each C has at most one linked F. A `CLAUDE.md` item left without one takes the single C ID its `fix` names, when the `fix` names exactly one ID in `edits` that no other F names; otherwise it is written with no `**C ref:**`.

## 6. Write the doc

**Path.** `<existing>` when there is one, rewritten whole in place. Otherwise `<repo>/docs/reflections/<date>-<NNN>-<topic>-reflection.md`, `<NNN>` one past the highest sequence among `<date>-*-reflection.md` there, from `001`. `Write` creates the directory.

**Issue.** Resolve it per [the issue-log spec](../issue-log/SKILL.md)'s issue-number resolution, verified with `gh issue view`. `issue:` holds the number, or `none`.

**Format.** The skill owns it; replies resolve against this doc alone.

````markdown
---
date: <date>
sequence: <NNN>
topic: <topic>
target: <branch>
session_id: <session_id>
issue: <n | none>
models:
  - {skill: reflect, role: main, model: <exact model ID>, effort: <number>}
---

# Reflection: <branch>

## Friction

### F1: <headline>
**Status:** `pending`
**Note:** <note>
**Fix in:** <you | code | harness | CLAUDE.md>
**Cause:** <cause>
**Seen:** <seen>
**C ref:** <C id>
**What happened:** <what>
**Fix:** <fix>
**Evidence:**
- `<cite>`: <quote>
**Reasoning:**
```text
<reasoning>
```

## Edits

### C1: <title>
**Status:** `pending`
**Op:** <add | cut | create>
**File:** <absolute path>
**Why:** <why>
**Before:**
```text
<before>
```
**After:**
```text
<after>
```
**Reasoning:**
```text
<reasoning>
```
````

- **Model stamp.** With the same write, stamp `main`, `session-reflector`, and each reader this run dispatched (`session-event-reader`, `session-doc-reader`) in `models:` per [the model-stamp spec](../model-stamp/SKILL.md#when-to-stamp), taking the agents' model lines from `<work>/returns/`, not from memory.
- **The anchor.** `### F<n>: ` or `### C<n>: ` with `**Status:**` on the line directly below is what every reply edits against. A new field goes below `**Status:**`, never between it and the heading.
- **Status vocabulary.** `pending | applied | dropped | fixed | filed | stale | reassigned | declined`. Every item is written `pending`; only a reply moves it. Rewriting `<existing>`, an item that matches one there — an F by headline, a C by op, file and before — keeps that item's status, so a repeated reply token is rejected as already acted on. A matched F that is `reassigned` or `declined` also keeps its `Fix in` and `Note`, and is written with no `**C ref:**`.
- **Optional lines.** `**Note:**` only when a reply saved one. `**C ref:**` only when the item has a `c_ref`. `**Before:**` is left out on `create` and `**After:**` on `cut`.
- **Neutralize the one-line fields.** `headline`, `title`, `what`, `fix`, `why`, each `quote` and a reply's note are free prose beside the anchors: collapse each to one line and escape heading-shaped, code-fence and bold-field-label fragments, as [the review synthesizer](../../agents/review/review-synthesizer.md#neutralizing) does.
- **Fence the exact text.** `before`, `after` and `reasoning` go in fenced `text` blocks, verbatim, so exact text survives. The fence is one backtick longer than the longest backtick run in the value, at least three.
- **Empty sections.** `_None._` under the heading.

## 7. Render the HTML

The sibling path, the doc's with `.html` for `.md`.

`Read` `${CLAUDE_SKILL_DIR}/template.html`, replace each `<!-- slot:… -->` comment with the snippets its top comment defines, and `Write` the result. Fill it **from the doc as written**, never from the reflector's return, so a later reply regenerates it the same way. Undo §6's neutralizing (remove its backslash escapes), then HTML-escape every value (`&`, `<`, `>`, `"`).

- `slot:header`: the branch.
- `slot:meta`: date, session id, `#<issue>` (left out when `none`), friction count, edit count, repeat count (items whose `Seen` is not `1st`).
- `slot:friction`: one card per F item. Tag class from Fix in (`CLAUDE.md` → `claudemd`); the `rep` span only on a repeat, reading `<seen> time`; one blockquote and cite pair per evidence line; the status class `st-<status>`; the Note when present.
- `slot:edits`: one card per C item. The path is repo-relative, or `~/.claude/CLAUDE.md (global)`. The diff block: `cut` → one `del` line per `before` line; `add` → one `add` line per `after` line after the anchor; `create` → one `add` line per `after` line. `<n> lines` counts those diff lines. The cite div holds `anchor: <before>` on `add`, and the repo-relative path otherwise.
- An empty section gets `<p class="none">None.</p>`.

## 8. Stamp

Post once per doc, after it is written. Compose, write to `<work>/stamp.md`, and post per [the issue-log spec](../issue-log/SKILL.md); skipped when `issue:` is `none`, and on a re-run that rewrote `<existing>` with its `issue:` unchanged.

```markdown
<!-- cc-forge-log v1: {"skill":"reflect","event":"reflection-written","docs":["<file>.md"]} -->

### 🪞 Reflect

<n> things got in the way while working on this. Changes are proposed to <the C items' files, repo-relative, de-duped>.
```

A global C item's file is named only as "a personal instructions file". With no C items, the second sentence is "No instruction changes are proposed." Never the friction text, a headline or a cause.

## 9. Print

Output is rendered markdown, never inside a code block:

**/reflect** — `<branch>` · <N> friction · <M> CLAUDE.md edits

| ID | Fix in | Cause | What happened | Seen |
|---|---|---|---|---|
| F1 | harness | rule | <headline> | 2nd |

`1` fix here · `2` file an issue · `3` explain · `4` it was me · `5` decline

| ID | Op | File | Change |
|---|---|---|---|
| C1 | cut | `CLAUDE.md` | <title> |

`1` apply · `2` drop · `3` explain

<link>
Report: `docs/reflections/<file>.html`
Reply with one or more, e.g. `C1-1, F1-2, F2-5 too rare`

- Cell values come from the doc; a `|` inside one is escaped as `\|`. File paths are repo-relative; the global file shows as `~/.claude/CLAUDE.md (global)`.
- `<link>` is [the HTML report's link](../stage-protocol/SKILL.md#a-link-for-a-file), printed bare. Leave its line out when there is none.
- A table with no rows is replaced by one line, `Friction: none.` or `Edits: none.`, and its action line is left out.
- The action lines are inline text, never a markdown ordered list: a numbered list after a table renders as one merged list.
- After printing, stop. Replies are handled in the section below.

## Replies

A reply is one or more comma-separated tokens, `F<n>-<1…5>` or `C<n>-<1|2|3>`, e.g. `C1-1, F1-2, F2-5 too rare`. A batch splits at every comma followed by optional whitespace and anything shaped `F<n>-<n>` or `C<n>-<n>`, and each piece is parsed on its own. Everything after a `-4` or `-5` token in its piece is its note, collapsed to one line, commas included; trailing text after any other token, or an action number its letter does not take (`C1-4`, `F2-6`), makes that piece malformed. Replies may come turns later or after `/compact`, so every batch starts from disk.

**Find the doc.** `printenv CLAUDE_CODE_SESSION_ID` and `git rev-parse --show-toplevel`; the doc is the newest `<repo>/docs/reflections/*-reflection.md` whose frontmatter `session_id` matches. `Read` it fresh for every batch; it is the only state. No doc: `reflect: no reflection for this session — run /reflect first`.

**Baseline.** Before any token runs, `git status --porcelain` is the batch's baseline: the paths already dirty, which [the commit](#commit) never stages.

**Parse.** A token that is malformed or names an ID not in the doc is rejected in one line naming it; the rest of the batch still runs. Tokens run C items first, then F items, each in ID order. An item whose `**Status:**` is not `pending` is not acted on again: one line naming its status. `-3` works on any status.

**F items** (`1` fix here · `2` file an issue · `3` explain · `4` it was me · `5` decline):

- **`-1` fix here.** First print the item's `**Fix:**` text and the exact paths it will touch. Then make the fix inline in this context, wherever it lives (under `~/.claude/` for a `harness` item), and print the paths touched. → `fixed`.
- **`-2` file an issue.** Invoke [`/issue-from-context`](../issue-from-context/SKILL.md) with the item as the framing lens: its headline, `Fix in`, `What happened`, `Fix` and the Evidence cites, never the quotes. Leave out what [the posting rules](../issue-log/SKILL.md#posting) call private. That skill owns the issue and its own preview-and-confirm. On success → `filed`, and the result line carries the issue; a cancel leaves `pending`.
- **`-3` explain.** Print the item's `Reasoning` block verbatim.
- **`-4` it was me.** `**Fix in:**` becomes `you`, and the note, when given, is saved as `**Note:**`. → `reassigned`.
- **`-5` decline.** The note, when given, is saved as `**Note:**`, the reason. → `declined`.
- **The linked C follows.** On `-4` or `-5`, the C the F's `**C ref:**` names moves to `dropped` when it is `pending`, and that drop never moves the F back; a C in any other status is untouched and the result line names it.

**C items** (`1` apply · `2` drop · `3` explain):

- **`-1` apply.** First print the item's exact `Before` and `After` as a unified diff against its `**File:**`. Then exact find-and-replace in that file: `add` replaces `Before` with `After`; `cut` removes `Before` together with one following newline (the preceding one when `Before` ends the file); `create` writes a new file holding `After`. When `Before` is not found exactly once, a `create` target already exists, or an `add`'s `After` does not start with its single-line `Before` plus a newline, → `stale` with one line saying so, and the batch continues. Otherwise → `applied`. A global item is applied only on its own explicit `-1`.
- **`-2` drop.** → `dropped`.
- **The linked F follows.** When a C reaches a status, the F whose `**C ref:**` names it moves in the same step when it is `pending`: C `applied` → F `fixed`; C `dropped` or `stale` → F `dropped`.
- **`-3` explain.** Print the item's `Reasoning` block verbatim.

**Rejected.** These are not acted on; one line says what applies: `-1` or `-2` on a `Fix in: you` item (`F2: you items take 3 or 5`); `-4` on one (`F2: already yours`); `-1` or `-2` on an item with a `**C ref:**` (`F3: use C1-1`); `-1` on a `Fix in: CLAUDE.md` item with none (`F1: no C item; use 2, 4 or 5`).

**After each token.** As soon as a token's own side effect succeeds, `Edit` the item before the next token runs: only the `**Status:**` line under its anchor, except on `-4` and `-5`, which write the linked C's `**Status:**` first, then the F's `**Status:**`, `**Note:**` (directly under it, neutralized per §6, replacing any Note already there) and `**Fix in:**` in one `Edit`, so a failure leaves the F either `pending` and untouched or fully moved. A reply never stamps `models:`.

**After each batch.** When any status moved, regenerate the HTML per §7. Print one line per token: the ID, the new status or the reason nothing changed, and the paths or issue touched, then [commit](#commit). Whether a fix belongs in this branch is the user's call, and nothing warns about it.

### Commit

Every batch ends with one commit of its own edits, so nothing a reply applied waits on a later batch. The set is every path under `<repo>` this batch's tokens wrote — a C `-1` apply and an F `-1` fix here alike — that `git status --porcelain` now shows changed, minus the batch's baseline. A path outside `<repo>` — a `harness` fix under `~/.claude/`, a global C item — is never committed; its result line says `not committed (outside the repo)`. An empty set commits nothing.

1. Write the message to `<work>/commit-msg.txt` (`<work>` per §1, outside the repo) with the Write tool: the subject `docs: apply reflection edits (reflect)`, a blank line, then the session's attribution lines.
2. Run `git add <file1> <file2> ...` with every path in the set by name, then `git commit -F <work>/commit-msg.txt`, then `git rev-parse HEAD` for `<sha>`. One plain command per Bash call, never a heredoc, never `--no-verify`, never a push or a stash.
3. **When the commit fails**, print the error.

Print `Committed <sha>: <paths>`. A baseline-dirty path the batch changed, or a failed commit, leaves those edits in the working tree, named in one line, where the next `/preflight` commits them, except a new file, which the user commits by hand. The next step is `/preflight`.

**Silence.** An item never answered stays `pending`. An unanswered C reads as not applied; no reply is ever inferred.

## The wall

Briefs carry only the inputs listed in §4 and §5 and the model-stamp [brief line](../model-stamp/SKILL.md#the-brief-line); the agents hold the rest of the wall.
