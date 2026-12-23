# Review Roll-up

How `/review-walk` turns a review doc's `Status:` lines into the body of its `review-walk-complete` stamp. Outcomes come only from what the doc states: never reclassify a finding or infer a status it does not carry.

## Outcome buckets

For every finding heading (`### P<X>-<N>: <title>`), read `Status:` and, when present, `File(s):`, `Tracking:`, `Skip reason:`, and `Applied:`. A `**Sweep:**` line beginning `implemented` counts as `Applied:`.

- `done` is **Fixed**, described from its `Fix:` line when it has no `Applied:`. One exception, in older docs: a `done` finding with a `**Sent to tests:**` line and no `Applied:` is **Left alone** and counted there, with the fixed reason "it needed only a test change, which was not made here".
- `deferred` is **Deferred**, with its `Tracking:` ref.
- `wont-fix` is **Left alone**, with its skip reason (`<code> — <free text>`; older docs may carry free text only or none).
- `open` and `in-progress` are not listed; they are counted as still open.

Every finding in the doc goes in the buckets and the counts, P1 through P4, whether the sweep or the walk decided it. A re-walk posts a fresh, full roll-up; readers take the latest stamp.

## Layout

```markdown
<!-- cc-forge-log v1: {"skill":"review-walk","event":"review-walk-complete","docs":["<file>.md"],"followup":true} -->

### 🚶 Review walk

<N> of the <n> problems found in review are fixed, and <O> are still open. <The most serious one fixed, and what it did.>

<details><summary>Fixed (<N>)</summary>

- **<title>:** <what changed, in one line> (`<file>`)

</details>

<details><summary>Deferred (<M>)</summary>

- **<title>:** tracked in <the `Tracking:` ref as a link, e.g. #42>

</details>

<details><summary>Left alone, with reasons (<K>)</summary>

- **<title>:** <the reason, in plain words>

</details>

Glossary terms added: <term, term, term>
```

- Include `"followup":true` only when at least one finding is `deferred`.
- Omit any block with no members and the glossary line when no term was captured. When nothing is `open` or `in-progress`, say "none are still open".
- Within a block, keep doc order. `<file>` is the repo-relative path. Name another finding by its title, not its ID.
- Turn each skip-reason code into plain words, such as "not a real problem" for `misread`. With no reason in the doc, write "no reason recorded".
- Private rule text never reaches the issue, whether it comes from a `Sweep:` or a `Skip reason:` line. A skip reason that draws on the review policy (`by-design — review policy: …`, also after `as recommended:`) renders as `by design, per local review policy`; a `Sweep: implemented — …` line's trailing `, per always-fix rule: <…>` renders as `, per local review policy`; a `Sweep: wont-fix: policy — …` line is never copied.
- For Fixed, describe what changed in plain terms, drawn from the finding's `Fix:` field, its `Sweep: implemented — …` text, or the diff for its file, not a paste of the reviewer's problem statement. When `Applied:` is `partial`, say what was left undone.
