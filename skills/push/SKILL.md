---
name: push
description: "Commit the branch's uncommitted changes in logical groups, push the branch, and open a PR from cc-forge's template with a pr-created stamp on the linked issue — or, when the branch already has an open PR, push and comment on it with what is new. Either way, when the branch's review doc has decisions not yet posted, it posts them as a review-outcome PR comment. Zero prompts; stops before any commit on a secret-looking file. Use when the user says 'open a PR', 'push and create a PR', 'make a PR', 'push the review fixes', or invokes /push."
allowed-tools: Bash, Read, Write, Grep, Glob
---

# Push — Commit, Push, Open or Update a PR

`/push` takes a feature branch to an open PR with zero prompts — invoking it is the confirmation. It commits what is uncommitted in logical groups, pushes, and either opens a PR from [the template](pr-template.md) or comments on the branch's existing open PR, then posts any unposted review outcomes. Every failure stops the run with the error; nothing is retried. It never pulls, rebases, or force-pushes.

## Phase 1: Preflight

1. Run `git rev-parse --show-toplevel` for the repository root and `git branch --show-current` for `<branch>`. All git operations stay in this repository.
2. **On `main` or `master`, stop** before anything else:
   > "You're on the main branch. Create a feature branch first with /tree, then re-run /push."
3. **Secret guard.** List the files `/push` would commit — modified, staged, and untracked-but-not-ignored, with deletions excluded:
   ```bash
   git diff --name-only --diff-filter=d HEAD
   git ls-files --others --exclude-standard
   ```
   A file is a hit when its basename matches `.env*`, `*.pem`, or `*.key`, or is exactly `credentials`, `credentials.json`, or `.credentials` (basenames ending `.example`, `.sample`, or `.template` are exempt). On any hit, stop before any commit and name each file.

## Phase 2: Commit in logical groups (skip when the tree is clean)

4. Run `git status` (never `-uall`), `git diff HEAD`, and `git log --oneline -5` for the repo's commit style. Read untracked files that are not obviously generated before grouping them.
5. Group the changed files by logical change, avoiding both one file per commit and one commit for everything. Put tests with the change they cover, or in their own `test:` commit when they cover several.
6. For each group, in dependency order: `git add <file1> <file2> ...`, then `git commit` with a concise message in the repo's style, passed through a HEREDOC. A group of review fixes may name its findings, e.g. `fix: address review findings (P2-1, P3-4)`.

## Phase 3: Understand the branch

7. Run `git fetch origin main` and compare against `origin/main`, never the local `main`. A failed fetch stops the run. Run `git log --oneline origin/main..HEAD`; **when it is empty, stop** before pushing: "Nothing on `<branch>` is ahead of origin/main — no PR to open."
8. Run `git diff origin/main...HEAD` and read it in full; it informs the title, the body, and any update comment.
9. Detect `<owner>/<repo>` from `git remote get-url origin`.

## Phase 4: Update an existing PR

10. Run `gh pr view --json number,url,state`. When it fails or `state` is not `"OPEN"`, go to Phase 5. Otherwise:
    - `git fetch origin <branch>`, then compute what the push will add: `git log --oneline origin/<branch>..HEAD`.
    - `git push -u origin <branch>`. **On rejection** (the remote advanced), stop and report the error, and post no comment.
    - When the commit list is non-empty, write a comment holding a "New commits" list to a temp file with the Write tool and post it: `gh pr comment <number> --body-file <temp-file>`. When the list is empty, post no "New commits" comment.
    - Run Phase 6 with `<pr-number>` = `<number>`, even when the commit list was empty.
    - Print the PR URL, followed by: Next: `/test-plan` after the review push; `/reflect` (optional), then `/land`, after the tests push; `/land` after the reflect push. Then stop; post no stamp.

## Phase 5: Open a new PR

