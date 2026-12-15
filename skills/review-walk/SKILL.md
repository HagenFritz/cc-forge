---
name: review-walk
description: >
  Walk through a code-review document interactively, one finding at a time in
  P1 → P2 → P3 → P4 order. Reads a review file produced by /deep-review or /quick-review,
  reads the cited code when it reaches each finding and renders it as a compact card
  (category, files, confidence, one-sentence problem, one-sentence fix per option, a
  recommendation computed from the code naming the reply to type, and a TLDR), then
  takes implement / defer / won't fix / add term / explain / send to tests — or free
  text. Defer files a tracking issue through /issue-from-context; won't fix records a
  coded reason; send to tests hands the finding's test need to the branch's test inbox.
  `Status:` is updated inline in the doc so progress is durable and resumable. Triggers
  on phrases like "walk the review", "step through the review", "review-walk", or
  passing a path to a docs/reviews/*.md file.
user-invocable: true
argument-hint: "[path to docs/reviews/*.md]"
allowed-tools: Bash, Read, Edit, Write, Agent, Skill
---

# Review Walk

Step a human through a code-review document one finding at a time. The review document
is the source of truth — `Status:` updates live in the doc, so walks resume cleanly
across sessions.

This skill **consumes** review docs produced by `/deep-review` or `/quick-review`. It does
not run reviewers or produce new findings. At each finding it reads the cited code and
puts its recommendation — beside the sweep's Fable call, when the doc carries one — and a
`TLDR:` line on the card. It follows
[the walk-protocol spec](../walk-protocol/SKILL.md) for order, resume, the action
self-loop contract, the computed recommendation, edit anchoring, and term capture; only
what is specific to a review doc is written here.

**Invoking the walk is the confirmation.** There is no "proceed?" prompt, no "ready?"
prompt, and no per-group gate. The walk never calls `AskUserQuestion`: every question is a
plain-text numbered list the user answers with a number.

## Step 1: Resolve the Doc Path

- If the user passed a path, use it. Verify the file exists with `ls`.
- If no path was passed, auto-discover the newest review doc:

  ```bash
  ls docs/reviews/*.md 2>/dev/null | sort | tail -1
  ```

  The filename convention is `YYYY-MM-DD-NNN-<slug>-review.md`, so a lexicographic
  sort picks the most recent doc deterministically.

- If no review docs exist, STOP and tell the user to run `/deep-review` or `/quick-review` first.
- State the resolved path in one line and continue. Do not ask.

## Step 2: Read the Doc and Find the Resume Point

Read the full review doc. Walk order is `P1-* → P2-* → P3-* → P4-*` in numeric order,
always.

Parse every finding's `Status:` line:

1. If any finding is `Status: in-progress`, **resume there** — a previous walk was
   interrupted mid-fix. Say so in one line.

   **An `in-progress` finding carrying a `**Sweep:**` line was left by an
   unattended run, not by a walk** — a half-applied edit may already be in the working tree.
   Say so on the card, show what that run claimed it was doing, and let the user look at the
   tree first. Never write `**Applied:**` over it on a later Implement: that field records
   what *this walk* changed, and the walk did not make those edits.
2. Else, start at the first non-terminal finding in walk order. Terminal statuses are
   `done`, `deferred`, `wont-fix`. `open` is non-terminal.
3. If every finding is terminal, report completion and exit:
   > "Walk already complete. N findings — n done / n deferred / n wont-fix."

Open with one line — `Walking <path>: N findings, n remaining.` — then render the first card.

## Step 3: Read, Recommend, Render

### The recommendation

Per [the walk-protocol's computed recommendation](../walk-protocol/SKILL.md#a-computed-recommendation).
Before the card renders, read the card's `Files:` at the finding's line numbers, as the code
is now, then make one call. Its inputs:

- the finding's fields;
- the cited code as it is now;
- the finding's `Sweep:` line, a sweep recommendation included;
- every verdict already recorded on other findings in this doc, so a finding an earlier fix
  made moot gets a fresh call;
- the `## Judgment calls` of the [review policy](../review-protocol/SKILL.md#review-policy),
  read once per walk, for a finding that matches one.

The finding's `**Fable:**` line is never an input. The walk makes its own call first and
reads the Fable line only when it renders the card, to compare the two.

The call is one of three, and names only what the doc offers:

- **implement** — the doc's `Fix:`; when the card has lettered options, it names one.
- **defer** — a real problem whose right fix does not belong in this change. The walk still
  never defers on its own: only the user's reply files an issue.
- **won't fix** — one of the eight codes, under [the evidence standards](#evidence-standards).
- **send to tests** — the `Fix:` adds or edits test code, alone or beside a code change. The
  walk never writes the test; [Send to tests](#send-to-tests) lands any code part and hands
  the test need to the inbox.

A better fix than the doc describes goes in the reason as a note, never as a new option; the
user gives instructions if they want it. When the cited code cannot be found, no call is
guessed: the line reads `Recommendation: none — <what was looked for, not found>`.

### Comparing with Fable

When the finding carries a `**Fable:**` line, it holds the sweep's second opinion:
`implement`, `wont-fix: <code>`, or `needs you`, then ` — <why>` (split on the first ` — `).
A `Fable:` line that does not parse as one of those three is treated as absent: the card takes
the plain form and the Sweep line shows as it would with no Fable line.
The two calls **agree** when the action is the same and, for won't-fix, the code is the
same. A lettered implement option is ignored when comparing and shown on the walk's line.
The walk's `send to tests` agrees with Fable's `implement`, since the hand-off is how a fix
carrying test code is implemented.
The recommendation renders in one of four forms, in place of the single `Recommendation:`
line:

| Case | Lines |
|------|-------|
| No Fable line | `Recommendation: <reply> — <call>: <why>` |
| Agree | `🤝 Walk + Fable: <reply> — <call>: <why>`, with the walk's `<why>`, then `🧠 Fable: <why>` with Fable's own reason, since Fable's `implement` may endorse a different fix |
| Disagree | `🔀 Split call`, then `👣 Walk: <reply> — <call>: <why>` and `🧠 Fable: <reply> — <call>: <why>`; neither is favored |
| Fable `needs you` | `🙋 Fable: needs you — <why>`, then `👣 Walk: <reply> — <call>: <why>` |

A walk with no call of its own (`none — …`) renders as `👣 Walk: none — <what was looked
for, not found>`, and the calls do not agree. The walk never writes or edits a `Fable:` line.

### The card

Every finding gets exactly this card.

```
### P<X>-<N>: <title>
Category: <category>  ·  Confidence: <high | medium | low — <rationale>>
Files:
- <path>
- <path>
Sweep: <reason>            ← only when the doc carries a Sweep: line, and not a hidden one
Problem: <one sentence>
Concept: <one sentence>
Fix: <one sentence — why this fix>
Recommendation: <reply> — <call>: <why>   ← or the Fable forms, per Comparing with Fable
TLDR: <the issue>. <what the Recommendation would do>.

1. implement
2. defer
3. wont-fix
4. term <x>
5. explain
6. send to tests
— or just tell me
```

Rules per line:

- **Title line** — the finding's heading, verbatim. The ID appears once, here, and nowhere
  else on the card.
- **Category / Confidence** — copied from the doc's fields. Show the `Confidence rationale:`
  only for `low`. Omit either field when the doc does not carry it; never fabricate one.
- **Files** — always a hyphenated list, one path per line, even for a single file. Union of
  the doc's `File(s):` and any other path the `Fix:` names as something to change. Tangential
  files count; the list is every file this finding touches.
- **Sweep** — one sentence, only when present: why the sweep left this
  for a human, rewritten from the doc's `Sweep:` line rather than pasted. A
  sweep recommendation ([the sweep's vocabulary](../review-sweep/SKILL.md#the-sweep-line))
  reads as what the sweep recommended: won't-fix, the code, and the sweep's reason. The
  walk's own Recommendation may differ from it. When the finding carries a `**Fable:**`
  line, a `recommend wont-fix` Sweep line is hidden when the shown call is the same won't-fix,
  and stays on the card whenever it disagrees with that call; every other Sweep reason stays on
  the card.
- **Problem** — one sentence, written from `Plain English:` and `Problem:`, aimed at this
  code: what is wrong, where.
- **Concept** — one sentence naming the general principle this finding is an instance of,
  said the way you would tell a colleague what kind of problem it is without pointing at
  the code. Name the pattern, the engineering principle, or the computer-science idea
  behind it — "a race condition: two writers touch the same state and the last one wins",
  "a leaky abstraction: callers have to know how the helper works to use it safely",
  "single source of truth: the same rule is defined in two places, so they drift." The
  Problem line is about *this* bug; the Concept line is about the *kind* of bug, and is
  what a newer engineer learns from. Never restate the Problem line. When the finding is
  too mundane to have a principle behind it (a typo, a stale comment), omit the line
  rather than invent one.
- **Fix** — one sentence when the doc describes one remedy. When `Fix:` (or `Problem:`)
  describes more than one, letter them `A.`, `B.`, …, one sentence each, and end each with
  **why that fix on its own terms** — a precedent in the codebase, the standard practice,
  the smallest blast radius. No comparison between options, no pros and cons; each line
  justifies itself in its own context. Letters, never numbers: numbered options run into the
  numbered action list and render as one Markdown list, renumbering the actions.

  ```
  Fix:
  A. <one sentence> — <why this one>
  B. <one sentence> — <why this one>
  ```

- **Recommendation** — on every line form: `<reply>` is the literal text to type: `1`, `1 B`,
  `2`, `3 <n>`, or `6`, where `<n>` is the code's number in [the won't-fix list](#wont-fix).
  `<call>` is `implement`, `implement option B`, `defer`, `wont-fix, <code>`, or
  `send to tests`. `<why>` is
  one sentence: `Recommendation: 1 B — implement option B: <why>`,
  `Recommendation: 3 3 — wont-fix, not-worth-it: <why>`,
  `🧠 Fable: 3 2 — wont-fix, by-design: <why>`.
- **TLDR** — directly under the Recommendation, at most two sentences: first the issue, then
  what the Recommendation would do about it — the change to make, the issue to file, or why
  to leave it alone.

**Every summary sentence on the card — Sweep, Problem, Concept, each Fix, the
Recommendation's why — follows [`/tldr`'s rules](../tldr/SKILL.md) with N = 1, and the TLDR
line follows them with N = 2.** Short common words over long ones, active voice, a concrete
subject: "the check runs too early" beats "there is a temporal ordering issue with the
validation invocation." Drop hedging and background, never facts.
Identifiers, error strings, and file paths are kept exact and never paraphrased; any other
term is said in ordinary words. The cap is a ceiling, not a target.

- **The action list** is plain text, never `AskUserQuestion`, with a blank line above it so
  it stands apart from the card. The user answers with the number (`1`–`6`), the verb, or
  either with a qualifier (`1 but keep the old name`, `3 2` for won't-fix reason 2,
  `4 race condition`), or something else entirely.

Then stop and wait for the reply.

## Step 4: Reading the Reply

Map the reply to one action:

| Reply | Action |
|-------|--------|
| `1`, `implement`, `do it`, `fix`, or instructions describing a change | **Implement** (§5). Instructions that modify the fix are followed — the user is choosing the code, not the walk. When the card has more than one Fix option, the reply names it by letter after the action (`1 B` = implement option B); bare `1` → ask which, in one line of text, and wait. |
| `2`, `defer`, `issue`, `file it`, `later` | **Defer** (§5). |
| `3`, `wont-fix`, `won't fix`, `skip`, `no`, optionally followed by a reason number | **Won't fix** (§5). A reason given in the reply pre-answers the reason question. On a single-call card (plain, 🤝, or 🙋) whose call is `wont-fix, <code>`, a bare reply accepts it: the recommended code and reason are recorded with no reason list. On a 🔀 card a bare reply shows the reason list. |
| `4 <x>`, `term <x>`, `add term`, `what is <x>` | **Add term** (§5). Self-loop. |
| `5`, `explain`, `why`, `more`, a question about the finding | **Explain** (§5). Self-loop. |
| `6`, `send to tests`, `test it`, `add a test` | **Send to tests** (§5). A lettered Fix option is named as for implement (`6 B`). |
| anything else | The "just tell me" path: the user is giving direction or asking something the verbs don't cover. Answer it in as few sentences as it needs and re-show the action line. Self-loop. |

**Every finding is presented individually and gets its own reply.** Never collapse several
findings into one card, never offer a batch verdict, never skip a card because the answer
looks obvious. The walk exists so each finding is looked at.

## Step 5: Actions

The review doc is the durable progress store. Every advancing action mutates the finding's
`Status:` line with `Edit`, anchored per the **Edit anchoring rule** below.

### Implement

1. **Before touching code**, set `Status: in-progress` so a crash leaves clear state.
2. Apply the fix. If the user picked a lettered option or gave instructions, follow those;
   otherwise follow the doc's `Fix:`. Do not invent scope. If the fix is unclear, ask in one
   line of text before editing.
3. Set `Status: done` and append an `Applied:` line, placed per the **Edit anchoring rule**:

   ```
     **Status:** `done`
     **Applied:** <as-written | reworked | partial> — <one line: what changed, and what differed from `Fix:` if anything>
   ```

   - `as-written` — the `Fix:` was applied as described. Cosmetic deviation (identifier
     names, import position, reworded comments, an equivalent expression) stays `as-written`.
   - `reworked` — the problem was fixed by a materially different change: a different
     function, file, or algorithm than `Fix:` named, a different remedy, a scope `Fix:` did
     not describe, or the user's own instructions.
   - `partial` — only part of `Fix:` landed; say which part did not and why.

   You made the edit, so you pick the code — never ask the user for it.
4. One line to the user: what changed, in which file(s). Then the next card.

### Defer

Defer means one thing: **file a tracking issue now.** Only the user can defer, and choosing
it is the explicit instruction to create the issue — no second "file it?" prompt from the
walk. There is no defer-reason question.

1. Set `Status: in-progress` (claim).
2. Invoke [`/issue-from-context`](../issue-from-context/SKILL.md) with the finding as the
   framing lens: its heading, `Problem:`, `Fix:`, and `File(s):`. That skill owns the
   title, the body, the label, and its own preview-and-confirm; the walk adds nothing to
   the issue. If the user cancels inside `/issue-from-context`, reset `Status:` to `open`
   and re-show the action line — a cancelled issue is not a deferral.
3. On success, set `Status: deferred` and append the tracking line, placed per the
   **Edit anchoring rule**:

   ```
     **Status:** `deferred`
     **Tracking:** <owner>/<repo>#<n>
   ```
4. Do not modify code. One line to the user with the issue URL, then the next card.

### Won't fix

Terminal: this is a decision, not a deferral. The reason code is the one piece of
structured data the walk collects deliberately — it is what later mining of review docs
uses to make `/review-sweep` more autonomous — so it is asked as a plain-text numbered list,
unless the user's reply already carried the number (`3 2`, `wont-fix duplicate P2-3`) or
accepted the Recommendation (below):

```
Why won't-fix?

1. misread          5. pre-existing
2. by-design        6. already-fixed
3. not-worth-it     7. duplicate <P#>
4. accepted-risk    8. tracked-elsewhere
```

Render it in a fenced block so the two columns keep their alignment.

- **misread** — the reviewer got the code wrong; the problem is not there
- **by-design** — the behavior is intentional
- **not-worth-it** — real, but the fix is out of proportion to the problem
- **accepted-risk** — real and understood; consciously carried as-is
- **pre-existing** — real, but not introduced by this change
- **already-fixed** — real, but no longer present: fixed by another finding's implementation, a later commit, or code that has since been removed
- **duplicate** — the same finding as another in this doc; name it (`7 P2-3` → `duplicate — same as P2-3`)
- **tracked-elsewhere** — already covered by an issue, a plan, or an idea doc

**The answer is one of these eight, and nothing else.** A number or the full code, optionally
followed by a note (`3 too small to matter`). A reply that starts with none of the eight
is not a reason — re-show the list and wait; never guess a code from prose, and there is no
`other`.

**Accepting the Recommendation.** On a single-call card — the plain `Recommendation:` line,
🤝, or 🙋 — whose call is `wont-fix, <code>`, a bare won't-fix reply records that code and the
call's reason, written per [Skip reason format](#skip-reason-format), and the list is not
shown. Typing a recommendation line's `<reply>` as shown (`3 <n>`, no note) accepts that
line's call the same way, on any card; on a 🔀 card a bare `3` shows the list. `3` followed by
any other number or code overrides it, as on any card.

Then set `Status: wont-fix` and append the reason, placed per the **Edit anchoring rule**:

```
  **Status:** `wont-fix`
  **Skip reason:** <code> — <free text>
```

Do not modify code. Next card.

### Add term

Follow [the walk-protocol spec](../walk-protocol/SKILL.md#capturing-a-term) exactly —
it owns the side-buffer contract, the one-answer flow, and the delegation to `/term-add`
in quiet mode. `Status:` and code are untouched. Re-show the action line on the same
finding.

### Explain

Draw on the read already done for the card, and read further only when the question needs
it. Answer in **at most three sentences**, under [`/tldr`'s rules](../tldr/SKILL.md) with
N = 3: what the code does today, why that is a problem, and the Concept line expanded —
where the principle comes from or how to spot it next time. Pick the three that matter
most; a quoted line of code does not count against the cap. If the user asks again, answer
the new question in three more. `Status:` untouched. Re-show the action line on the same
finding.

### Send to tests

The walk never writes a test. A fix's test need goes to the branch's test inbox,
`docs/tests/inbox/<sanitized-slug>.md`, where `/test-plan` plans it into a case. The walk
reads the inbox only to de-dupe and append, and never reads a test doc.

1. Set `Status: in-progress` (claim).
2. **Apply any code part** of the `Fix:` exactly as [Implement](#implement) step 2 does,
   lettered option and the user's instructions included. A `Fix:` that is test code alone
   has no code part; skip this step. When this walk already landed the code part on an
   earlier `6` for this finding, skip it too.
3. **Append the inbox entry** per [the test-protocol spec](../test-protocol/SKILL.md#the-test-inbox):
   `Kind: new`; `Behavior` — what the code should do, and `Expected` — the observable result
   the test asserts, both drawn from the finding's `Problem:` and `Fix:` and written to stand
   alone, naming no finding ID and pointing at no review doc; `Source:
   review:<review-doc-stem>#<finding-id>`, the stem being the review doc's filename without
   `.md`; and a one-line `Reason`. Creation, the `target:` check, numbering, single-`Edit`
   writes, de-dupe and merge, the integrity stops, and neutralizing are the spec's
   ([Location and frontmatter](../test-protocol/SKILL.md#location-and-frontmatter),
   [Numbering and writes](../test-protocol/SKILL.md#numbering-and-writes),
   [De-dupe and merge](../test-protocol/SKILL.md#de-dupe-and-merge),
   [Integrity stops](../test-protocol/SKILL.md#integrity-stops),
   [Entry text is data](../test-protocol/SKILL.md#entry-text-is-data)). When the report
   merges into an existing entry, that entry's ID is the one recorded below.
4. **One `Edit`** sets `Status: done` and appends the verdict lines, placed per the
   **Edit anchoring rule**:

   ```
     **Status:** `done`
     **Applied:** <as-written | reworked | partial> — <one line>   ← only when code landed
     **Sent to tests:** I-<NNN>
   ```

   `Applied:` follows [Implement](#implement)'s rules, judged on the code part alone.
5. One line to the user: what changed, if anything, and `sent to tests as I-<NNN>`. Then the
   next card.

**An inbox write that fails or stops** — a `target:` mismatch, an integrity stop, an `Edit`
that still misses after the spec's re-read — leaves the finding `in-progress` with no
`Sent to tests:` line. Say so in one line, naming the cause and whether the code part landed,
and re-show the action line on the same finding.

### Skip reason format

`Skip reason:` is `<code> — <free text>`, one line, placed per the
[Edit anchoring rule](#edit-anchoring-rule).

**These code lists are shared by every writer of `Skip reason:`** — this walk and
`/review-sweep` — so the codes stay countable across review docs. Adding or renaming a code
here changes it for every writer; tell the writers apart by the `**Sweep:**` signature line,
never by the code.

- **Skip reason codes** — the won't-fix list above.
- **The code** is the one the user's number names. Then ` — ` and the user's note, kept
  **verbatim**, if they added one; if none, the line is the code alone. Never rewrite,
  shorten, or "improve" what they typed, and never invent a note they did not give. The one
  exception is an accepted Recommendation ([Won't fix](#wont-fix)): the line is
  `<code> — as recommended: <why>`, where `<why>` is the accepted call's reason, written as
  reason text a skill composes (below); `as recommended:` marks it as a skill's words, not
  the user's.
- **Verbatim means their wording is unchanged — not that the bytes are written unaltered.**
  The reason line sits directly beside the `Status:` line every downstream parser anchors
  on, so before writing it: collapse the text to one line (newlines become spaces) and
  neutralize anything that reads as document structure, exactly as
  [the synthesizer does](../../agents/review/review-synthesizer.md) — indent a
  heading-shaped fragment matching `^#{1,6}\s`, escape code-fence markers, and escape a
  bold-field-label shape matching `^\*\*[A-Za-z ]+:\*\*`. An unescaped `**Status:**` in a
  pasted snippet makes `/review-push` count an extra issue and a sweep re-run read the
  wrong status.
- **Reason text a skill composes**, rather than the user typing it, is one line and is
  neutralized exactly as above; an em dash inside it becomes a comma, since the ` — ` after
  the code is what separates the code from the text.

#### Evidence standards

What `/review-sweep`, its second opinion (`forge:review:second-opinion`), and this walk's
Recommendation must show to use a code. They never bind the user's own verdict in the walk. Without the evidence, the
code is not used.

- **misread** — the cited code was read and does not have the problem; the reason says what
  the code actually does.
- **already-fixed** — the reason names the `done` finding in this doc whose fix removed the
  problem. A problem absent with no such finding is `misread`.
- **tracked-elsewhere** — the reason gives the reference the finding or the cited code names:
  an issue number or a doc path.
- **pre-existing** — the branch's diff does not touch the cited code or anything that calls it.
- **by-design** — the reason cites what was read: a comment, a convention file, a doc, or a
  rule quoted from the `## Never raise or fix` list of the
  [review policy](../review-protocol/SKILL.md#review-policy).
- **Any other code** — a one-line reason a human can check.

### Edit anchoring rule

Status edits must be unique. Anchor each `Edit` call on the **two lines together**: the
`### P<X>-<N>:` heading line and the `**Status:**` line directly under it (with the blank
line between them included in `old_string`).

```
### P1-3: Missing CSRF check on logout

**Status:** `open`
```

→

```
### P1-3: Missing CSRF check on logout

**Status:** `in-progress`
```

The verdict line the walk adds — `Applied:`, `Tracking:`, `Skip reason:`, or
`Sent to tests:`, the last below `Applied:` when both are written — goes directly
below `Status:`, except when the finding carries a `**Sweep:**` line: then it
goes below that line, which stays directly under `Status:`. When a `**Fable:**` line sits
under the `Sweep:` line, the verdict line goes below the `Fable:` line. `/review-sweep` reads
those lines as a block, so the walk never splits it. Write the status change and the verdict
line in one `Edit`, with the `Sweep:` line, and the `Fable:` line when there is one, included
in `old_string`. The walk never writes or edits a `Fable:` line.

## Step 6: Final Summary

After all findings are terminal:

- Counts by terminal status: `done`, `deferred`, `wont-fix` — one line — with how many of
  the `done` findings carry a `Sent to tests:` line.
- Deferred findings with their issue URLs, one per line, derived by re-reading the doc's
  `Tracking:` lines — never from session memory.
- **Open inbox entries** — when the branch's inbox exists, the IDs of its entries whose
  `**State:**` is `open`, read fresh from the inbox after its integrity stops, and one line:
  run `/test-plan` to plan them. Omit when there are none.
- **Terms added** — how many terms this session captured to `~/.claude/glossary.md`. This
  one *is* session-scoped: count the confirmation lines from Add term. A capture that
  reported the term was already present counts too. Omit the line when none.
- Stamp the walk outcome (§6a).
- Next step, one line: if any `done` finding changed code, check for an open PR
  (`gh pr view --json state,number`). Open PR → suggest `/review-push`. No PR → `/open-pr`.
  When open inbox entries were listed, `/test-plan` and `/test-plan-run` come first.

### 6a. Stamp the Walk Outcome

The stamp fires only here — a walk abandoned before Step 6 posts nothing. Statuses come
from the doc's `Status:` lines (`done` → implemented, `deferred` → deferred, `wont-fix` →
skipped), and every `done` finding carrying `Sent to tests:` counts as sent to tests — and
not as implemented when it has no `Applied:` line — so resumed walks report correctly. Issue-number resolution (including the skip
when none resolves), posting mechanics, marker encoding, and failure handling are defined
in [the issue-log spec](../issue-log/SKILL.md).

Compose the body below, write it to a temp file with the Write tool, and post:

```markdown
<!-- cc-forge-log v1: {"skill":"review-walk","event":"review-walk-complete","paths":["docs/reviews/<file>.md"],"followup":true} -->

### 🚶 /review-walk — walk complete

**Summary:** <n> issues walked — <n> implemented, <n> deferred, <n> won't fix, <n> sent to tests
**Issues:**
- <P<X>-<N>: short title>
  - <one line on what the issue is>
  - <status>: <why — the Applied: / Skip reason: line, the Tracking: ref, or `sent to tests as I-<NNN>`>
**Tracking:** <owner>/<repo>#<n>, one ref per `Tracking:` line in the doc
**Terms added:** <n> — <term, term, term>
```
```bash
gh issue comment <issue> --repo <owner>/<repo> --body-file <temp-file>
```

Enumerate every walked finding, in doc order. Include `"followup":true` and the
`**Tracking:**` line only when at least one finding is `deferred`; omit both otherwise.
Omit `**Terms added:**` when no term was captured, and `, <n> sent to tests` on the Summary
line when no finding was sent.

There is no `**Doc:**` field — the walk produces no document of its own, and the walked
review doc's path rides in `paths`.

## Rules

- Never edit code without setting `Status: in-progress` first.
- Never fabricate `Confidence:` or `Category:` when the doc lacks them; omit the field.
- Never skip the user's chosen action (don't "implement" when they said "defer").
- **Walk order is fixed: `P1-* → P2-* → P3-* → P4-*`, every finding on its own card with its own
  reply.** Never reorder, never batch, never offer a group-level verdict.
- **Add term and Explain never advance the walk.** They touch neither `Status:` nor code.
- **An accepted won't-fix recommendation writes its reason** on `Skip reason:`, marked
  `as recommended:`. Nothing else of the Recommendation reaches the doc, per
  [the walk-protocol](../walk-protocol/SKILL.md#a-computed-recommendation).
- **The walk writes no test.** A fix's test need reaches the test side only as an inbox
  entry, through Send to tests.
- **Only the user defers, and defer always files an issue.** The walk never defers on its
  own, and never files an issue except as the user's chosen Defer action.