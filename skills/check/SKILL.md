---
name: check
description: "Apply the test policy to the tests around the current branch's changes: delete the ones that do not matter, update the ones that do, write the few critical ones missing, fix code a test proves wrong, and make one local commit, all with zero prompts. Then, when the UI changed, go through the critical browser flows with the user, one at a time. Reads its rules in test-policy.md beside this skill. Use after review and before /push, when the user says 'check this branch', 'check the tests', 'run the browser checks', or invokes /check."
argument-hint: "[path to the branch's plan]"
allowed-tools: Bash, Read, Edit, Write, Grep, Glob
---

# Check — Keep Only the Tests That Matter

`/check` runs once, after review and before `/push`. Everything before the browser flows runs with zero prompts, in this session, with no agents. It writes no document and reads no review or work doc.

`${CLAUDE_SKILL_DIR}/test-policy.md` decides which tests should exist. Read it on every run.

## Phase 1: Preflight

1. Run `git rev-parse --show-toplevel`. When it fails, stop: "Not a git repository — run /check inside the repo whose branch you want checked."
2. Run `git branch --show-current` for `<branch>`. When it prints nothing, stop: "HEAD is detached. Check out a feature branch, then re-run /check."
3. Run `git symbolic-ref refs/remotes/origin/HEAD` and strip `refs/remotes/origin/` for `<default>`. When that fails, `<default>` is `main` if `git rev-parse --verify origin/main` succeeds, else `master`. When `<branch>` is `<default>`, stop: "You're on `<default>`. Run /check on a feature branch."
4. Run `git status --porcelain`. When it prints anything, stop and name each path: "/check needs a clean tree because it commits its own edits. If an interrupted /check run left these, discard them (`git restore <path>`, and delete its new files) and re-run; it redoes the work. Otherwise commit them with /commit-all, then re-run /check." Never run the restore yourself.
5. Read the policy file. When it is missing or unreadable, stop and name its absolute path.
6. Run `git fetch origin <default>`; a failure stops the run with the error. When `git log --oneline origin/<default>..HEAD` is empty, stop: "Nothing on `<branch>` is ahead of origin/<default> — nothing to check."
7. **Find the plan.** Use the argument path; one that does not exist stops the run. With no argument, use the newest `docs/plans/*.md` that matches the branch's issue number or title, never simply the newest. With no match, the diff and commit messages show intent.

## Phase 2: Tests

Rules for every step:

- **Never run the suite.** Run only the named test files or tests, with the repo's documented test command and default settings. Never turn on live-service tests.
- **Never reach a live service.** Before running a file, check that its outside calls are faked. A test that would reach a real service with this machine's credentials is not run, and is reported as not run. A test `/check` writes or edits fakes every outside call, never reads credentials, and never writes outside the repo's test and temp directories.
- **Run tests once, not in watch mode.** A run that times out passed nothing: report each of its tests as not run, naming the timeout, and do not retry.
- **Passed** means the runner reported that exact test as passed. Skipped, expected failure, and zero collected are not passes.
- **Never weaken, skip, or loosen a test to make it pass.**
- **Fix code only in files the branch changed.** A code fix that does not turn its test green is undone, not retried.
- **An undo reverses one attempt, never a whole file,** because one file can hold several edits.

### Step 1: Judge

Read `git diff -M -C origin/<default>...HEAD`, deleted files included. Candidates are the tests in:

- test files the branch changed;
- test files that import a changed module, or name a changed or removed symbol or route;
- test files the repo's naming convention pairs with a changed file.

Judge a candidate only when it calls, requests, renders, or mocks a function, route, or component whose lines the diff changed or removed. Pure moves, and reindents that change no behavior, do not count as changes. Leave alone a test that reaches the changed code only through other code, and look no wider for tests to delete.