11. **Parse the issue number** from `<branch>`: the second `/`-delimited segment, when it is a positive integer, is `<issue-number>`. Otherwise (non-numeric, `no-ref`, or fewer than two segments) `<issue-number>` is none. Verify it with `gh issue view <issue-number>`; if that errors, `<issue-number>` is none.
12. `git push -u origin <branch>`. **On rejection**, stop and report the error.
13. **Compose the title and body.**
    - Title: under 70 characters, summarizing the full diff and commit history.
    - Body: fill the fenced skeleton in [pr-template.md](pr-template.md) per that file's instructions. For `### Why`, read the linked issue (`gh issue view <issue-number>`) when there is one, then the conversation, then the diff. Never search for a plan.
14. Write the body to a temp file with the Write tool and create the PR:
    ```bash
    gh pr create --title "<title>" --body-file <temp-file>
    ```
    `<pr-number>` is the trailing path segment of the URL `gh pr create` printed. Then run Phase 6.
15. Print the PR URL, followed by: Next: `/quick-review` or `/deep-review`, then `/review-sweep`, `/review-walk`, `/push` again, `/test-plan`, `/test-plan-run`, `/push` again, `/reflect` → `/push` (optional), `/land`.
16. **Post an issue-log stamp on the linked issue** (skip when `<issue-number>` is none). Compose the body below, write it to a temp file with the Write tool, and post per [the issue-log spec](../issue-log/SKILL.md)'s posting rules:
    ```markdown
    <!-- cc-forge-log v1: {"skill":"push","event":"pr-created","pr":<pr-number>} -->

    ### 🚀 /push — PR created

    **PR:** <pr-url>
    **Summary:** <one-line summary of the PR>
    ```
    ```bash
    gh issue comment <issue-number> --repo <owner>/<repo> --body-file <temp-file>
    ```

## Phase 6: Post review outcomes

Run from Phase 4 or 5 with `<pr-number>`; a failure is reported in its line and stops only this phase. Its report line is printed with the PR URL.

17. **Find the doc.** Walk `docs/reviews/*.md` newest first (lexicographic on the `YYYY-MM-DD-NNN-` prefix) and take the first whose frontmatter `target:` matches: `target:` is a branch, `PR #N`, or `PR #N | branch`, and it matches when the branch side equals `<branch>` or `N` equals `<pr-number>`. No match → stop the phase silently, with no report line. `<doc-stem>` is its basename without `.md`.
18. **Read what is already posted.** Get the login with `gh api user --jq .login`, then every PR comment's first line, paged so long PRs are complete (`gh pr view --json comments` caps near 100):
    ```bash
    gh api --paginate repos/<owner>/<repo>/issues/<pr-number>/comments --jq '.[] | select(.user.login == "<login>") | .body | split("\n")[0]'
    ```
    Keep lines matching `^<!-- cc-forge-review v1: (\{.*\}) -->$` whose JSON parses and whose `doc` is `<doc-stem>`; skip any other line. Merge their `posted` maps in comment order, later wins, into the posted map.
19. **Find the unposted decisions.** Read the doc. A finding (`### P<X>-<N>:`) is unposted when its `Status:` is `done`, `deferred`, or `wont-fix` and differs from its value in the posted map. None → report "review outcomes already posted" and stop the phase.
20. **Compose and post.** Read [review-comment.md](review-comment.md) and compose the comment from the unposted findings. Put the marker on line 1, then a blank line, then the comment; its `posted` map is the posted map with this run's findings and statuses applied:
    ```markdown
    <!-- cc-forge-review v1: {"doc":"<doc-stem>","posted":{"<id>":"<status>"}} -->
    ```
    The marker follows the issue-log spec's encoding rules (no `--` inside it, strict JSON). Write the body to a temp file with the Write tool and post it with `gh pr comment <pr-number> --body-file <temp-file>`, never inlined, per [the issue-log spec's posting rule](../issue-log/SKILL.md#posting).
21. **Report** one line: "Review outcomes: posted <n> from `<doc-stem>`", or the skip line from step 19, or the error.

## Rules

- Never `git add -A` or `git add .`.
- Never skip hooks (no `--no-verify`).
