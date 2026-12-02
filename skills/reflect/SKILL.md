---
name: reflect
description: End-of-session friction retro and CLAUDE.md upkeep. Digests this session's transcript, has fresh readers list what went wrong with citations, has a reflector rank at most 3 blunt friction items and draft exact CLAUDE.md/AGENTS.md adds and cuts, then writes docs/reflections/, renders a local HTML report, and prints two tables to reply to. Use when the user says "reflect", "what tripped you up", "session retro", or invokes /reflect.
user-invocable: true
allowed-tools: Bash(node ${CLAUDE_SKILL_DIR}/digest.cjs *), Bash(printenv HOME), Bash(printenv CLAUDE_CODE_SESSION_ID), Bash(date +%F), Bash(git branch --show-current), Bash(git rev-parse --show-toplevel), Bash(git fetch origin main), Bash(git merge-base origin/main HEAD), Bash(git diff --stat *), Bash(git ls-files *), Bash(git remote get-url origin), Bash(wc -lw *), Bash(gh issue view *), Bash(gh issue comment *), Bash(gh pr view *), Read, Write, Edit, Agent, Glob, Grep
---

`/reflect` looks back at this session only, the session being the branch's feature. A bundled script digests the transcript; fresh readers turn it and the branch's workflow docs into cited events; the reflector ranks friction and drafts context-file edits; this context writes the doc, the HTML and the tables. It never commits, pushes or files anything on its own, and it changes no CLAUDE.md until a reply says so.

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

**Workflow docs.** Every `<repo>/docs/{brainstorms,plans,work,reviews,tests}/*.md` whose frontmatter `target:` equals `<branch>`, plus every `docs/` path the digest shows a `Write` or `Edit` to (`Grep` the digest files for `T: (Write|Edit) {"file_path":"` followed by a path under `<repo>/docs/`). De-dupe; drop paths that no longer exist and anything under `docs/reflections/`. `kind` is the directory: `brainstorm`, `plan`, `work`, `review`, `test`; a touched path in any other `docs/` directory is left out. No match is no docs, never a stop.

**Prior reflections.** Every `<repo>/docs/reflections/*-reflection.md` whose frontmatter `session_id` differs from this run's. The one whose `session_id` matches, if any, is `<existing>`.

**Context files.** `git ls-files -- '*CLAUDE.md' '*AGENTS.md'`, made absolute, plus `<home>/.claude/CLAUDE.md` when it exists. `wc -lw` gives `{path, lines, words}` for each.

## 4. Read, in parallel

Send every dispatch below in one message. No brief carries this context's account of the work; each holds only the inputs listed.

- **Event readers.** `Agent` with `subagent_type: "forge:workflow:session-event-reader"`, one per `chunks[]` entry, and one for `subagents.file` when it is not `null`. The prompt is the absolute file path and its `lines` range.
- **Doc reader.** `Agent` with `subagent_type: "forge:workflow:session-doc-reader"`, once, with the workflow docs as `[{path, kind}]`. Skipped when there are no docs.

Each reader returns one fenced `json` block. Write each return verbatim to `<work>/returns/<chunk file name | subagents | docs>.json`. A reader that errors or returns no block is dispatched again once with the same brief; a second failure stops the run with its error, before any doc or stamp. When the Agent tool reports an unknown subagent type, the stop message adds one line: `Run /reload-plugins, then /reflect again.` Never swap in another agent or model.

## 5. Synthesize

`Agent` with `subagent_type: "forge:workflow:session-reflector"`, with these inputs, numbered as the agent's Inputs section numbers them:

1. every reader's events, each list labeled with the digest file it covered (the doc reader's labeled `docs`, its `notRead` included);
2. the workflow docs as `[{path, kind}]`, possibly empty;
3. the prior reflection paths, possibly empty;
4. the context files as `[{path, lines, words}]`;
5. `<repo>`;
6. the diff stat, inline;
7. the digest directory.

Write the return to `<work>/returns/reflector.json`, then check it:

- at most 3 `friction` items, IDs `F1`… in order; `edits` IDs `C1`… in order;
- `c_ref` appears only on a `fix_in: CLAUDE.md` item, which must carry one, and it names an ID in `edits`;
- every C `file` is absolute and exists, except on `create`, where it must not exist;
- `cut` has `after: ""`; `create` has `before: ""`; `global: true` only on `<home>/.claude/CLAUDE.md`.

