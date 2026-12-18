---
name: doc-trim
description: "Trim the comments and docstrings the current branch added or edited to agent-facing rules, rewrite the changed prose of human-facing docs in plain language, and commit the result as one separate commit. Reads the global rules in ~/.claude/doc-style.md and the repo's own writing style guide. Zero prompts; touches only text the branch changed, never CLAUDE.md, AGENTS.md, SKILL.md, or agent prompts. Use after /work and before /test-plan, when the user says 'trim the comments', 'clean up the docs on this branch', or invokes /doc-trim."
allowed-tools: Bash, Read, Edit, Write, Grep, Glob
---

# Doc Trim — Trim the Branch's Comments and Docs

`/doc-trim` cleans up the text the current branch changed, with zero prompts — invoking it is the confirmation. Code files get the **agent pass**: changed comments and docstrings are trimmed to the agent-facing rules. Human-facing docs get the **human pass**: their changed prose is rewritten in plain language. Everything lands as one commit. It runs after `/work` and before `/test-plan`, and is optional: nothing downstream depends on it.

It edits only text the branch added or edited relative to its base, never a whole file. Every preflight failure stops before any edit. It posts no issue stamp.

## Style rules

The rules are the user's own, in one global file outside every repo, read on every run:

- **Global** — `~/.claude/doc-style.md`, with `~` expanded. **Required.** The starter is `${CLAUDE_SKILL_DIR}/doc-style.example.md`.

**Format.** The file holds up to three lists, each under one of these headings, spelled exactly:

```markdown
## Agent-facing
## Human-facing
## Never touch
```

A list is the bullets under its heading, up to the next `## ` heading; each bullet is one rule. Text outside the three headings is ignored. A missing heading means that list is empty. Every section is read on every run, whichever pass a file gets: the `## Never touch` list applies to both passes.

**Failures are loud.** There is no fallback to "no rules". The file missing, unreadable, empty, or carrying neither `## Agent-facing` nor `## Human-facing` **stops the run** before any edit, with one line naming the absolute path and what is wrong with it, then:

> "Copy `${CLAUDE_SKILL_DIR}/doc-style.example.md` to `~/.claude/doc-style.md`, edit it, and re-run /doc-trim."

**Repo style guide.** Look for the repo's own writing style guide, relative to the repository root:

- `WRITING_STYLE.md`, `STYLE_GUIDE.md`, or `STYLE.md` at the root or under `docs/`.
- Any writing or style guide the root `CLAUDE.md` or `AGENTS.md` cites by path or link.

Read every guide found. No guide found is normal, and nothing is printed. A guide applies to the human pass only, and **wins over `## Human-facing`** where the two conflict. It never overrides `## Agent-facing` or `## Never touch`.

**Matching.** Rules apply as written. When it is unclear whether a rule applies to a piece of text, leave the text unchanged. The report names the absolute path of `doc-style.md` and of every repo style guide read.

## Phase 1: Preflight