Judge each test on its own, not the file, whether it passes or fails and whoever wrote it. The default is delete: keep a test only when you can name the policy item it matches. "Another test covers it" counts only when that other test is being kept, and the reason names it. A test for behavior the branch removed on purpose, by the same standard as [step 4](#step-4-resolve), goes with the reason `behavior removed`.

**Repo keep rules win.** A test that the `CLAUDE.md` or `AGENTS.md` files applying to its directory say to keep is never deleted. Take them literally: a blanket "do not delete tests" turns deletion off, and the report says so. An instruction file that names a test, or its file, as what enforces a rule counts as saying to keep it, wherever that instruction file is. Before deleting, search the repo's `CLAUDE.md` and `AGENTS.md` files for the test file's name.

### Step 2: Delete

First run, whole and once, every file that holds a judged test. Then delete every judged test the policy does not keep.

**Before deleting a failing test, look at why it fails.** When the code is clearly wrong, fix the code, or report the bug first, then delete the test.

Before removing a helper, fixture, or snapshot it used, search the repo to confirm nothing else uses it. Remove a file left with no tests and nothing that other files import.

### Step 3: Run

Run, whole, every remaining file that held a judged test. When a deletion stops a file from loading, put that deletion back and run the file again. When a test named as covering a deleted one does not pass here because it was skipped or cannot run, put the deleted test back.

### Step 4: Resolve

A failing test in these files that the branch broke is judged too, even if step 1 left it alone, so it may be deleted here, after the same look at why it fails. Decide whether the branch broke it from the diff, never by running the base branch. For each failure that remains:

- **It cannot run** (a missing database, credential, or service) — leave it unchanged and report it as not run.
- **The diff does not explain it** — leave it failing and report it.
- **The branch changed the behavior on purpose,** as the plan or diff shows — update the test and run it. The diff shows purpose only when something besides the changed lines supports it: a commit message, a caller or UI changed to match, or a doc. A change with no such support is unclear.
- **The code is clearly wrong** — fix the code and run the test.
- **It is unclear which is wrong** — leave the test failing in its original text, and report it first.

When an updated test does not pass, put its original text back and report it first.

### Step 5: Write

Write a new test for each risk in the changed code that no kept test covers and that [the policy](test-policy.md#what-earns-a-test) allows a new test for. Be stingy: zero new tests is a normal result.

Run each new test. When it fails because the code is clearly wrong, fix the code. A new test that still does not pass, or cannot run, is removed and its problem reported first.

### Step 6: Final run

When anything changed since step 3, run every kept, updated, and new test once more. When a test that passed earlier now fails, rerun that test alone. When it fails again and a later fix explains it, undo that fix and run once more. Otherwise leave it and report it. There are no further rounds. Afterward, remove any new test that is not passing, put back the original text of any such updated test, and report each one first.

### Step 7: Commit

1. Run `git status --porcelain`. Restore or remove, by name, only paths that are plainly test output, such as snapshots, caches, coverage, and reports, or that you saw a test run create or change. Leave any other path you did not edit, keep it out of the commit, and name it in the report. When no edit remains, make no commit and go to the report.
2. Write the message to a temp file outside the repo with the Write tool: the subject `test: apply the test policy (check)`, or `fix: <what was fixed>; apply the test policy (check)` when the commit fixes code, one line per code fix, the block below, then the session's attribution lines. Build the block from the final diff, so it never lists a test that still exists. Omit it when nothing was deleted.

   ```
   Deleted tests:
   - <what the test checked> (<test file>) — <short reason>
   ```

   Plain words only: no issue numbers or closing keywords, and any `@name` or tag in backticks.

3. Apply [`/push`'s secret guard](../push/SKILL.md#phase-1-preflight) to the edited files. On a hit, stop before the commit, name each file, give the message file's absolute path, and say to `git add` the edited files except the flagged one and run `git commit -F <absolute path>`.
4. Run `git add <file1> <file2> ...` with each edited file by name, then `git commit -F <temp-file>`. One plain command per Bash call, no heredocs.
5. **When the commit fails,** fix what the hook names and commit once more. When it fails again, or the hook fails on a test deliberately left failing, print the report and stop with the edits in place. On this path the report includes the full `Deleted tests:` block, then says: "Resolve <what the test checks, or what the hook names>, `git add` that fix, then run `git commit -F <absolute path>`; any other commit loses the deleted-tests list. Then re-run /check for the browser flows."

### Report

Print about five lines, naming each test by what it checks. Leave out a line with nothing to say:

1. Anything that needs the user: tests left failing, problems found but not fixed, tests not run, deletion turned off by a repo rule.
2. Deleted: the count and the main reasons. The commit has the full list.
3. Updated, each with what it now expects.
4. Added, each with the damage it would catch.
5. Code fixed.

## Phase 3: Browser flows

Skip this phase when the branch changes no UI. Otherwise pick the critical flows through the changed UI: whether they work, never how they look. When none is critical, say so and go to the ending.

**App URL.** Run `${CLAUDE_SKILL_DIR}/../stack/stack.sh check`.

- It exits 0: use the URL `${CLAUDE_SKILL_DIR}/../stack/stack.sh url` prints. When `url` fails, tell the user to run `/stack up`, and wait. Never fall back to `localhost:3000`, which is the main checkout.
- It exits non-zero: ask for the URL along with the first flow.

**One flow at a time.** Say how many flows there are, then show only the first: its steps, its expected result, and a warning when it sends or writes to an outside system. Ask who drives: the user runs it and says what happened, or Claude runs it with the browser tools while the user watches. With no browser tools, the user drives.

Record the flow as worked, failed, or skipped before showing the next. When one fails, ask whether to fix it or leave it:

- **Fix** — fix the code, rerun the affected tests, and check the flow again. Once it works and the affected tests that passed before still pass, commit the fix on its own, as in step 7 with a `fix:` subject. When the flow still fails, or a rerun test now fails, undo the fix and ask again.
- **Leave** — undo any failed fix and report the flow.

Write no test files in this phase.

## Ending

After browser flows, print one line with how many worked, failed, and were skipped, naming each failure. The last line of the run is:

- "Next, `/push`."
- When a test was left failing: "CI will be red and `/land` will halt until <what the test checks> is resolved."

## Rules

- **User-invoked only** — by slash command or plain-English ask, either one. Never start it on your own initiative, and never from inside another skill.
- Never skip hooks (no `--no-verify`).
- Never push, and never post an issue stamp.
