---
name: review-sweep
description: >
  Take the quick wins from a code-review document unattended. Reads a review file
  produced by /deep-review, reads the cited code for each finding in doc order,
  implements only the cheap-and-certain fixes, closes `wont-fix` the reviewer misreads,
  the problems another finding already fixed, and the ones tracked elsewhere, recommends
  won't-fix on a real finding it judges should not be fixed, and leaves everything else
  `open` with a durable `Sweep:` reason line explaining why a human still has to look.
  P4 nits and the user's review policy (never-fix and always-fix rules) are the exceptions.
  A read-only Fable second opinion then writes one `Fable:` verdict on each finding
  left open, changing no status.
  Zero prompts — invoking it is the confirmation.
  It commits its fixes as one commit and never pushes or files issues.
  Triggers on phrases like "sweep the review", "review-sweep", "quick wins from the
  review", or passing a path to a docs/reviews/*.md file.
user-invocable: true
argument-hint: "[path to docs/reviews/*.md]"
allowed-tools: Bash, Read, Edit, Write, Grep, Glob, Agent
---

# Review Sweep — One-Shot Quick-Win Pass

**Note: The current year is 2026.**

`/review-sweep` consumes a review doc from `docs/reviews/` and takes exactly the findings
that are cheap and certain: it reads the cited code, applies the small fixes, closes out the
reviewer's misreads, the problems another finding already fixed, and the ones tracked elsewhere,
recommends won't-fix where it judges a real problem should not be fixed, and leaves every remaining finding `open` with a
one-line reason a human can act on. It is the
unattended sibling of `/review-walk` — same doc, same `Status:` vocabulary, no questions. Here,
**surfacing is the default and implementing is the exception** — except at P4
([3g](#3g-p4-nits)) and where the review policy decides (stage 1 row 3, [3d](#3d-the-implement-rule)).

It produces no findings, re-reviews nothing, and runs no tests. Its edits land as one local commit
at the end of the run ([3i](#3i-commit)), so `/test-plan` sees them without a push — verifying
them is the user's next step, not the sweep's.

Typical flow: `/deep-review` → `/review-sweep` → `/review-walk` over what the sweep surfaced.

## Core Principles

1. **Invocation is the confirmation.** No prompts, previews, or confirm gates. A run either
   completes with a report or stops before its first edit with a stop message.
2. **Every finding ends in exactly one state:** `done`, `wont-fix`, or `open` with a
   `**Sweep:**` reason. No finding may be left `in-progress` when the loop ends.
3. **Read the code before any verdict.** A reviewer working from a diff misjudges context the
   surrounding file makes obvious. Only evidence becomes `wont-fix` — the
   code does not have the problem, another finding's fix removed it, or the finding names where
   it is tracked; uncertainty surfaces. Exceptions: P4 ([3g](#3g-p4-nits)) and never-fix policy
   matches (stage 1 row 3).
4. **When in doubt, surface.** Doubt about an edit or a close leaves the finding `open`, and a
   won't-fix recommendation is a positive judgment, never a hedge. A missed quick win costs one
   line in the report. A wrong unattended edit or close costs the user's trust in the run.
5. **Never destroy user state.** Files already dirty before the run are never edited. Every
   revert is patch-based, never a bare `git checkout`.

## Step 1: Resolve the Doc

- If the user passed a path, use it. Verify it exists with `ls`.
- If no path was passed, auto-discover the newest review doc:

  ```bash
  ls docs/reviews/*.md 2>/dev/null | sort | tail -1
  ```

  The filename convention is `YYYY-MM-DD-NNN-<slug>-review.md`, so a lexicographic sort picks
  the most recent doc deterministically.

- No review docs exist → stop: "No review docs found in `docs/reviews/`. Run `/deep-review` or `/quick-review` first."
- The doc has no `**Confidence:**` fields → stop: "`<absolute path>` predates review enrichment
  and carries no `Confidence:` fields. The sweep needs them to decide what is safe to fix
  unattended. Walk it with `/review-walk` instead." Confidence is load-bearing for every branch
  of the triage rule; there is no defensible default for a missing value.

**Print the resolved absolute path as the first line of output**, before anything else:

```
Sweeping review: /abs/path/to/docs/reviews/<file>.md
```

Then read the doc in full.

## Step 2: Preflight

Everything here runs **before the first edit**. Every failure below is a stop, not a warning —
a skill that edits code unattended has no safe way to proceed on a broken premise.

1. **Git.** `git rev-parse --show-toplevel` and `git rev-parse --abbrev-ref HEAD`. Scope every
   later command to the repo root. Not a git repo → stop: "Not a git repository. The sweep needs
   git to bound and revert its own edits." Detached HEAD (`HEAD` as the branch name) or a failing
   `git status` → stop with the same posture: "Detached HEAD. Check out a branch first."

2. **`target:` check.** Read `target:` from the doc's frontmatter. Its value is a branch name, a
   `PR #N` reference, or a `PR #N | branch-name` pair.
   - **Match** — the current branch equals the branch side, or `PR #N` resolves via
     `gh pr view <N> --json headRefName` to the current branch. Either side of a `|` pair
     matching is a match. Proceed.
   - **Parseable and different** → stop before any edit: "`<doc>` targets `<target>`; you are on
     `<branch>`. Check out the reviewed branch first." The doc's findings cite line numbers in
     code that is not checked out; editing here would be edits at random.
   - **Absent, empty, or unparseable** → warn in the report ("`target:` unreadable — proceeded on
     `<branch>`") and continue. A malformed frontmatter field is not worth refusing to run over.

3. **Dirty baseline.** `git status --porcelain` once, at this moment, capturing modified, staged,
   and untracked paths. This is the **dirty baseline**: it is never re-read, and it is what makes
   every later scope check and revert exact. Any finding citing a path in this set is surfaced
   with `dirty file: <path>` — the user's in-flight work is never touched, and the sweep never has
   to disentangle its edits from theirs.

   `docs/reviews/` is gitignored in this repo, so the sweep's own `Status:` writes never appear in
   `git status`. The doc needs no exclusion from the baseline or from any later scope check.

4. **Interrupted run.** Any finding at `Status: in-progress` is the residue of a killed run. Flip
   it to `open` and add `**Sweep:** interrupted`. Never auto-resume it and never auto-revert its
   edits — a half-applied fix in the working tree is indistinguishable from the user's own work.
   The first such flip is the run's first write to the doc, so it takes
   [the `models:` stamp](#the-models-stamp).
   Report these at the top of the run, and count them as **surfaced this run** — the `Sweep:` line
   is this run's, so the already-swept skip passes over them without counting them already swept.

5. **Unsigned terminal findings.** Any finding at `Status: done` carrying neither a `**Sweep:**`
   nor an `**Applied:**` line is unattributable — the signature convention reads it as the user's,
   and no later run can tell whether a fix actually landed. Never edit it and never re-open it:
   the prior-decision skip passes over it, which is correct. Report it at the top of the
   run as an anomaly with its id, so the user can check the working tree against the doc.

6. **Dependencies.** Read every finding's `**Depends on:**` line. Take only the text before the
   first ` — `; every `P<tier>-<n>` token in that span is a **prerequisite**, and the why text is
   ignored. An id equal to the finding's own id is ignored. No line means no prerequisites.

7. **Review policy.** Read the combined review policy once, per
   [the review policy](../review-protocol/SKILL.md#review-policy) — its two files, its lists, the
   loud stop on a missing global file or a broken one, matching, and precedence are all there. The sweep applies its
   `## Never raise or fix` list at stage 1 and its `## Always fix` list at [3d](#3d-the-implement-rule).
   It never applies `## Judgment calls`; it keeps the body for [the second opinion](#3h-the-second-opinion),
   which does.

8. **Empty doc.** No `### P` issue headings at all → the run is a no-op. Report one line — "No
   findings in `<absolute path>` — nothing to sweep." — and stop. No stamp is posted: a stamp for a
   doc with zero findings is noise. This is a successful terminal state, not an error.

## Step 3: The Triage Loop

Walk the findings **in doc order** — the order they appear under `## Issues`, P1 through P4.
Doc order is what guarantees a P1 is adjudicated before any later finding that shares its files,
and that a finding's prerequisites are decided before it. The P4s come last and run as their own
loop, after every P1–P3 finding is decided ([3g](#3g-p4-nits)). `## Dropped` holds no findings and
is never triaged.

Each finding passes through three stages, in order:

1. **Unread exits** — decided from the doc, the file system, and the review policy alone, before
   any code is read.
2. **Read and verdict** — the code is read ([3c](#3c-read-the-code)) and the finding is closed,
   surfaced, recommended for won't-fix, or found real.
3. **Edit gates** — a real finding is held when something other than the problem itself stops an
   edit. Only a finding that passes every gate reaches [the implement rule](#3d-the-implement-rule),
   or at P4 [its flipped default](#3g-p4-nits).
   The gates stop edits only; a close or a recommendation is decided in stage 2, before any gate.

Inside each stage, evaluate the conditions **in the listed order, first match wins**, and a match
ends the finding's triage. A finding matching several conditions is reported under the first one
that matched; the order is cheapest-and-most-decisive first, so nothing reads code it did not have
to.

### Stage 1: Unread exits

| # | Condition | Outcome |
|---|-----------|---------|
| 1 | `Status:` is `done`, `deferred`, or `wont-fix` | Skip. Count as a **prior decision**, not this run's. |
| 2 | `Status:` is `open` and it carries a `**Sweep:**` line | Skip. Count as **already swept** — unless this run's preflight wrote the line, which counts as surfaced this run. No second `Sweep:` line is ever written. |
| 3 | It matches a rule in the review policy's `## Never raise or fix` list | At P3 or P4, close `wont-fix`: `**Sweep:** wont-fix: policy — <the rule, quoted>` + `**Skip reason:** by-design — review policy: <the rule, quoted>`, written per step 4. At P1 or P2, leave it `open` with `**Sweep:** recommend wont-fix: by-design — review policy: <the rule, quoted>`. |
| 4 | Any cited path is in the dirty baseline | Surface: `dirty file: <path>`. Nothing is read or edited. |
| 5 | Any cited path cannot be resolved, or resolves to a directory (see 3a) | Surface: `stale citation`. |
| 6 | Any cited path is a **sensitive path** (see 3a) | Surface: `sensitive path: <path>`. **Do not read the code.** |

Row 3 comes before the dirty-file and sensitive-path exits because it edits nothing and so needs
no code read. A P1 it leaves `open` still contests its files (3b). Wherever a line carries
`<the rule, quoted>`, the rule is collapsed to one line,
any em dash in it becomes a comma, and it is neutralized like other composed text
([`/review-walk`'s rule](../review-walk/SKILL.md#skip-reason-format)).

### Stage 2: Read and verdict

Every finding stage 1 did not stop has its code read, per [3c](#3c-read-the-code) — including one
no reviewer rated and one rated `low`. The read closes it on evidence (`misread`, `already-fixed`,
`tracked-elsewhere`), surfaces it (`stale citation`), leaves it `open` with a won't-fix recommendation, or finds the
problem real with no objection and sends it on to stage 3.

### Stage 3: Edit gates

Reached only by a finding 3c read and found real with no objection. Each gate surfaces the finding
`open`; the reason says what held it, not that the problem is in doubt. A finding whose `Fix:` is
test code alone takes row 1 only, since an unvouched test need must not become a case unseen;
with no code part for the other gates to hold, it then skips rows 2 and 3, 3d, and 3f and goes to
[the test hand-off](#the-test-hand-off).

| # | Condition | Outcome |
|---|-----------|---------|
| 1 | `Confidence:` is `low`, or no reviewer rated it (`Confidence rationale:` is `not stated by reviewer`, or `Confidence:` is absent) | Surface: `confirmed at low confidence`. |
| 2 | Any cited path is contested by a P1 left `open` (see 3b) | Surface: `overlaps surfaced P1-<N>`. |
| 3 | A prerequisite id names no finding, or names one that did not end `done` | Surface: `depends on: <id>`, naming the first such prerequisite. |

A finding that passes every gate goes to the implement rule (3d, or 3g at P4), its preconditions
(3e), and the implement steps (3f).

An unrated finding counts as `low` because [the synthesizer](../../agents/review/review-synthesizer.md)
fills an unstated confidence with `medium` and records `not stated by reviewer` as the rationale.
Without the gate, a finding no reviewer vouched for would be edited unattended at Small effort on
P1 or P2.

### 3a. Extracting the cited paths

`**File(s):**` is free prose. Take every backtick-delimited span in it as a candidate path and
resolve each against the repo root:

- Resolves to an existing **file** → a cited path.
- Resolves to nothing, or to a **directory** → the citation is unusable: surface with
  `stale citation` (the stage 1 exit). Do not guess at a nearby file.
- A span that is plainly not a path — a symbol name, a function, a code fragment like
  `sanitize()` — resolves to nothing and would trip the `stale citation` exit on its own. Only
  apply that exit when **no** span in the field resolves to a file; when at least one does, those
  files are the citation and the non-path spans are prose. **A span that does not resolve but is
  path-shaped — it contains a `/` or ends in an extension — is not prose**: it names a file the
  sweep cannot find, so the finding surfaces as `stale citation` even when a sibling span
  resolved. Otherwise a citation like ``File(s): `src/models.py` and db/migrate/003_x.rb``
  silently drops the second path and the sweep edits believing its scope is confined.

Resolve every cited path to its **real** path (following symlinks) as well as keeping the cited
one. Both forms are checked against the sensitive-path exit — a link named `config/prod.conf`
pointing at a workflow file is sensitive on the strength of its target, not its name.

Line numbers in the field are **hints only**. Earlier fixes in this run shift them.

**This file is where the sensitive-path rule is defined.**

A cited path is **sensitive** when any of these hold, matched against the repo-relative path,
case-insensitively:

- **Schema and migrations** — a segment is `alembic`, `migrate`, or `schema`; any segment contains
  `migration`; a segment is `versions` under a `db` or `alembic` ancestor; or the extension is
  `.sql`.
- **CI and build** — the path is under `.github/workflows/`, `.circleci/`, or `.buildkite/`; or the
  basename is `Jenkinsfile`, `Dockerfile`, `.gitlab-ci.yml`, or starts with `docker-compose`.
- **Infrastructure and config** — the extension is `.tf`, `.tfvars`, `.tfstate`, `.hcl`, `.yaml`,
  or `.yml`.

These are the files where a wrong unattended edit does the most damage — a migration runs against
production on the next push, a workflow or config change alters what CI and deploys do. The sweep
never edits them; the finding surfaces unread.

**This is a name heuristic and claims no completeness.** It matches how these files are usually
laid out, not what they are: a migration directory the project configured somewhere else walks
through it, and an ordinary source file that happens to be named `MigrationWizard.tsx` is caught by
it. Both directions are expected. A missed file is the ordinary risk any surfaced-by-default rule
carries; a false positive costs one quick win and a line in the report. Widen the list when a real
layout slips through rather than treating a miss as a rule failure.

*(Basis: across 1,278 findings in the `ai-agents` and cc-forge review corpora as of 2026-09,
findings citing migration, CI-workflow, and infra-config paths were resolved `wont-fix` at roughly
30% against a ~10% baseline for ordinary source. Nearly all of that signal is `ai-agents`; cc-forge
is prose-only and contributes almost none of it.)*

### 3b. Contested files

When a **P1** is left `open` for any reason — a won't-fix recommendation included — its cited paths
become **contested** for the rest of the run, and every later finding citing one of them surfaces
with `overlaps surfaced P1-<N>`. The sweep does not edit a file whose most serious known problem is
still unadjudicated.

This applies to P1 only. In a small repo where one file holds everything, a surfaced P2, P3, or P4
must not block every remaining Small fix in that file.

### 3c. Read the code

Read the cited file(s) now, immediately before deciding anything — not from an earlier read.
Anchor on the code the finding describes, not on the line number.

Then take the first row that matches:

| # | What the read shows | Outcome |
|---|---------------------|---------|
| 1 | The described code cannot be found at or near the citation | Surface: `stale citation`. |
| 2 | The problem is absent, and a `done` finding in this doc removed it | `wont-fix` + `**Skip reason:** already-fixed — <names that finding and what its fix did>`. |
| 3 | The problem is absent otherwise — the reviewer misread the code | `wont-fix` + `**Skip reason:** misread — <one line on what the code actually does>`. |
| 4 | The finding or the cited code names the issue or doc that tracks this problem | `wont-fix` + `**Skip reason:** tracked-elsewhere — <the reference>`. |
| 5 | The problem is real, and the sweep judges it should not be fixed | Stays `open` + `**Sweep:** recommend wont-fix: <code> — <why>`. No `Skip reason:` line. At P4 it closes instead ([3g](#3g-p4-nits)). |
| 6 | The problem is real, with no objection | Continue to stage 3's edit gates. |

Rows 2 to 4 are closes, written per step 4. What each code means and what it must show are
`/review-walk`'s: the code definitions under [Won't fix](../review-walk/SKILL.md#wont-fix) and the
[evidence standards](../review-walk/SKILL.md#evidence-standards). The reason text follows
[the rule for skill-composed text](../review-walk/SKILL.md#skip-reason-format).

**The recommendation (row 5)** names one of `not-worth-it`, `accepted-risk`, `pre-existing`, or
`by-design`, and its reason is one line a human can check. It is a positive judgment, not a
fallback for doubt: when the sweep is unsure, it writes none, and the finding goes on to row 6
exactly as if no recommendation had been considered. It changes no status — it is the finding's
one `Sweep:` line, written in one `Edit` — and these four codes never close a finding at P1, P2,
or P3. P4: see [3g](#3g-p4-nits); policy: see stage 1 row 3.

Rows 1 and 3 are different verdicts and must not be collapsed. "I read it and the concern does not
apply" closes a finding. "I could not find what it is talking about" does not — that is a human's
call.

### 3d. The implement rule

The rows below implement. Everything else surfaces.

| Effort | Tier | Confidence | Category | Implement? |
|--------|------|-----------|----------|------------|
| Small | any | `high` | any | Yes |
| Small | P1 or P2 | `medium` | any | Yes |
| Medium | P1 or P2 | `high` | not `architecture` | Yes |
| Small or Medium | any | `high` | not `architecture` | Yes, when it matches a rule in the review policy's `## Always fix` list |

The always-fix row only adds eligibility; every stage-1 exit, stage-3 gate, and 3e precondition
still applies. A finding landed only because of it names the rule on its signature: `**Sweep:** implemented — <what changed>, per
always-fix rule: <the rule, quoted>`.

A Medium-effort P1/P2 finding at high confidence whose `Category:` is `architecture` is surfaced
with `excluded category: architecture`, and so is an always-fix match in that category that no
other row implements. It stays `open` — not `wont-fix`, not `deferred` — so
`/review-walk` presents it for a deliberate decision. A Medium fix in that category means changing
deploy and workflow structure, and the sweep never lands one unattended.

A **Small** finding at P3 whose confidence is `medium` is surfaced with `unverified at P3`. It was
excluded on confidence, not on size — the sweep lands `medium` only at P1 or P2 — so it never
carries a reason claiming the fix is too big. This is the largest group the rule surfaces, so its
reason has to say what is actually true of it.

Anything else — Large at any tier, Medium at P3, Medium at P1/P2 without high confidence — is
surfaced with `outside the sweep rule`. This is not a judgment that the finding is wrong: the code
was read and the problem confirmed. It is a judgment that the fix is too big to land unattended.

### 3e. Preconditions, checked before `in-progress`

Both are gates on a finding that passed 3d. A failure here surfaces the finding; nothing has
been edited yet.

- **Concrete `Fix:` (R4).** The `Fix:` text must name the change — the function, the call site, the
  condition, the expected behavior after. Text that only restates the problem ("handle this
  correctly", "add validation", "consider refactoring") is not actionable unattended: surface with
  `vague fix`.

- **Test code goes to the inbox.** The sweep writes no tests. When a finding's `Fix:` adds or
  edits test code beside a code change, only the code part is judged here and implemented in 3f;
  the test part goes to [the test hand-off](#the-test-hand-off) once the code part lands. Test
  code is as [the reviewer brief](../review-protocol/SKILL.md#briefing-the-reviewers) defines it.

### 3f. Implement

The **touched set** is the run's own footprint: the union of the cited paths of every finding that
has reached `done` this run with code landed. It starts empty, and a finding's paths join it at
the moment that finding is set `done` — never earlier, so a reverted finding contributes nothing,
and a finding only sent to tests edited nothing and contributes nothing. It is the sweep's
edits and only the sweep's edits, which is what makes the scope self-check in 3f.4 exact and the run
report's file list honest.

In this order, no step skipped:

1. **Set `Status: in-progress`** in the doc, per the anchoring rule in step 4. This happens
   **before a single line of code is edited**, so a killed run leaves a legible state.
2. **Capture the per-finding patch.** `git diff -- <this finding's cited paths>` to a file in the
   scratchpad. This patch contains any earlier finding's fixes in the same files — which is exactly
   what makes a revert here safe for them.
3. **Edit the code**, and only the code the `Fix:` describes. Do not extend the fix, do not tidy
   nearby code, do not rename anything the finding did not name.
4. **Scope self-check (R4).** `git status --porcelain` again, compared against the dirty baseline ∪
   the touched set ∪ this finding's cited paths. The touched set is what keeps this exact once a
   second finding is implemented: files an earlier `done` finding edited are in neither the baseline
   nor this finding's citation, and without it they would read as extras and trip a false revert.
   **Any path outside that union is a tripwire** — including a new untracked file, since the sweep
   creates none. The test inbox is exempt: [the test hand-off](#the-test-hand-off) may create or
   change it, and it is never a tripwire. A tripwire means the fix reached past its citation and the finding was not the
   small, bounded thing it looked like.
5. **On a tripwire: revert, then surface.** Restore the finding's cited paths
   (`git checkout -- <paths>`), re-apply the saved patch (`git apply <patch>`), and delete any
   untracked file the edit created. Then restore the tracked paths the self-check flagged as
   outside the union (`git checkout -- <those paths>`) — safe without a patch, since a path outside
   the union is by definition not in the dirty baseline and so was clean before the run. Set the
   finding `open` + `**Sweep:** uncited file`. Because the patch carried the earlier findings'
   fixes, they survive intact. Leaving a stray tracked edit behind would false-trip every later
   finding's scope self-check and would be reported as the sweep's own edit in the run report.
6. **Otherwise, set `Status: done`** and append the sweep's signature directly under it:

   ```
     **Status:** `done`
     **Sweep:** implemented — <one line: what changed, in what-changed terms>
   ```

   The what-changed text is one line with structural markup neutralized, per
   [`/review-walk`'s reason-line rule](../review-walk/SKILL.md) — it sits beside the same anchors
   every parser keys on, and this line is model prose rather than the user's. **It is never
   empty**: a one-token diff still gets a clause (`implemented — removed the fallback branch`),
   never a bare `implemented` and never a dangling dash.

   When the `Fix:` also carries test code, [the test hand-off](#the-test-hand-off) runs between the
   scope self-check and this write, and the same `Edit` adds `**Sent to tests:** I-<NNN>` under the
   signature.

   **Write both lines in a single `Edit` call, never two.** A run killed between a `done` status
   and its signature would leave a fix that the prior-decision skip passes over forever and that
   no later reader can attribute — one atomic write is what makes that state unreachable.

   Every finding the sweep lands carries this line. It is how a later reader — or a later
   analysis of the doc — tells a sweep fix from a `/review-walk` fix: the walk never writes
   `Sweep:`, and the sweep never writes `Applied:`.

### The test hand-off

The sweep never writes a test. A finding's test need goes to the branch's
[test inbox](../test-protocol/SKILL.md#the-test-inbox), where `/test-plan` plans it into a case.

**When it sends.** A test need is sent only when there is no code part, or the code part landed:

- **Test code alone** — reached from 3c row 6 through stage 3's row 1, so a low or unrated one
  surfaces as `confirmed at low confidence` and is not sent (rows 2 and 3, 3d, and 3f are
  skipped: the hand-off edits no source). 3e's
  concrete-`Fix:` precondition still applies, to the test: a `Fix:` that does not say what the
  test should assert surfaces as `vague fix`. At P4, an unsure hand-off surfaces as `unsure at P4`.
- **Code and test** — the code part went through every gate, 3d, 3e, and 3f's scope self-check.
  A code part held anywhere keeps its own reason, and nothing is sent.

**The entry** is appended per
[the spec's entry from a review finding](../test-protocol/SKILL.md#the-test-inbox). Because a
`new` report is keyed by its `Source`, a re-run after a crash merges into the entry it already
wrote.

**Then one `Edit`** writes the finding's status and signature. A test-only finding is never set
`in-progress`; it goes straight to:

```
**Status:** `done` <!-- open | in-progress | done | deferred | wont-fix -->
**Sweep:** sent to tests
**Sent to tests:** I-<NNN>
```

`**Sent to tests:**` is the same line `/review-walk` writes, so every reader keys on one field. A
combined finding takes 3f step 6's `implemented — <what changed>` and the same
`**Sent to tests:**` line.

**An inbox write that fails or stops** sends nothing and costs one report line naming the cause.
A test-only finding stays `open` with `**Sweep:** inbox unavailable`; a combined finding, whose code
already landed, is written `done` with the plain `implemented — <what changed>` signature, and the
report line says its test was not sent.

### 3g. P4 nits

At P4 the default flips: **implement unless unsure.** This is the named exception to the sweep's
"surfacing is the default" stance. A P4 is behavior-preserving, local, and Small by
[the synthesizer's definition](../../agents/review/review-synthesizer.md), so a wrong one costs a
one-line revert, while surfacing every one costs the user a walk stop per nit.

The P4s run as their own loop after every P1–P3 finding is decided, on the session's model — no
subagent, nothing to pass to turn it on. Each goes through the same three stages, with two changes:

- **3c row 5 closes.** A real P4 the sweep judges should not be fixed ends `wont-fix` +
  `**Skip reason:** <code> — <why>`, `<code>` one of `not-worth-it`, `accepted-risk`,
  `pre-existing`, or `by-design`, written per step 4. A P4 can therefore close on any of the
  seven codes the sweep uses — `/review-walk`'s eight less `duplicate`, which the sweep never
  writes. The judgment is still positive: unsure, it writes no close and the finding goes on to
  row 6.
- **3d does not apply.** A P4 that passes every stage-3 gate is implemented unless the sweep is
  unsure the `Fix:` is right or that it changes no behavior; an unsure P4 surfaces with
  `unsure at P4`.

Everything else holds unchanged: every stage-1 exit, every stage-3 gate, both 3e preconditions
(`vague fix`, and test code going to [the test hand-off](#the-test-hand-off)), the 3f steps and
scope self-check, and step 4's Files rule — no commit before [3i](#3i-commit), no tests run. The P3 rule does not move: a medium-confidence Small P3 still surfaces as
`unverified at P3`.

### 3h. The second opinion

After the triage loop ends, `forge:review:second-opinion` — read-only, pinned to `fable` — gives
one verdict on each finding a human still has to decide. It recommends only: **its verdict never
changes a finding's status or code**, and nothing edits code on its say.

**Eligible:** every finding at `Status: open` that carries a `**Sweep:**` line and no `**Fable:**`
line, P1 through P4 — this run's and earlier runs' alike, whatever its `Sweep:` reason. A finding
sent to tests is `done` and so never eligible. The pass runs whenever one eligible finding exists, even when stage 1 skipped everything;
with none, it is skipped and the report says nothing about it.

**Dispatch.** Split the eligible IDs, in doc order, into batches of at most 15, and dispatch one
batch at a time:

```
Agent forge:review:second-opinion(
  - the absolute path of this SKILL.md (${CLAUDE_SKILL_DIR}/SKILL.md)
  - the absolute path of /review-walk's SKILL.md (${CLAUDE_SKILL_DIR}/../review-walk/SKILL.md)
  - the absolute path of the review doc
  - this batch's finding IDs
  - the combined review policy read at preflight step 7
  - the repo root
  - the model-stamp brief line
)
```

The last value is [the model-stamp spec's](../model-stamp/SKILL.md#the-brief-line). Resolve both
skill paths to absolute paths first; the sweep runs in other repos. The agent's `## Inputs` section
(`agents/review/second-opinion.md`) describes the other values — pass the values, not restatements
of what they mean. It reads the code as it is on disk, this run's fixes included.

#### The second opinion's return

One line per finding ID in the batch, in doc order, then one closing line:

```
P1-2 | implement | | auth.py:41 still trusts the header the Fix: replaces
P2-1 | wont-fix | duplicate | P2-3 names the same unchecked return in parse.py:88
P3-4 | wont-fix | not-worth-it | utils.py:12 runs once at startup, so the extra copy costs nothing
P4-1 | needs you | | naming in api.ts:7 follows the public SDK; renaming is a product call
Second opinion: 4 findings, 1 implement, 2 wont-fix, 1 needs you
```

Four fields, split on the first three `|`, with the whitespace around each trimmed: the finding ID |
the verdict (`implement`, `wont-fix`, or `needs you`) | the code (empty unless the verdict is
`wont-fix`, and then one of [`/review-walk`'s eight](../review-walk/SKILL.md#wont-fix), used under
its [evidence standards](../review-walk/SKILL.md#evidence-standards)) | the why. The why is one line
citing a `file:line` or a finding ID; for `duplicate` it begins with the duplicated finding's ID.
The closing line is `Second opinion: <m> findings, <i> implement, <w> wont-fix, <n> needs you`.
Only the model line the dispatch asks for may follow it.

#### Checking the return

First [take the model line off](../model-stamp/SKILL.md#taking-the-line-off-a-return) the return.
Then check each line on its own before writing anything. A line is invalid when it breaks the grammar
above, names an ID outside the batch or one an earlier line already named, or is a `duplicate`
whose why does not begin with another finding's ID in the doc. Every valid line is written; an
invalid or missing ID gets no `Fable:` line, stays eligible for the next run, and is named in the
report. A missing closing line, or one whose counts differ from the lines above it, is reported but
rejects nothing.

**Failure posture.** A second-opinion failure never stops the sweep: the run, its report, and its
stamp go on in every case.

Two exclusive cases; the first is checked first and takes precedence:

- **Model or spawn rejection, or a `spec not readable:` return** → no retry, and no later batch is
  dispatched. Report `Fable: not run — <reason>`, naming every ID not judged this run; for a
  rejection, name the `fable` pin in `agents/review/second-opinion.md` and point at
  `${CLAUDE_SKILL_DIR}/../../agents/README.md`, resolved to an absolute path.
- **Any other failure** — the dispatch errored, or no line in the return was valid → retry that
  batch once, carrying the reasons. A second failure writes nothing for that batch, reports
  `Fable: not run — <reason>` naming the batch's IDs, and moves on to the next batch.

**Write.** Straight after the check, one `Edit` per valid line's finding, anchored per step 4 on the
heading, the `Status:` line, and the `Sweep:` line together, inserting the `Fable:` line directly
under the `Sweep:` line, in the `Sweep:` line's own grammar:

```
**Status:** `open` <!-- open | in-progress | done | deferred | wont-fix -->
**Sweep:** outside the sweep rule
**Fable:** implement — <why>
```

```
**Fable:** wont-fix: <code> — <why>
**Fable:** needs you — <why>
```

The why is one line, neutralized as [the synthesizer](../../agents/review/review-synthesizer.md)
neutralizes field values (heading-shaped fragments, code-fence markers, bold-field-label shapes),
with any em dash inside it turned into a comma. `Status:` is not touched. A write that stops
partway reports `Fable: <k> of <m> written`; the findings left without a line are eligible on the
next run.

Straight after a batch's first `Fable:` line is written, stamp `second-opinion` in `models:` per
[the model-stamp spec](../model-stamp/SKILL.md#when-to-stamp), one run per batch.

**No skill rewrites or removes a `Fable:` line.** A finding re-opened by hand keeps its old one;
deleting a stale line is the user's job. Any line `/review-walk` later writes goes below it.

### 3i. Commit

After the second opinion, the touched set is committed as one commit. It runs last so every
patch-based revert above still works on uncommitted edits. An empty touched set commits nothing.

1. **Secret guard.** Apply [`/push`'s secret guard](../push/SKILL.md#phase-1-preflight) to the
   touched set. On any hit, commit nothing and name each file in the report.
2. Write the message to a temp file outside the repository with the Write tool: the subject
   `fix: apply review-sweep fixes (review-sweep)`, a blank line, then the session's attribution lines.
3. Run `git add <file1> <file2> ...` with every touched-set path by name, then
   `git commit -F <temp-file>`, then `git rev-parse HEAD` for `<sha>`. One plain command per Bash
   call, never a heredoc, never `--no-verify`. The touched set never holds a baseline-dirty path,
   so the commit carries the sweep's edits and nothing of the user's.
4. **When the commit fails**, report the error.

A guard hit or a failed commit leaves the fixes in the working tree, where `/test-plan` will not
see them — the report says so plainly.

## Step 4: Status Update Protocol

The review doc is the durable record. Every outcome above is written into it with `Edit` before
the loop moves on.

### Anchoring rule

Anchor each edit on **three things together**: the `### P<X>-<N>:` heading line, the blank line
below it, and the `**Status:** \`<value>\`` prefix. This is unique even when many findings share a
status value.

Fresh docs from the synthesizer emit a trailing HTML comment on the Status line:

```
### P1-1: Terminal escape injection via unsanitized name

**Status:** `open` <!-- open | in-progress | done | deferred | wont-fix -->
```

**Read the real line and carry everything after the status value through unchanged.** Do not
assume the comment is present and do not assume it is absent; match the prefix, preserve the tail:

```
### P1-1: Terminal escape injection via unsanitized name

**Status:** `in-progress` <!-- open | in-progress | done | deferred | wont-fix -->
```

Re-read the doc before each edit — it is the source of truth, and the user may have edited it
between turns.

### The `models:` stamp

Straight after the run's first write to the doc, whether a preflight `interrupted` flip, a
finding's status or `Sweep:` line, or a `Fable:` line, stamp `main` in `models:` per
[the model-stamp spec](../model-stamp/SKILL.md#when-to-stamp). It is its own `Edit`, outside the
anchoring rule above, which covers findings only. A run that writes nothing to the doc stamps
nothing.

### The `Sweep:` line

The `Sweep:` line is the sweep's signature: every finding the sweep decided — surfaced, recommended,
closed, or landed — carries exactly one, **directly under the Status line**, and nothing else ever
writes one. A surfaced or recommended finding keeps `Status: open` and gains a reason; a landed
finding is `done` and gains `implemented`, and a finding only sent to tests is `done` and gains
`sent to tests`, with its entry on a `**Sent to tests:**` line below:

```
**Status:** `open` <!-- open | in-progress | done | deferred | wont-fix -->
**Sweep:** <reason>
```

```
**Status:** `done` <!-- open | in-progress | done | deferred | wont-fix -->
**Sweep:** implemented — <one line: what changed>
```

It always sits directly under `Status:`; any other reason line follows it. Exactly one `Sweep:`
line per finding, ever — a re-run skips a finding that already has one rather than appending a
second.

The reason comes from this fixed vocabulary. Every reason belongs to a finding left `open` except
the three terminal signatures, `implemented`, `sent to tests`, and `wont-fix`.

**The line's grammar is `**Sweep:** <token>[: <value>][ — <free text>]`** — always one line. The
token comes from the table below and is the only part a reader may key on. `<value>` is the bounded
argument some tokens take (a path, a finding id, a reason code). `<free text>` is prose, and an em
dash is what separates it from the token, so **an em dash inside the free text becomes a comma** —
otherwise the line has two plausible splits and neither reader nor script can tell which is right.

| Reason | What it means | What the human does |
|--------|---------------|---------------------|
| `confirmed at low confidence` | Real, confirmed in the code — but the reviewer's confidence was `low`, or no reviewer rated it, and the sweep never lands such a finding unattended. | Decide it in the walk; the problem is real, only the fix is unvouched for. |
| `outside the sweep rule` | Real, confirmed in the code, too large to land unattended. | Fix it deliberately; it is a genuine finding. |
| `unsure at P4` | Real, confirmed in the code, a P4 nit — but the sweep was not sure the `Fix:` is right or that it changes no behavior ([3g](#3g-p4-nits)). | Glance at it and apply it if you agree, or close it. |
| `unverified at P3` | Real, confirmed in the code, and **small** — but the reviewer's confidence was `medium` and the sweep lands `medium` only at P1 or P2. Nothing about it is large. | Glance at it and apply it if you agree; these are usually seconds of work. |
| `excluded category: architecture` | Real, confirmed in the code, Medium effort at P1/P2 with high confidence, or an always-fix match — but a structural change the sweep never lands unattended. | Decide it in the walk: implement, defer, or won't-fix. The sweep took no position. |
| `vague fix` | The problem is real; the `Fix:` text does not say what to change. | Decide the fix yourself, then apply it. |
| `uncited file` | The fix could not be made without touching a file the finding never cited; the edit was reverted. | Look at what the fix really requires — the scope is bigger than the finding claims. |
| `dirty file: <path>` | A cited file already had uncommitted changes before the run. | Commit or stash your work, then re-run the sweep or fix it by hand. |
| `stale citation` | The cited path or the described code could not be found. | Re-check against the current code; the review may have drifted. |
| `sensitive path: <path>` | A cited path is a migration, a CI workflow, or a `.yaml`/`.yml`/`.tf` file; the sweep did not read the code. | Read it and decide — an unattended edit here has too large a blast radius. |
| `overlaps surfaced P1-<N>` | A cited file also holds a P1 the sweep left `open`, not fixed. | Settle P1-`<N>` first; then this one is likely trivial. |
| `depends on: <id>` | Its fix needs finding `<id>`'s fix first, and that one did not land. | Settle `<id>` first; then this one is likely trivial. |
| `inbox unavailable` | The fix is test code alone, and the inbox write failed or stopped ([the test hand-off](#the-test-hand-off)); nothing was sent. | Clear the cause the report names, then send it from the walk (`6`). |
| `interrupted` | A previous sweep run died mid-fix on this finding. | Check the working tree for a half-applied edit before doing anything else. |
| `recommend wont-fix: <code> — <why>` | Real, confirmed in the code, and the sweep judges it should not be fixed; `<code>` is `not-worth-it`, `accepted-risk`, `pre-existing`, or `by-design`. Status stays `open`, and no `Skip reason:` line is written. | Accept the recommendation in the walk or decide otherwise — the sweep closed nothing. |
| `implemented — <what changed>` | The fix landed (`done`); the sweep made this edit. The free text is required here, however small the change; on a finding only the always-fix row unlocked it ends `, per always-fix rule: <the rule, quoted>` ([3d](#3d-the-implement-rule)); when its test part was sent too, a `**Sent to tests:**` line follows ([the test hand-off](#the-test-hand-off)). | Read the diff in the sweep's commit ([3i](#3i-commit)). |
| `sent to tests` | The fix is test code alone, and the sweep sent it to the branch's test inbox, the entry named on the `**Sent to tests:**` line below (`done`); no source was edited ([the test hand-off](#the-test-hand-off)). | Nothing now; `/test-plan` plans it. |
| `wont-fix` | The sweep closed the finding out (`wont-fix`) on evidence (3c), on a P4 judgment ([3g](#3g-p4-nits)), or on a P3/P4 never-fix policy match (stage 1 row 3), the last written `**Sweep:** wont-fix: policy — <the rule, quoted>`. The `Skip reason:` line below carries the code and the evidence. | Check the call if you doubt it; edit the policy if a policy rule is wrong. |

### `wont-fix` and `Skip reason:`

`wont-fix` closes a finding out. It is a decision the sweep made, so it carries the sweep's
`**Sweep:**` signature directly under `Status:` like every other decided finding, with a
`**Skip reason:**` line following it. The sweep closes on `misread`, `already-fixed`, and
`tracked-elsewhere` (3c); the other four codes close only at P4 ([3g](#3g-p4-nits)) or, as
`by-design`, on a never-fix policy match (stage 1 row 3), and are otherwise only a recommendation
(3c row 5). A finding the sweep is merely unsure about stays `open` with a `Sweep:` reason. The code
lives on `Skip reason:` alone:

```
**Status:** `wont-fix` <!-- open | in-progress | done | deferred | wont-fix -->
**Sweep:** wont-fix
**Skip reason:** misread — sanitize() is already applied at dash.js:317 on this path.
```

**Write `Status:`, `Sweep:`, and `Skip reason:` in a single `Edit` call, never two or three** — the
same rule 3f sets for `done`, for the same reason: a `wont-fix` caught without its signature reads
as the user's verdict, and nothing later can tell it was the sweep's.

Its codes are `/review-walk`'s, per [skip-reason format](../review-walk/SKILL.md#skip-reason-format).

### Files

The sweep **creates no files** — not a test file, not a fixture, not a helper module. Every edit is
to a file that already exists and that the finding cited. The scope self-check treats a new
untracked file as a tripwire precisely so this cannot happen by accident. The one exception is the
branch's test inbox, which [the test hand-off](#the-test-hand-off) creates when it is absent, per
the test-protocol spec.

The sweep's only git writes are [3i](#3i-commit)'s `git add` by name and `git commit -F`; it never
runs `git push` or `git stash`, and never files an issue. Its only file writes are to the reviewed
source files, to the review doc, to the test inbox, and — at the end of the run — one stamp on the
linked issue per [the issue-log spec](../issue-log/SKILL.md).

## Step 5: The Report

Printed to the terminal at the end of every run, in this order. Omit a section only when it has no
members.

1. **Doc path** — already the first line of output, from step 1. Not repeated.

2. **Preflight facts.** Current branch; whether `target:` matched, and how (branch, `PR #N`, or the
   unreadable-and-proceeded warning); the review policy file(s) read, by absolute path; the
   dirty-baseline count and which findings it surfaced;
   any finding flipped from `in-progress` to `interrupted`.

3. **Implemented** (`done`). Per finding: id and title; the files **actually touched**, read from
   `git status --porcelain` and the diff rather than from `File(s):`; and one plain sentence of what
   changed. Write that sentence in what-changed terms drawn from the `Fix:` intent and the real diff
   hunk — not a paste of the reviewer's problem statement.

   **Sent to tests.** Per finding sent this run, test-only and combined alike: id, title, the
   `I-<NNN>` entry, and whether its code landed too. Then one line per hand-off that failed, naming
   the finding and the cause, and whether its code landed.

4. **`wont-fix`.** Per finding: id, title, its code, and the `Skip reason:` text. Each code is a
   different claim, so the report labels every close by its code and never lumps them together.

5. **Recommended won't-fix** (`open` + `Sweep: recommend wont-fix`). Per finding: id, title, the
   recommended code, and the reason. These are not repeated under Surfaced.

6. **Surfaced** (every other `open` + `Sweep:`). Per finding: id, title, the `**Plain English:**`
   field **verbatim** from the doc, and the `Sweep:` reason. This is the section the user actually
   reads to decide what to do next, and the reviewer's own plain-English line is better at that than
   any summary of it.

7. **Second opinion.** One line when [3h](#3h-the-second-opinion) ran:
   `Fable: <k> of <m> written — <i> implement, <w> wont-fix, <n> needs you`, plus any
   `Fable: not run — <reason>` or pin line its failure posture emits.

8. **Prior and already-swept counts.** Two numbers with one line each: findings that arrived with a
   terminal status (prior decisions, not this run's) and findings already carrying a `Sweep:` line
   from an earlier run.

9. **Anything left unclean.** An untracked file the sweep could not remove during a revert, or any
   path a revert left in an unexpected state. Every one with an **absolute path** and the command
   that recovers it.

10. **Commit receipt.** `Committed <sha>` plus the touched set listed as the files the sweep
   edited, or `Nothing committed — no fixes landed`. On a secret-guard hit or a failed commit, the
   hit files or the error, and one line that the fixes are uncommitted and `/test-plan` will not
   see them until they are committed.

11. **Next steps.**
    - `/review-walk <absolute doc path>` — with the count it will walk (the recommended and surfaced
      findings together; the terminal ones are already decided).
    - Then `/test-plan`.

**Zero implemented is a successful terminal state.** The report prints in full, the closes,
recommendations, and surfaced findings carry the run's value, and nothing about the wording treats
it as a failure.

## Step 6: Stamp the Run

Fires on **every** terminal outcome — including zero implemented. A run that produced a report
produced a stamp. Issue-number resolution (including the silent skip when none resolves), posting
mechanics, marker encoding, and failure handling are defined in
[the issue-log spec](../issue-log/SKILL.md).

Compose the body below, write it to a temp file with the Write tool, and post:

```markdown
<!-- cc-forge-log v1: {"skill":"review-sweep","event":"sweep-complete","implemented":<n>,"skipped":<n>,"surfaced":<n>,"sent":<n>,"paths":["docs/reviews/<file>.md"]} -->

### 🧹 /review-sweep — <n> implemented, <n> surfaced

**Doc:** docs/reviews/<file>.md
**Implemented:** <n> — <P1-2, P3-1>
**Sent to tests:** <n> — <P2-4 as I-003, P3-1 as I-004>
**Won't fix:** <n> — <n> misread, <n> already-fixed, <n> tracked-elsewhere, <n> not-worth-it, <n> accepted-risk, <n> pre-existing, <n> by-design
**Recommended won't-fix:** <n> — <n> not-worth-it, <n> accepted-risk, <n> pre-existing, <n> by-design
**Surfaced:** <n> — left open for a human
**P4:** <n> — <n> implemented, <n> sent to tests, <n> won't fix, <n> surfaced

<details><summary>Surfaced findings</summary>

- **P2-1 <title>** — <Sweep: reason>
- **P2-3 <title>** — recommend wont-fix: not-worth-it — <why>
- **P3-4 <title>** — <Sweep: reason>

</details>
```

```bash
gh issue comment <issue> --repo <owner>/<repo> --body-file <temp-file>
```

- The marker carries **counts only**: `implemented` is the count of `done` findings whose code
  landed (signature `implemented`), `sent` is the count of findings carrying a `**Sent to tests:**` line, so a combined finding
  counts in both, `skipped` is the `wont-fix` count, `surfaced` is the `open`-plus-`Sweep:` count,
  recommendations and `inbox unavailable` included. Titles and
  reasons are free text that can carry `--`, so they live in the body. Prior-decision and
  already-swept counts are body-only too — they are not this run's outcomes.
- `**Won't fix:**` counts its codes from each close's `Skip reason:` line. It and
  `**Recommended won't-fix:**` list only the codes with a non-zero count, and each line is omitted
  when its count is zero; so is `**Sent to tests:**`, and the `**P4:**` line's `sent to tests`
  clause. `**P4:**` is a tally of P4s already counted in the lines above, and is
  omitted when this run decided none. The `<details>` list holds every finding left `open`, recommendations
  included; drop the block when there are none.
- A reason that quotes the local review policy (`by-design — review policy: …`) renders as
  `by-design — per local review policy`, so the private rule text never reaches the issue.
- With zero implemented the stamp still posts, reading `0 implemented, <n> surfaced`.

## Rules

- **User-invoked only** — by slash command or plain-English ask, either one. Never start it on your
  own initiative, and never from inside another skill.
- **Zero prompts.** Never ask a question, never offer a choice, never preview an edit for approval.
  Invoking the skill is the confirmation. A run that cannot proceed unattended stops with a stop
  message; it does not degrade into asking.
- **Never re-review.** The sweep consumes findings and produces none. It does not add findings to
  the doc, does not re-rank them, and does not second-guess a finding's tier, P1 to P4, or its
  `Effort:` value — it only decides whether each one is settled by evidence, worth a won't-fix
  recommendation, or cheap and certain enough to land.
- **Git and file writes are bounded by step 4's Files rule** — `git add` by name and
  `git commit -F` only in [3i](#3i-commit), never a push, no new files but the test inbox, no issues
  filed, the stamp the only GitHub write. In addition: no `git stash`, no
  `git checkout` of a path the sweep did not itself edit this run, and no branch or history
  operation beyond 3i's one commit.
- **Every revert is patch-based.** Restore, then re-apply the saved patch. A bare `git checkout --`
  on a shared file would take an earlier finding's fix with it, and a `git stash pop` conflict is
  the one failure mode that can lose the user's work outright.
- **The `Sweep:` line sits directly under `Status:`**, one per finding for the life of the doc, with
  any other reason line following it. It is written on every finding the sweep decides, landed
  fixes and closes included — it is the sweep's signature, and no other skill writes one.
- **The doc is the source of truth and is re-read before each edit.** Never write from a cached read
  of the doc, and never infer a finding's state from what the sweep remembers doing to it.
- **Report the real state.** Only claim a fix landed after the scope self-check passed. Every
  failure gets its absolute path and its recovery command in the report, never a silent swallow.
