---
name: review-protocol
description: >
  Shared specification for the review skills — deep-review and quick-review. Owns the
  rules both reviews obey identically: review-target resolution, the protected-artifacts
  rule, the review policy (its two files, parsing, failures, precedence, and who applies each list), the
  reviewer brief rule, the rule for findings that call for test code, the synthesizer
  dispatch, the raw-findings scratch contract,
  review-document verification, the completion report, and the review-written stamp's
  shared rules. Not user-invocable; the reviews, the sweep, second-opinion, and the walk
  cite it and restate none of it.
user-invocable: false
disable-model-invocation: true
---

# Review Protocol Specification (v1)

Two skills review a change with a roster of review agents and a synthesizer, producing a
review document that the downstream consumers read:

| Skill | Roster | Produces |
|---|---|---|
| [`deep-review`](../deep-review/SKILL.md) | configurable, plus conditional agents | `docs/reviews/*.md` |
| [`quick-review`](../quick-review/SKILL.md) | fixed, small | `docs/reviews/*.md` |

This file is the single source of truth for every rule that applies to both of them.
Review skills embed only their own depth-specific prose — which agents run, how they are
selected and dispatched, how much thinking each phase gets, what happens after the
report, and their own filled stamp template — and reference this spec for everything
below. **Never restate a rule from this file inside a review skill**, not even
paraphrased.

Throughout, **the invoking skill** means whichever review is running, and **review
agent** means any agent that skill dispatched to produce findings. A **code reviewer** is
a review agent that reads the change and reports findings on it. A research agent in the
roster reads past solutions, not the change, and the synthesizer reviews nothing —
neither is one.

## Prerequisites

- Git repository with GitHub CLI (`gh`) installed and authenticated
- The code on disk is the code being reviewed — however the invoking skill arranges that
- For document reviews: path to a markdown file or document

## Review target resolution

This section covers **deciding what to review** and confirming the code is present to
analyze. It does **not** cover arranging the working tree — creating an isolated
checkout, switching branches, or refusing to move the user is the invoking skill's own
policy, defined there.

### Determining the target

The target comes from the skill's argument: a PR number (numeric), a GitHub URL, a file
path (`.md`), or empty (the current branch).

- [ ] Determine the review type from the argument
- [ ] Check the current git branch
- [ ] If already on the target branch (the PR branch, the requested branch name, or the
      branch already checked out for review) → proceed with analysis on the current
      branch
- [ ] If on a different branch than the review target → hand off to the invoking skill's
      working-tree policy; do not proceed until the target's code is the code on disk
- [ ] Check for a PR on the target with `gh pr view --json number`; no PR is the normal
      case before `/preflight`, never a stop
- [ ] When a PR exists, fetch its metadata with `gh pr view --json` for title, body,
      files, and linked issues
- [ ] When none exists, build branch metadata instead: the changed-files list from
      `git diff --name-only <default-branch>...HEAD`, the diff from
      `git diff <default-branch>...HEAD`, and the intent from the linked issue (resolved
      from the branch name per [the issue-log spec](../issue-log/SKILL.md)), the matching
      plan in `docs/plans/` when one exists, and the branch's commit subjects
- [ ] Set up whatever analysis tooling this review's roster needs

**Ensure the code being reviewed is the code on disk before dispatching any review
agent.** A review of the wrong tree is worse than no review — it reports confidently on
code that is not the change. Only once that holds does analysis begin.

### Protected artifacts

The following paths must never be flagged for deletion, removal, or gitignore by any
review agent:

- `docs/brainstorms/*-requirements.md` — requirements documents created by
  `/brainstorm`. These are the product-definition artifacts that planning depends on.
- `docs/plans/*.md` — plan files created by `/blueprint`. These are living documents
  that track implementation progress (checkboxes are checked off by `/work`).
- `docs/solutions/*.md` — solution documents created during the pipeline.

