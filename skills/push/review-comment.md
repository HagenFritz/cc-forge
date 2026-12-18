# Review Comment

How `/push` turns a review doc's `Status:` lines into the review-outcome PR comment. Outcomes come only from what the doc states: never reclassify a finding or infer a status it does not carry.

## Outcome buckets

For every finding heading (`### P<X>-<N>: <title>`), read `Status:` and, when present, `File(s):`, `Tracking:`, `Skip reason:`, `Applied:`, and `**Sent to tests:**`. A `**Sweep:**` line beginning `implemented` counts as `Applied:`.

- `done` with `Applied:` is **Fixed**. A `done` finding with a `**Sent to tests:**` value also goes in **Sent to tests**; one with no `Applied:` is **sent to tests only**, never listed under Fixed or counted as fixed. A `done` finding with neither `Applied:` nor `**Sent to tests:**` is **Fixed**, described from its `Fix:` line.
- `deferred` is **Deferred**, with its `Tracking:` ref.
- `wont-fix` is **Skipped (won't fix)**, with its skip reason (`<code> — <free text>`; older docs may carry free text only or none).
- `open` and `in-progress` are not posted; they are counted for the still-open line.

Only the findings `/push` is posting this run go in the buckets and the header counts.

## Layout

```markdown
## Review pass — <N> fixed, <T> sent to tests, <M> deferred, <K> skipped

Applied from `<review-doc-basename>`.

<O> findings still open.

### Fixed
- **P1-2 <title>** — <one-line what-changed> (`<file>`)

<details>
<summary><n> P4 nits fixed</summary>

- **P4-1 <title>** — <one-line what-changed> (`<file>`)

</details>

### Sent to tests
- **P2-4 <title>** — sent to tests only; a test for it is queued for the branch's test plan (`<file>`)
- **P3-1 <title>** — fixed above; its test is queued for the branch's test plan (`<file>`)

### Deferred
- **P2-1 <title>** — <the `Tracking:` ref as a link, e.g. #42> (`<file>`)

### Skipped (won't fix)
- **P3-4 <title>** — <skip reason, or "reviewer noise"> (`<file>`)

<details>
<summary><n> P4 nits skipped</summary>

- **P4-2 <title>** — <skip reason> (`<file>`)

</details>
```

- Omit any section with no members, and the still-open line when nothing is `open` or `in-progress`.
- P4 `done` and P4 `wont-fix` findings never render as top-level bullets: each bucket's P4s go in its one `<details>` block, after its P1–P3 bullets, so a pile of nits stays one collapsed line. A section whose only members are P4s keeps its heading and holds just the block; a deferred P4 renders as a normal bullet. The header counts include P4s.
- Leave every `I-<NNN>` inbox ID out: the test inbox is a local, gitignored file.
- A skip reason that quotes the local review policy (`by-design — review policy: …`) renders as `by-design — per local review policy`, so the private rule text never reaches the PR.
- For Fixed, describe what changed in plain terms, drawn from the finding's `Fix:` field and the diff hunk for its file, not a paste of the reviewer's problem statement.