An error, a missing block or a failed check gets one re-dispatch with the same brief plus one line naming what failed. A second failure stops the run with no doc and no stamp.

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
---

# Reflection: <branch>

## Friction

### F1: <headline>
**Status:** `pending`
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

### C1: <change>
**Status:** `pending`
**Op:** <add | cut | create>
**File:** <absolute path>
**Global:** true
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

- **The anchor.** `### F<n>: ` or `### C<n>: ` with `**Status:**` on the line directly below is what every reply edits against. A new field goes below `**Status:**`, never between it and the heading.
- **Status vocabulary.** `pending | applied | dropped | fixed | filed | stale`. Every item is written `pending`; only a reply moves it.
- **Optional lines.** `**C ref:**` only when the item has a `c_ref`; `**Global:** true` only on a global item. `**Before:**` is left out on `create` and `**After:**` on `cut`.
- **`<change>`** is a phrase of at most 60 characters this context writes from the item's op and text, e.g. `Cut the stand-up paragraph`. The reflector's `why` stays in `**Why:**`.
- **Neutralize the one-line fields.** `headline`, `what`, `fix`, `why`, each `quote` and `<change>` are agent prose beside the anchors: collapse each to one line and escape heading-shaped, code-fence and bold-field-label fragments, as [the review synthesizer](../../agents/review/review-synthesizer.md) does.
- **Fence the exact text.** `before`, `after` and `reasoning` go in fenced `text` blocks, verbatim, so exact text survives. The fence is one backtick longer than the longest backtick run in the value, at least three.
- **Empty sections.** `_None._` under the heading.

**Verify on disk.** `Read` the written doc and check that it parses: the frontmatter keys, one anchor per F and C item in ID order, each with its `**Status:**` line. A failed check is one rewrite, then a stop with the error.

## 7. Render the HTML

Skipped on a clean session (no F, no C). Otherwise the sibling path, the doc's with `.html` for `.md`.

`Read` `${CLAUDE_SKILL_DIR}/template.html`, replace each `<!-- slot:… -->` comment with the snippets its top comment defines, and `Write` the result. Fill it **from the doc as written**, never from the reflector's return, so a later reply regenerates it the same way. HTML-escape every value (`&`, `<`, `>`, `"`).

- `slot:header`: the branch.
- `slot:meta`: date, session id, `#<issue>` (left out when `none`), friction count, edit count, repeat count (items whose `Seen` is not `1st`).
- `slot:friction`: one card per F item. Tag class from Fix in (`CLAUDE.md` → `claudemd`); the `rep` span only on a repeat, reading `<seen> time`; one blockquote and cite pair per evidence line; the status class `st-<status>`.
- `slot:edits`: one card per C item. The path is repo-relative, or `~/.claude/CLAUDE.md (global)`. The diff block: `cut` → one `del` line per `before` line; `add` → one `add` line per `after` line after the anchor; `create` → one `add` line per `after` line. `<n> lines` counts those diff lines. The cite div holds `anchor: <before>` on `add`, and the repo-relative path otherwise.
- An empty section gets `<p class="none">None.</p>`.

## 8. Stamp

Post once per run, after the doc verifies. Compose, write to `<work>/stamp.md`, and post per [the issue-log spec](../issue-log/SKILL.md); skipped when `issue:` is `none`.

```markdown
<!-- cc-forge-log v1: {"skill":"reflect","event":"reflection-written","paths":["docs/reflections/<file>.md"]} -->

### 🪞 /reflect — reflection written

**Doc:** `docs/reflections/<file>.md`
**Friction:** <n> items
**Proposed edits:** <the C items' files, repo-relative or `~/.claude/CLAUDE.md (global)`, comma-separated, de-duped | none>
```

Never the friction text, a headline or a cause.

## 9. Print

Output is rendered markdown, never inside a code block. A clean session prints exactly one line and nothing else:

**/reflect** — `<branch>` · no friction, no edits · `docs/reflections/<file>.md`

Otherwise:

**/reflect** — `<branch>` · <N> friction · <M> CLAUDE.md edits

| ID | Fix in | Cause | What happened | Seen |
|---|---|---|---|---|
| F1 | harness | rule | <headline> | 2nd |

`1` fix here · `2` file an issue · `3` explain

| ID | Op | File | Change |
|---|---|---|---|
| C1 | cut | `CLAUDE.md` | <change> |

`1` apply · `2` drop · `3` explain