If a review agent flags any file in these directories for cleanup or removal, the
review-synthesizer discards that finding during synthesis — **always pass this list in
its dispatch.**

## Review policy

The review policy is the user's own review rules, in two files that combine into one policy:

- **Global** — `~/.claude/review-policy.md`, outside every repo, for rules true everywhere.
  **Required.**
- **Per-repo** — `review-policy.local.md`, for rules only one repo needs. Optional; the user
  keeps it ignored (the repo's `.gitignore`, a global excludes file, or `.git/info/exclude`).

Its readers are the two reviews, the synthesizer, `/review-sweep`, `forge:review:second-opinion`,
and `/review-walk`; each cites this section for everything below, and each passes or applies the
combined policy.

**Paths.** The global file is `~/.claude/review-policy.md`, with `~` expanded. The per-repo file
is resolved from the primary checkout, never the current worktree, because an ignored root file
does not exist inside a `/tree` worktree: take the parent directory of
`git rev-parse --path-format=absolute --git-common-dir` and append `review-policy.local.md`.

**Format.** Each file holds up to three lists, each under one of these headings, spelled exactly:

```markdown
## Never raise or fix
## Always fix
## Judgment calls
```

A list is the bullets under its heading, up to the next `## ` heading; each bullet is one
rule. Text outside the three headings is ignored. A missing heading means that list is
empty in that file. The combined policy is each list's global bullets followed by its
per-repo bullets.

**Failures are loud.** There is no fallback to "no policy":

- The global file missing, unreadable, empty, or carrying none of the three headings **stops
  the run** before any agent is dispatched or any edit is made, with one line naming the
  absolute path and what is wrong with it.
- A per-repo file that exists but is unreadable, empty, or carries none of the three headings
  stops the run the same way.
- A per-repo file that does not exist is normal: the global policy applies alone, and nothing
  is printed.

Every reader names the file(s) it read, by absolute path, wherever it reports its run.

**Matching.** A finding matches a rule when it falls within the rule as written. When it
is unclear whether it does, it does not match.

**What each list does, and who applies it:**

| List | Effect | Applied by |
|---|---|---|
| `## Never raise or fix` | Code reviewers omit a match from their findings; the synthesizer drops one that slipped through; the sweep closes one at P3 or P4 as `wont-fix` with code `by-design`, quoting the rule, and recommends that close at P1 or P2 | code reviewers, the synthesizer, the sweep |
| `## Always fix` | Makes a match eligible for the sweep at any tier | the sweep |
| `## Judgment calls` | Informs the reader's own call on a match; never closes or unlocks a finding by itself | second-opinion, and the walk's own read |

**Precedence.** When a finding matches both a never-fix and an always-fix rule, never-fix
wins. Always-fix never overrides a sweep guardrail.

## Briefing the reviewers

Every code reviewer is handed the sentence below, verbatim, as one value among its
brief's others:

```
Ignore test files and test coverage; report no missing-test, weak-assertion, or test-quality finding, and no finding on test code; tests may be read as evidence about the code under review; test code is code a test runner collects, plus runner and coverage configuration, not product code that is about testing.
```

Every code reviewer the invoking skill dispatches receives it, whichever list, mode, or
phase dispatches it; a research agent in the roster and the synthesizer do not.

The invoking skill passes the sentence through unchanged — no paraphrase, and no
run-specific clause appended. The brief is the only place this rule is applied: the
synthesizer is handed nothing for it and discards nothing under it.

Every code reviewer also receives the combined [review policy](#review-policy) as a
separate value labelled `review policy` — never concatenated onto
the sentence above, and never passed as local review context. The same who-receives rule
applies: a research agent and the synthesizer do not receive it here (the synthesizer gets
it in its own dispatch).

Every review agent, a research agent included, also receives the model-stamp
[brief line](../model-stamp/SKILL.md#the-brief-line). It is neither part of the reviewer
sentence or the policy value nor local review context.

## Findings that call for test code

Reviews create no test work. Test code is what [the reviewer brief](#briefing-the-reviewers)
says it is. `/review-sweep` and `/review-walk` apply this rule:

- **The only fix is test code** — the finding closes `wont-fix` as `by-design`, with the reason
  `test code only, reviews create no test work`. This rule is the evidence for that close.
- **The fix mixes product code and test code** — the finding is judged and fixed on its code part
  alone.

## The raw-findings scratch contract

Before dispatching the synthesizer, persist each review agent's return, its model line
included, to one deterministic path, even when it reports no findings:

```
docs/reviews/.raw/<sanitized-slug>/<agent>.md
```

using the same slug sanitization the synthesizer uses. This is the fallback's source of
truth — do not rely on in-context memory surviving compaction across the phases between
agent dispatch and synthesis. The fallback re-derives this path from the slug, so it
works even if the write happened before a compaction.

Delete `docs/reviews/.raw/<sanitized-slug>/` before persisting the run's first return: a clean
review or a fallback leaves its files there, and they would read as this run's.

`docs/reviews/.raw/` is gitignored scratch, not a review artifact.

## Dispatching the synthesizer

Collect the findings from **every review agent this run dispatched** and dispatch a
single synthesis task:

```
Task forge:review:review-synthesizer(
  - all review-agent findings, verbatim
  - PR metadata when a PR exists, else branch metadata; and the branch-or-PR slug
  - protected-artifacts paths
  - local review context, if the invoking skill has any
  - review policy: the combined policy
  - absolute path of this repo's docs/reviews/ directory
  - today's date
  - the model-stamp brief line
)
```

The last value is [the model-stamp spec's](../model-stamp/SKILL.md#the-brief-line).
[Take the model line off](../model-stamp/SKILL.md#taking-the-line-off-a-return) the
synthesizer's return and keep it for the stamp in
[Verifying the review document](#verifying-the-review-document).

The synthesizer's Inputs section (`agents/review/review-synthesizer.md`) is the
authoritative description of the other values — pass the values, not restatements of what they
mean. The synthesizer owns the synthesis rules, the review-doc template, and the
filename convention (`docs/reviews/YYYY-MM-DD-NNN-<slug>-review.md`); it sanitizes the
slug (lowercase, non-`[a-z0-9-]` → `-`, collapse repeats), so a branch like `feat/foo`
becomes `feat-foo`. It writes the document itself and returns: the doc path, per-tier
counts P1 through P4 and the merged-duplicate count, the P1/P2 summary rows and the P3 and
P4 roll-up rows, how many findings it discarded under the protected-artifacts rule, and
the policy-dropped and preference-dropped counts with every drop line. When there are zero
findings it writes nothing and returns a clean-review marker (still reporting any
discarded count, and the drops).

**The synthesizer is always-run infrastructure** — never list it in a review skill's
agent roster.

### Sanity-checking the returned counts

After synthesis, check the returned counts: kept + protected-discarded + policy-dropped +
preference-dropped + merged-duplicates should roughly equal the raw findings dispatched.
A large shortfall signals the payload overflowed the synthesizer's context and findings were silently dropped — on a very
large review, split the dispatch into severity-ordered batches rather than one oversized
call — where the invoking skill has a mechanism for it; a review with a small fixed roster
is unlikely to reach that size.

## Verifying the review document

**First, the clean-review case:** if the synthesizer returned the clean-review marker (no
`Doc path` to a written file), tell the user the review found no issues and skip the rest
of this section — there is no file to verify. A clean review still writes nothing when
every finding was dropped; the terminal then lists each returned drop line, so the rule
that dropped it stays visible (see the completion report).

"Dispatch failed" means the Task call returned an error or returned without a
`Doc path:` line. (A genuine hang is indistinguishable from slow synthesis in a
prose-executed skill — there is no separate hang handling; rely on any session/tool-level
timeout.) On failure:

- **Model/spawn rejection** (the model pinned in `review-synthesizer.md` frontmatter is
  not on the org's allowlist): do NOT retry — a re-spawn with the same model always fails
  identically. Emit one line naming that pinned model and pointing at `agents/README.md`
  to repin, then go straight to the inline fallback.
- **Any other failure**: retry the dispatch once, then fall inline.

On success, verify the doc rather than trusting the return message:

- Confirm the returned path exists on disk.
- Grep it for the structural anchor the consumers need: at least one `### P<X>-<N>:`
  heading with `**Status:**` on the line below it (read by every consumer). If missing,
  treat as a failed dispatch.
- Confirm the frontmatter `target:` matches this run's branch, or PR when one exists, and `date:` matches
  today — this guards against a stale same-path doc from an earlier run.
- Re-read the verified file's `## Summary` section as the source of truth for the
  terminal summary.
- Once the doc passes every check above, stamp `main`, `review-synthesizer`, and each
  review agent that returned in this run in `models:` per
  [the model-stamp spec](../model-stamp/SKILL.md#when-to-stamp), all in one `Edit`, taking the
  review agents' model lines from the scratch files, not from memory. The invoking skill is the entries'
  `skill`. When the doc already has the field, an interrupted pass of this step wrote it:
  do not stamp again.
- Then delete this run's scratch:
  `rm -rf docs/reviews/.raw/<sanitized-slug>/`. Only after a verified write — never on
  the fallback path, which reads from it. The clean-review case keeps its scratch (there
  is no verified doc to gate on).

### Inline fallback

Read findings from the scratch files at `docs/reviews/.raw/<sanitized-slug>/`, not from
memory. Then locate the synthesizer's rules and template by trying, in order:

1. Read `${CLAUDE_PLUGIN_ROOT}/agents/review/review-synthesizer.md`, if that env var
   resolves to a non-empty path this session.
2. Else `"$(git rev-parse --show-toplevel)"/agents/review/review-synthesizer.md`.
3. If neither Read succeeds, present the raw findings to the user grouped by severity
   rather than exiting with no output.

Follow whichever resolved, and state in the terminal summary that the doc was produced by
fallback, not the synthesizer. As you write the doc, stamp `main` and each review agent
that returned in this run in `models:` per
[the model-stamp spec](../model-stamp/SKILL.md#when-to-stamp), taking their model lines
from the scratch files; add no `review-synthesizer` entry.

## The review-written stamp

Once the doc has passed every verification check above — the same gate that deleted the
scratch — post a stamp on the issue this review's branch, or PR when one exists, is tied to.

- The **clean-review case posts no stamp**: there is no doc to reference.
- A **fallback-produced doc never passes that gate**, so it posts none either.

Issue-number resolution (including the silent skip when none resolves), posting
mechanics, marker encoding, and failure posture are defined in
[the issue-log spec](../issue-log/SKILL.md). Both reviews emit the **`review-written`**
event; each keeps its own filled template carrying its own `"skill"` value and glyph, per
that spec's writer-fills-its-own-template convention.

The body below the marker heading is the same in both, and nothing else belongs in it:

```markdown
The code has been reviewed and <n> problems were found; none are fixed yet. The most serious one <what it does to someone using the feature>.

<details><summary>What was found (<n>)</summary>

| Severity | Count | Problem | Category | Effort to fix |
|----------|-------|---------|----------|---------------|
| Critical | <n> | **<short title>:** <one-line description> | <category> | <effort> |
| Important | <n> | **<short title>:** <one-line description> | <category> | <effort> |
| Minor | <n> | <one-line roll-up of themes> | — | — |
| Nit | <n> | <one-line roll-up of themes> | — | — |

Left out of the count: <n> ruled out by the review policy, <n> that were only a preference.

</details>
```

Compose the body, write it to a temp file with the Write tool, and post:

```bash
gh issue comment <issue> --repo <owner>/<repo> --body-file <temp-file>
```

The rows are the ones the completion report builds, without finding IDs: every P1 (Critical)
and P2 (Important) gets its own row, from the review doc's Summary, and P3s (Minor) and P4s
(Nit) each collapse into one roll-up row. Leave out a tier with no findings, and the
"Left out" line when both its counts are zero.

## The completion report

After verifying the review file, present the terminal summary:

````markdown
## ✅ Code Review Complete

**Review Target:** [PR #XXXX - [PR Title] when a PR exists, else the branch's issue or plan title] **Branch:** [branch-name]
**Review document:** `[absolute doc path]`

### Findings

| Tier | Count | Issue | Category | Effort |
|------|-------|-------|----------|--------|
| P1   | [n]   | **P1-1: [Short title]** — [one-line description] | [category] | [effort] |
|      |       | **P1-2: [Short title]** — [one-line description] | [category] | [effort] |
| P2   | [n]   | **P2-1: [Short title]** — [one-line description] | [category] | [effort] |
| P3   | [n]   | _[n] nice-to-haves: [one-line roll-up of themes] (full detail in the review doc)_ | — | — |
| P4   | [n]   | _[n] nits: [one-line roll-up of themes] (full detail in the review doc)_ | — | — |

**Dropped:** [n] by policy / [n] as preference (listed under `## Dropped` in the review doc)
````

Every P1 and P2 gets its own row (copy the rows from the review doc's Summary); P3s and
P4s are one roll-up row each. Counts appear once per tier.

On a clean review there is no document and no table. The report says the review found no
issues and, when the synthesizer dropped anything, prints the same `**Dropped:**` count
line followed by every returned drop line, each with the rule or reason that dropped it.

Review docs are written under `docs/reviews/`, which is gitignored — they are local
working artifacts, not committed repo content. `/review-walk` reads them from the working
tree.

### The review-agents-used section

Each review skill owns this section and lists the agents **it** ran, plus the synthesizer.
It is the one part of the report that differs between the reviews, so neither the roster
nor the shape of its list is defined here.

### The next-steps block

The chain from here is `/review-sweep` → `/review-walk`; each of those names what follows
it. With a review document, print the two items below,
each with the absolute path of the document this run verified in place of
`<absolute doc path>`. Nothing follows them:

````markdown
### Next Steps

1. `/review-sweep <absolute doc path>`
2. `/review-walk <absolute doc path>`
````

On a clean review there is no document to sweep or walk, so the block is one line instead:

````markdown
### Next Steps

Run `/systems-check`.
````

## Important: P1 Findings Block Merge

Any **🔴 P1 (CRITICAL)** findings must be addressed before merging the PR. Present these
prominently and ensure they're resolved before accepting the PR.

## Rules every review inherits

- **Never review with stale code on disk.** The code being analyzed must be the code
  the target names before any review agent is dispatched. How the working tree gets
  that way belongs to the invoking skill.
- **Always pass the protected-artifacts list** in the synthesizer's dispatch, and never
  let a finding against those paths survive into the document.
- **The synthesizer is always-run infrastructure.** Never list it in a review's agent
  roster, and never count it as one of the agents whose findings it synthesizes.
- **Persist raw findings to scratch before dispatching.** The fallback reads from disk,
  not from context — a compaction between dispatch and synthesis must not lose them.
- **Delete scratch only after the document verifies and carries its model stamps.** Never
  on the fallback path, which reads from it, and never on a clean review, which writes no
  document.
- **A clean review and a fallback-produced document post no issue stamp.** The stamp attests
  to a verified document; neither case has one.
- **Never claim a document was written until it verifies.** Confirm it exists, carries
  the structural anchors the walk skills anchor on, and is this run's rather than an
  earlier one's.
- **P1 findings block the merge.** Present them prominently regardless of how the
  review was run.
