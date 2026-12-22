---
name: test-plan-run
description: >
  Act on a reviewed test plan's open cases in one scope: `auto` writes the automated tests
  through the outside-observer test-writer and runs the assurance filters, `browser` drives
  the flows through Playwright or the Chrome tools. A finished case is skipped, and a case
  that needs a decision waits for triage. Records every verdict in the document —
  `Status:`, the `**Filter:**` signature line, the decision fields, and an appended
  `## Receipts` block — keeps runner output and diffs beside it as evidence, moves the
  branch's test inbox entries with their cases, and renders an HTML report whose triage
  template, pasted back as `/test-plan-run triage <doc-stem>`, applies the user's answers
  and runs what they reopened. Reports receipts rather than the sentence "tests pass".
  Triggers on phrases like "run the test plan", "run the auto tests", "run the browser
  tests", "test-plan-run", passing a path to a docs/tests/*.md file, or a pasted triage
  template.
user-invocable: true
argument-hint: "[auto|browser] [path to docs/tests/*.md] | triage <doc-stem>"
allowed-tools: Bash, Read, Edit, Write, Grep, Glob, Task
---

# Test Plan Run — The Consumer

<command_purpose> Run the open cases of one scope of a reviewed test plan, or apply a pasted triage reply, leave the evidence beside the document, and report what actually ran. </command_purpose>

`/test-plan-run` obeys [the test-protocol spec](../test-protocol/SKILL.md) and embeds only its own prose: its argument parsing, how each mode drives its cases, its filled stamp template, and its terminal wording. Every shared rule — the test inbox, the reconcile pass, the case states, the preflights, the target-match gate, the assurance filters, the `**Filter:**` grammar, triage, evidence, the HTML report, the receipts fields, the completion report's shape — lives in the spec and is cited, never restated.

It is the **consumer** half of the pair. `/test-plan` writes the document and stops; this skill is what acts on it, and it is the only skill that discovers an existing document to resume.

**Invoking is the confirmation.** There is no "proceed?" prompt and no per-case gate. No mode asks anything, and this skill never calls `AskUserQuestion`. A triage paste is the user's answer, already given.

## Prerequisites