Report: `docs/reflections/<file>.html`
Reply with one or more, e.g. `C1-1, C2-1, F2-2`

- Cell values come from the doc; a `|` inside one is escaped as `\|`. File paths are repo-relative; the global file shows as `~/.claude/CLAUDE.md (global)`.
- A table with no rows is replaced by one line, `Friction: none.` or `Edits: none.`, and its action line is left out.
- The action lines are inline text, never a markdown ordered list: a numbered list after a table renders as one merged list.
- After printing, stop. Replies are handled in the section below.

## Replies

A reply is one or more comma-separated `<F|C><n>-<1|2|3>` tokens, e.g. `C1-1, C2-1, F2-2`. Replies may come turns later or after `/compact`, so every batch starts from disk.

**Find the doc.** `printenv CLAUDE_CODE_SESSION_ID` and `git rev-parse --show-toplevel`; the doc is the newest `<repo>/docs/reflections/*-reflection.md` whose frontmatter `session_id` matches. `Read` it fresh for every batch; it is the only state. No doc: `reflect: no reflection for this session — run /reflect first`. A doc with no F and no C items rejects every reply in one line: `reflect: nothing to act on — this session was clean`.

**Parse.** A token that is malformed or names an ID not in the doc is rejected in one line naming it; the rest of the batch still runs. Tokens run C items first, then F items, each in ID order. An item whose `**Status:**` is not `pending` is not acted on again: one line naming its status. `-3` works on any status.

**F items** (`1` fix here · `2` file an issue · `3` explain):

- **`-1` fix here.** Make the fix inline in this context, wherever it lives (under `~/.claude/` for a `harness` item), uncommitted, and print the paths touched. → `fixed`. An item with a `**C ref:**` applies that C instead, as a C `-1` would: when it lands, the C → `applied` and the F → `fixed`; when the C is already `applied`, the F → `fixed`; when it is `dropped` or `stale`, or goes `stale` now, the F stays `pending` with one line naming the C's status. A global C is never applied through an F: the line names `C<n>-1` instead.
- **`-2` file an issue.** Invoke [`/issue-from-context`](../issue-from-context/SKILL.md) with the item as the framing lens: its headline, `Fix in`, `What happened`, `Fix` and `Evidence`. That skill owns the issue and its own preview-and-confirm. On success → `filed`, and the result line carries the issue; a cancel leaves `pending`.
- **`-3` explain.** Print the item's `Reasoning` block verbatim.

**C items** (`1` apply · `2` drop · `3` explain):

- **`-1` apply.** Exact find-and-replace in the item's `**File:**`: `add` replaces `Before` with `After`; `cut` replaces `Before` with nothing; `create` writes a new file holding `After`. When `Before` is not found exactly once, or a `create` target already exists, → `stale` with one line saying so, and the batch continues. Otherwise → `applied`. A `**Global:** true` item is applied only on its own explicit `-1`.
- **`-2` drop.** → `dropped`.
- **`-3` explain.** Print the item's `Reasoning` block verbatim.

**Rejected.** `-1` or `-2` on a `Fix in: you` item, and `-2` on a `Fix in: CLAUDE.md` item, are not acted on; one line names the actions that apply (`F2: you items take 3`; `F3: CLAUDE.md items take 1 or 3`).

**After each batch.** `Edit` only the `**Status:**` line under each moved item's anchor. When any status moved, regenerate the HTML per §7. Print one line per token: the ID, the new status or the reason nothing changed, and the paths or issue touched. Everything stays uncommitted for `/open-pr`; whether a fix belongs in this branch is the user's call, and nothing warns about it.

**Silence.** An item never answered stays `pending`. An unanswered C reads as not applied; no reply is ever inferred.

## The wall

**Event readers may see:** their one digest file and its line range. **May not see:** the workflow docs, the context files, other readers' returns, or this context's account of the work.

**Doc reader may see:** the workflow docs list. **May not see:** the digest, or this context's account of the work.

**Reflector may see:** the readers' events, the docs list, prior reflections, the context files, the diff stat and the digest directory. **May not see:** this context's account of the work — a session grading itself from its own summary goes easy on itself.

What is controlled and what is only instructed:

- **Controlled:** the briefs. This context writes nothing into them beyond the inputs above.
- **Instruction-only:** the digest carries the assistant's own narration as `A:` lines, and every agent holds `Read`, so it can open files beyond its inputs. Each agent is told to treat `A:` claims as claims and to ignore any summary of how the session went.