1. Run `git rev-parse --show-toplevel` for the repository root. When it fails, stop: "Not a git repository — run /doc-trim inside the repo whose branch you want trimmed."
2. Run `git branch --show-current` for `<branch>`. **When it prints nothing** (detached HEAD), stop: "HEAD is detached. Check out a feature branch, then re-run /doc-trim."
3. **Resolve the default branch** as `/work` does: run `git symbolic-ref refs/remotes/origin/HEAD` and strip the `refs/remotes/origin/` prefix. When that fails, run `git rev-parse --verify origin/main`; `<default>` is `main` when it succeeds, else `master`. **When `<branch>` is `<default>`**, stop: "You're on `<default>`. Run /doc-trim on a feature branch."
4. **Clean tree.** Run `git status --porcelain`. When it prints anything, untracked files included, stop and name each dirty path: "/doc-trim needs a clean tree because it commits its own edits. Commit these with /commit-all or stash them, then re-run /doc-trim." Gitignored files never appear here, so `/work`'s own docs never trip it.
5. **Load the rules** per `## Style rules` above, stopping loudly on any failure.
6. **Find the repo style guide** per `## Style rules`.
7. **Fetch the base.** Run `git fetch origin <default>`; a failed fetch stops the run with the error. Run `git log --format='%H %s' origin/<default>..HEAD`. **When it is empty**, stop: "Nothing on `<branch>` is ahead of origin/<default> — nothing to trim."
8. **Find the last run.** In that log, the newest commit whose subject is exactly `docs: trim comments and docs (doc-trim)` is `<last>`. When there is one, `<range>` is `<last>..HEAD`; run `git log --oneline <last>..HEAD`, and **when it is empty**, stop: "Nothing new since `<last>` — nothing to trim." When there is none, `<range>` is `origin/<default>...HEAD` (three dots: the branch's net change only, even across merges from `<default>`).

## Phase 2: Collect the changed lines

9. Run `git diff -U0 -M -C -w --diff-filter=d <range>`: zero context, rename and copy detection on, whitespace-only changes ignored, deleted files skipped. A moved or reindented file does not count as new.
10. From each hunk header, record the changed lines of each file by their line numbers in the file as it is now.
11. **Drop the hard exclusions** by path, before any judgment:
    - basenames `CLAUDE.md`, `AGENTS.md`, and `SKILL.md`, and every file in a directory that contains a `SKILL.md`;
    - anything under `.claude/`;
    - a top-level `agents/` directory, only when the repo has a `.claude-plugin/` directory;
    - anything under `docs/solutions/`;
    - basenames matching `*.example.*`;
    - any gitignored path (`git check-ignore <path>` succeeds);
    - generated, vendored, lockfile, and binary files.
12. **Classify each remaining file**, by judgment:
    - **Code** — source in a language with comments or docstrings. It gets the agent pass.
    - **Human-facing doc** — prose written for people: a README, a user guide, a docs page, a changelog. It gets the human pass. A file agents read as a prompt (a PR or issue template, for example) is not human-facing.
    - **Other** — everything else, including config, data, notebooks, and `.vue`, `.svelte`, and `.html` files. Skipped.
13. **Record the in-scope units** of each classified file, with their line ranges:
    - Code: a comment block (consecutive comment lines) or a docstring is in scope when any of its lines is a changed line, and is judged whole.
    - Human-facing doc: the paragraph, list item, or table row that contains a changed line.
14. **Cap.** Take files in diff order and count their in-scope units. When adding a file would bring the total past 50, that file and every one after it is skipped, not edited; each is reported as `skipped: <absolute-path> — over the 50-unit cap`.

## Phase 3: Edit

Edit each in-scope unit with Edit, in the main session. Never touch a line outside a recorded unit.

15. **Never-touch class, both passes.** Leave every unit the `## Never touch` list names unchanged — directive comments, shebangs, license headers, hidden markers, docstrings read at runtime, and the rest of that list. When unsure whether a unit belongs to it, leave it.
16. **Agent pass (code files).** Trim each in-scope comment or docstring to the `## Agent-facing` rules. When nothing worth keeping remains, delete the comment or docstring, unless it falls in the never-touch class.
17. **Human pass (human-facing docs).** Rewrite the prose of each in-scope unit to the `## Human-facing` rules, with the repo style guide winning where they conflict. Edit prose only: fenced and inline code, link targets, frontmatter, MDX and JSX components, and headings stay unchanged (headings carry anchors).
18. A unit the rules leave as it is gets no edit. A human-facing file with nothing to change is not reported.

## Phase 4: Self-check

A mechanical check, not a judgment. The tree started clean, so `HEAD` holds every edited file's starting state.

19. For each edited file, run `git diff -U0 HEAD -- <path>`. Every changed line must fall inside a recorded unit range, and a pure insertion must sit inside one; compare each hunk's `HEAD`-side (old) line numbers, the numbering the unit ranges use, so a pure insertion is placed by its `HEAD`-side position.
20. For each edited code file, also compare the file at `HEAD` (`git show HEAD:<path>`) with the edited file, both with their comment and docstring lines stripped. The two must be identical.
21. **On any violation**, restore the whole file with `git checkout HEAD -- <path>` and report it as `reverted: <path> — touched code`. Then continue with the other files. There is no hunk-level revert.

## Phase 5: Commit

22. Run `git status --porcelain` for the files still changed. **When there are none**, print "Nothing to trim on `<branch>`." and go to the report.
23. **Secret guard.** A changed file is a hit when its basename matches `.env*`, `*.pem`, or `*.key`, or is exactly `credentials`, `credentials.json`, or `.credentials` (basenames ending `.example`, `.sample`, or `.template` are exempt). On any hit, stop before any commit and name each file; the edits stay uncommitted.
24. Write the commit message to a temp file outside the repository with the Write tool: the fixed subject `docs: trim comments and docs (doc-trim)` — fixed so a re-run finds it — a blank line, one line per changed file with its pass, then the session's attribution lines.
25. Run `git add <file1> <file2> ...` with every changed file by name, then `git commit -F <temp-file>`. One plain command per Bash call. Never write the message inline as a heredoc: a worktree session refuses it. **When the commit fails**, report the error and leave the edits uncommitted.
26. Run `git rev-parse HEAD` for `<sha>`.

## Phase 6: Report

27. Print, in this order:
    - `Rules: <absolute path of doc-style.md>`, and one `Style guide: <absolute path>` line per repo guide read.
    - One line per changed file: `<absolute-path> — agent` or `<absolute-path> — human`.
    - Every `reverted:` and `skipped:` line.
    - `Committed <sha>`, or the nothing-to-trim line.
    - When a commit was made and the branch has an upstream (`git rev-parse --abbrev-ref --symbolic-full-name @{u}` succeeds): "The commit is local — run /open-pr to push."

## Rules

- Only text the branch added or edited is in scope. No whole-file rewrites.
- Never `git add -A` or `git add .`.
- Never skip hooks (no `--no-verify`).
- Never push, and never post an issue stamp.