Follow [the spec's prerequisites](../test-protocol/SKILL.md#prerequisites) — the git-repo baseline, resolving `docs/tests/` from `git rev-parse --show-toplevel`, the gitignore posture, and the optional `cc-forge.local.md` keys this skill reads for the wall clock.

## Input

<scope_and_document> #$ARGUMENTS </scope_and_document>

Read the first line of the argument as **a leading token, then the rest**. The token is checked against the closed set `auto | browser | triage`:

- **`auto` or `browser`** → whatever remains after it is a path to a `docs/tests/*.md` document.
- **No leading token** → run `auto`, then `browser`. This is the no-argument default, and each mode exits cleanly on zero open cases of its tag per [the spec](../test-protocol/SKILL.md#zero-cases-in-a-mode-is-success), so the default is safe on any document.
- **An argument that is only a path** → the default scope, over that document.
- **A leading token that is not in the set and is not a path** → name it in one sentence and run the default, per [`/tldr`'s invalid-input shape](../tldr/SKILL.md). An unrecognized scope is not a stop; running nothing because of a typo is worse than running the default and saying so.
- **`triage`** → the next word is `<doc-stem>`, and the reply is **every line after the `/test-plan-run triage <doc-stem>` line**. Take those lines from the argument above when it carries them — a multi-line paste reaches it with its line breaks and its trailing spaces — and otherwise from the invoking message as it appears in this session. Either way, a blank-answer line such as `T-004: ` is a line of the reply, never dropped. A missing stem, a stem that fails [reading a pasted reply](../test-protocol/SKILL.md#reading-a-pasted-reply) step 1, or a path in place of a stem is a **stop** with one line naming it; `triage` never falls through to the default run.

There is no `all` scope: the default already covers the whole set.

## Main Tasks

### 1. Resolve the document and the inbox

- **A path was given** → use it. Verify it exists with `ls`; a missing file is a stop naming the path.
- **`triage <doc-stem>`** → `docs/tests/<doc-stem>.md`, directly under `docs/tests/`, per [reading a pasted reply](../test-protocol/SKILL.md#reading-a-pasted-reply). Absent → stop naming it.
- **No path** → auto-discover per [the spec's target-match gate](../test-protocol/SKILL.md#the-target-match-gate): the newest document directly under `docs/tests/` whose frontmatter `target:` matches the current branch — **never simply the newest file.**

  ```bash
  ls "$(git rev-parse --show-toplevel)"/docs/tests/*.md 2>/dev/null | sort -r
  ```

  Walk that list newest-first, reading each document's `target:`, and take the first match. The filename convention `YYYY-MM-DD-NNN-<slug>-test-plan.md` makes the sort deterministic.

- **No document matches this branch** → stop: "No test plan found for `<branch>` in `docs/tests/`. Run `/test-plan` first." Per [the spec's where-a-run-enters rule](../test-protocol/SKILL.md#where-a-run-enters), a missing document means the run belongs at the lenses, which is `/test-plan`'s job, not this skill's.

**The inbox** is `docs/tests/inbox/<sanitized-slug>.md`, read and written per [the spec's test inbox](../test-protocol/SKILL.md#the-test-inbox). An absent file means no entries; the first write this run needs creates it.

**Print the resolved absolute path and the scope as the first line of output**, before anything else:

```
Running <scope> over: /abs/path/to/docs/tests/<file>.md
```

A triage pass prints `triage` as its scope. Then read the document in full.

### 2. Preflight

Everything here runs **before any agent is dispatched, any test file is written, and any browser session is driven.**

1. **Git.** `git rev-parse --show-toplevel` and `git rev-parse --abbrev-ref HEAD`. Not a git repository, or a detached `HEAD`, is a stop — the target gate compares against a branch name and has nothing to compare to. Then run `git status --porcelain` once and keep its paths as this run's **dirty baseline**; [the commit](#auto) never stages a baseline path, so it carries this run's tests and nothing of the user's.

2. **[The integrity stops](../test-protocol/SKILL.md#integrity-stops)** over the inbox and the document.

3. **The target-match gate.** Apply [the spec's gate](../test-protocol/SKILL.md#the-target-match-gate) to the document's `target:` against the current branch. A mismatch **stops here**, naming both values — before the writer, before an edit, and without switching branches.

4. **[The reconcile pass](../test-protocol/SKILL.md#the-reconcile-pass)**, when the inbox exists, printing its repair lines.

5. **Triage only** → go to [step 4](#4-triage). Steps 6 and 7 run there, inside its `auto` pass.

6. **Scope-specific:**
   - `auto` → count the mode's cases, detect the runner, and stop or skip the pre-run per [no runner, no writer](../test-protocol/SKILL.md#no-runner-no-writer), which owns the order and the no-runner rule.

     A runner detected → run [the pre-run](../test-protocol/SKILL.md#the-pre-run) per the spec and record its receipts.
   - `browser` → check whether Playwright or the Chrome tools are available this session. Neither → mark the mode's open cases `blocked` per [no browser, no drive](../test-protocol/SKILL.md#no-browser-no-drive), each with `**Notes:** blocked — no browser tools`, and report it. This degrades; it never fails the run. A `browser` run never pre-runs.

7. **Read every case's state.** Parse every `### T-<NNN>:` and `### V-<NNN>:` block and its `**Mode:**` field, and place each in one row of [the case states](../test-protocol/SKILL.md#the-case-states). Only **open** cases of this scope are acted on; **finished** ones are counted as skipped; cases **awaiting triage**, **superseded**, or **cut** are passed over and not counted. Zero open cases carrying this scope's tag exits the mode per [the spec](../test-protocol/SKILL.md#zero-cases-in-a-mode-is-success) — an `auto` exit after the pre-run still appends its receipts, renders the report, reports, and stamps; on the no-argument path the run continues to the other mode rather than ending.

### 3. Run the scope

Every `Status:` write below is followed by [the `main` stamp](../test-protocol/SKILL.md#the-receipts) in the document's `models:`.

#### `auto`

1. **Regenerate the surface digest** from the current tree, the way `/test-plan` builds it — [its step 3](../test-plan/SKILL.md) owns the per-language extraction, and [the spec](../test-protocol/SKILL.md#the-surface-digest) owns what each file class contributes. Differs from the one the document was written against → emit the one-line drift warning and continue.

2. **Re-derive the repo's test conventions** — test directories, runner, live-service markers, existing fixture names — the way `/test-plan` step 4 does. The document does not carry the markers, so they are derived here, not read.

3. **Select the open cases**, per [what a re-run does](../test-protocol/SKILL.md#what-a-re-run-does), from step 2.7's states: grep the test directories for each open `auto` case's `T-NNN` ID. An open `T-NNN` case whose ID is already in a test file is **re-verified**, never rewritten; only the open cases with no test on disk go to the writer. An open `V-NNN` case is selected by the same section's revise lines. Every open case already covered → dispatch no writer and go straight to the filters. Count the finished cases passed over as skipped.

4. **Run the `delete`, `regression`, and `update` cases** per [executing revise cases](../test-protocol/SKILL.md#executing-revise-cases), grouped per file per its per-file rule: [the gate](../test-protocol/SKILL.md#the-gate) on every selected one first, then whole-file deletes yourself, within-file deletes per [delete](../test-protocol/SKILL.md#delete), and updates per [update](../test-protocol/SKILL.md#update) — each edit snapshotted and sent to the writer in a revise dispatch shaped as in step 5, a file's next case only once its previous one is recorded. A `regression` or a gate pass is recorded then and never reaches the writer. Write each case's [evidence](../test-protocol/SKILL.md#evidence) — its `<ID>.diff` before the snapshot is deleted — before its `Status:`. `redundant` cases wait for step 8.

5. **Dispatch the writer** with exactly the values its [`## Inputs` section](../../agents/test-plan/test-writer.md) names, the test-protocol spec's absolute path first, resolved per [the spec's roster](../test-protocol/SKILL.md#the-roster), then the model-stamp [brief line](../model-stamp/SKILL.md#the-brief-line):

   ```
   Task forge:test-plan:test-writer(
     - the absolute path of the test-protocol spec
     - the selected auto cases, verbatim, each with its T-NNN ID, title, steps, and expected result — or, in a revise dispatch, at most one V-NNN case per file: a within-file delete's ID and **Target test:**, or an update's ID, **Target test:**, **Why:**, and the gate's failure output trimmed per the spec's update section — or a within-file discard request naming its T-NNN and test, or a triage bug rewrite carrying the discarded T-NNN case with its original **Expected result:**
     - the regenerated surface digest
     - the repo's test conventions
     - the test directories it may read, named explicitly
     - the existing fixture names
     - the model-stamp brief line
   )
   ```

   **The directory list is the writer's only path wall, for reads and writes alike** — no tool can be path-scoped by the loader, so an unnamed directory is an unbounded one. Name them all, and name nothing outside the test tree — never `docs/tests/` or its `*.evidence/` directories; the spec, and a restore's snapshot path, are the only files outside them it reads. A returned path outside the list is not a file to keep: discard it, and report it with the case it came from.

   Snapshot every existing file a dispatch may edit, record the tree's state before it, and check each edit and every other change when the writer returns, per [writing into an existing file](../test-protocol/SKILL.md#writing-into-an-existing-file).

   [Take the model line off](../model-stamp/SKILL.md#taking-the-line-off-a-return) every writer return before checking its paths, and keep it for [the receipts step](#5-append-the-receipts).

   Its return carries files written with their case IDs, a per-test live-service hint, and a **"cases not written"** section. "Left an existing file alone" and a case the digest could not support are **expected outcomes, not failures**: carry both into the report; neither stops the run. A case the writer refused or failed to carry out records `blocked — writer refused`.

   After a revise dispatch returns, confirm each within-file delete per [the spec's delete section](../test-protocol/SKILL.md#delete), and check and run each update per [its update section](../test-protocol/SKILL.md#update), retry round included; have the writer restore any that fails.

6. **Run the filters** — [the spec's assurance filters](../test-protocol/SKILL.md#the-assurance-filters) own the three steps, their order, the breadth-first rule, the fixed reruns, and the rule that only the new tests are run. Run them yourself; the writer holds no `Bash` and runs nothing.

   - Classify a collect failure and take the one fix round per [the spec](../test-protocol/SKILL.md#classifying-a-collect-failure-and-the-one-fix-round). A placement or import failure is re-briefed by you with the right directory; an assertion or syntax failure goes back to the writer.
   - Cap every single run and the phase as a whole per [the spec's time limits](../test-protocol/SKILL.md#time-limits), including its `discarded — slow` and `discarded — timeout` rules.
   - A discard deletes a file the writer created this run yourself; a discard in a file that existed before the dispatch goes back to the writer as a within-file discard request, per [writing into an existing file](../test-protocol/SKILL.md#writing-into-an-existing-file).
   - Derive the live-service flag yourself per [the spec](../test-protocol/SKILL.md#live-service-tests): grep each written test for the live-service markers step 2 found. The writer's per-test hint is advisory — on disagreement run the full reruns and say so in one report line.
   - When a second failure discards a test and the writer's fix round said it believes **the code under test is wrong**, carry that sentence into the report verbatim. A discarded test whose author thought the code was broken is the most useful line in the run; swallowing it is how a real bug ships.

7. **Record the outcome per case**, anchored on that case's `### T-<NNN>:` or `### V-<NNN>:` heading, in this order:
   1. **Evidence** first, per [evidence](../test-protocol/SKILL.md#evidence): `<ID>.output.txt` for a case recorded `fail`, discarded, or `blocked` after something ran, `<ID>.diff` for one recorded `updated` or `deleted`.
   2. **One `Edit`** writing a `Status:` value from [the spec's five](../test-protocol/SKILL.md#the-five-status-values) and a `**Filter:**` line in [the spec's grammar](../test-protocol/SKILL.md#the-filter-line), directly under `Status:`, rewriting any existing one rather than adding a second. A case this leaves **awaiting triage** — `fail`, discarded, or a case block per [the case states](../test-protocol/SKILL.md#the-case-states) — gets `**Happened:**`, `**Decision:**`, and `**Recommended:**` in the same `Edit`, per [the decision fields](../test-protocol/SKILL.md#the-decision-fields), each written from this run's output and the case's own text. An environment block (`environment error`, `timeout`) gets none: it stays open and retries on the next run.
   3. **The inbox.** A case now **finished** moves each entry its `**Inbox:**` line names to `done`, right after its `Status:` write, per [entry states](../test-protocol/SKILL.md#entry-states). A case awaiting triage leaves its entries `planned`.

8. **Run the `redundant` cases** per [the spec's redundant section](../test-protocol/SKILL.md#redundant): check each cover, then send every removal to the writer in delete-only revise dispatches carrying only `redundant` targets, at most one per file — each still carries the test directories and conventions; the digest and fixtures may be empty — confirm each remaining file still collects, and have the writer restore any that does not. Record each outcome as in step 7, then delete the snapshot directory per [the spec](../test-protocol/SKILL.md#delete).

9. **Commit.** The test files this run wrote, updated, or deleted are committed as one commit, so the single `/push` after testing carries them. The set is every such path `git status --porcelain` now shows changed, minus the step 2.1 baseline; a file created and discarded this run is gone and is not in it. An empty set commits nothing.
   1. **Secret guard.** Apply [`/push`'s secret guard](../push/SKILL.md#phase-1-preflight) to the set. On any hit, commit nothing and name each file in the report.
   2. Write the message to a temp file outside the repository with the Write tool: the subject `test: add tests from the test plan (test-plan-run)`, a blank line, then the session's attribution lines.
   3. Run `git add <file1> <file2> ...` with every path in the set by name, deletions included, then `git commit -F <temp-file>`, then `git rev-parse HEAD` for `<sha>`. One plain command per Bash call, never a heredoc, never `--no-verify`.
   4. **When the commit fails**, report the error.

   A baseline-dirty test file this run changed stays uncommitted and is named in the report. The outcome goes in the receipts block's `Commit` field. A guard hit or a failed commit leaves the tests in the working tree, where the next `/push` would commit them — the report says so plainly.

#### `browser`

Drive each open `browser` case through Playwright or the Chrome tools, in document order, one case at a time: perform its `**Steps:**`, compare against its `**Expected result:**`, and record a `Status:` from the spec's five. A case whose environment is unavailable is `blocked`, not `fail`. A finished `browser` case is skipped and counted; a `browser` case is never a triage item and gets no decision fields.

When `${CLAUDE_SKILL_DIR}/../stack/stack.sh check` exits 0, resolve the base URL first with `${CLAUDE_SKILL_DIR}/../stack/stack.sh url` and drive every case against it: a `localhost:3000` or a bare path in a case's steps resolves against that URL, because `:3000` is the main checkout's port and driving it would test the wrong code. `url` exits 1 → mark each open browser case `blocked` with `**Notes:** blocked — stack not running; run /stack up`, and drive nothing. Outside a configured `/stack` worktree (`check` exits non-zero), cases are driven as written.

Those two `**Notes:**` reasons, `no browser tools` and `stack not running`, are the browser's environment blocks: [the case states](../test-protocol/SKILL.md#the-case-states) read either as open on the next run.

A browser run writes **no `**Filter:**` line** — that slot is the assurance filters' signature and a driven flow has no filter behind it. Anything worth noting about a case goes in its `**Notes:**` field. A case now at `pass` moves its inbox entries to `done` right after its `Status:` write.

Receipts for a browser run carry the per-case outcome in place of a runner's counts; there is no command and no exit code to report, and the fields that do not apply are stated as not applicable rather than invented. A run driven against the stack names its base URL in the block.

### 4. Triage

Reached from step 2.5. It follows [triage](../test-protocol/SKILL.md#triage) section by section; the pattern is `/reflect`'s replies — read every line, apply what is valid, reject the rest one line each.

1. **Read the reply** per [reading a pasted reply](../test-protocol/SKILL.md#reading-a-pasted-reply) steps 3–5, against the [items](../test-protocol/SKILL.md#items) as the document and the inbox stand after the reconcile pass. A rejected line changes nothing; the rest apply.
2. **Apply every accepted line** before anything runs, per [what each answer does](../test-protocol/SKILL.md#what-each-answer-does) — its write order, the triage-bound case an `update` appends, the entry a case without one gets, and the `**Triage:**` line.
3. **Run what triage opened**, per [running what triage opened](../test-protocol/SKILL.md#running-what-triage-opened): step 2.6's `auto` preflight, pre-run included, then [the `auto` steps](#auto) over only the cases this paste reopened or created, plus each discarded `T-NNN` answered `bug`, whose rewrite goes to the writer as a triage bug rewrite request. Its outcome is recorded as step 7 records any, evidence first.
4. **Result lines**, per [result lines](../test-protocol/SKILL.md#result-lines), printed before the completion report and carried into the receipts block's `Triage` field.

A paste whose every line is rejected still writes its receipts, renders the report, reports, and stamps.

### 5. Append the receipts

Append one block per mode run — a triage pass is one block — to the document's `## Receipts` section per [the spec](../test-protocol/SKILL.md#the-documents-receipts-section), opening with `### Run <YYYY-MM-DD> — <auto | browser | triage>`, the date from `date +%F`, and carrying [the receipts fields](../test-protocol/SKILL.md#the-receipts). **Append only** — never rewrite or remove an earlier run's block, and never trim the section. It is the document's run history, and a run that read it as scratch would destroy the evidence the previous run left.

Counts come from **real runner output**, parsed from what the command printed. An exit code of 0 is not a pass count.

With each block, write [its `models:` stamp](../test-protocol/SKILL.md#the-receipts).

### 6. Render the report

Once per invocation, after its last document and inbox write, render `docs/tests/<doc-stem>.html` from `${CLAUDE_SKILL_DIR}/../test-protocol/report-template.html` per [the report](../test-protocol/SKILL.md#the-report), from the document as written, the inbox, the document's [evidence](../test-protocol/SKILL.md#evidence), and the requirement list. Build that list the way `/test-plan` does — [its steps 1 and 2](../test-plan/SKILL.md) find the origin plan and brainstorm and descend [the spec-lens input ladder](../test-protocol/SKILL.md#spec-lens-input-ladder) — for the report only: no list is not a stop here, and each requirement then shows by its ID alone. Open the page with `open` on macOS and `xdg-open` elsewhere. A render or open failure is one report line, per [its failure posture](../test-protocol/SKILL.md#failure-posture), never a stop.

### 7. Report

Print a triage pass's result lines first. Then emit [the spec's `/test-plan-run` completion report](../test-protocol/SKILL.md#the-completion-report) with `Test run complete` as the heading — or, while any [item](../test-protocol/SKILL.md#items) stands, the spec's `⚠️` heading with the item count — filled from the document and the inbox as re-read after this run's writes, `**Report:**` naming step 6's page or its failure line. On the no-argument path the outcome list is the `auto` one, and the browser mode adds one line under it: `browser — <n> pass / <n> fail / <n> blocked / <n> skipped`.

Add, below the list, any line this run owes the reader and the spec's sections do not hold: every `discarded — slow` and `discarded — timeout` case ID, per [the spec's time limits](../test-protocol/SKILL.md#time-limits), the digest drift warning, a live-service disagreement, the writer's "cases not written" lines, a returned path outside the test directories, a "the code under test may be wrong" sentence carried from a fix round, and each inbox entry skipped for a bad target.

Close with [the spec's next-steps block](../test-protocol/SKILL.md#the-next-steps-block), every `/test-plan-run` line that applies.

### 8. Stamp the linked issue

Follow [the spec's `tests-run` section](../test-protocol/SKILL.md#tests-run) — it owns the body's fields, when `**Triage:**` appears, and the rule that **every terminal outcome stamps**, including a run that wrote nothing, ran nothing, or found zero open cases in its mode. A stop before the preflight passes posts no stamp, because no run happened. Issue-number resolution (including the silent skip when none resolves), posting mechanics, marker encoding, and the never-fatal failure posture are [the issue-log spec's](../issue-log/SKILL.md).

Compose the body below, write it to a temp file with the Write tool, and post:

```markdown
<!-- cc-forge-log v1: {"skill":"test-plan-run","event":"tests-run","scope":"<auto|browser>"} -->

### 🧾 /test-plan-run — tests run (`<scope>`)

**Doc:** `docs/tests/<filename>`
**Scope:** <auto | browser>
**Result:** <n> pass / <n> fail / <n> blocked / <n> skip
**Revised:** <n> deleted / <n> updated / <n> still valid / <n> regression / <n> blocked
**Receipts:** `<command>` → exit <code>, <n> passed
**Discarded:** <n> (<case id: filter>, …)
**Uncovered:** <n> uncovered stale tests
**Triage:** <n> retry / <n> bug / <n> update / <n> drop / <n> rejected
```

The `**Triage:**` line is written on a triage pass only, whose `scope` is `auto`.

```bash
gh issue comment <issue> --repo <owner>/<repo> --body-file <temp-file>
```

A no-argument run that covered two modes stamps **once per mode**, each with its own `scope`, so the issue thread carries one durable marker per scope actually run.

## What this skill never does

- **It never edits or writes a test file in the main session.** Every test change goes through the writer and the checks in [writing into an existing file](../test-protocol/SKILL.md#writing-into-an-existing-file); a whole-file delete is the one thing it does itself. When the writer refuses or fails, the case is `blocked — writer refused`.
- **It never rewrites a test on disk**, past the narrow changes [the spec](../test-protocol/SKILL.md#what-a-re-run-does) allows: a within-file `delete`, a `redundant`, or a discard removing its named test, an `update` correcting its stale check, and a triage `bug` rewrite of a discarded case. There is no `--rewrite` flag and no prompt that offers one; a triage answer is how a human asks for anything else.
- **It never runs a finished case again.** No flag or argument forces one, and a case awaiting triage waits for a triage paste.
- **It never runs the suite.** Only this run's new or re-verified tests, the gate's single targets, and the pre-run's touched test files, per the spec — the suite runs once in CI, on the PR `/push` opens after testing.
- **It never pushes or stashes.** Its one commit is [step 9](#auto)'s, of this run's test files only.
- **It never dispatches a lens or the synthesizer**, and no triage answer reaches one. A document that does not exist, and an inbox entry nobody has decided on, are `/test-plan`'s to plan.
- **It never calls `AskUserQuestion`.** A decision the run cannot make goes into the document and the report, and comes back as a triage paste.
- **It never touches a cut case**, per [the spec](../test-protocol/SKILL.md#the-five-status-values).
- **It never switches branches.** A `target:` mismatch is a stop, not a checkout.
