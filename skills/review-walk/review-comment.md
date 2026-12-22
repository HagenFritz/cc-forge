# Review Roll-up

How `/review-walk` turns a review doc's `Status:` lines into the body of its `review-walk-complete` stamp. Outcomes come only from what the doc states: never reclassify a finding or infer a status it does not carry.

## Outcome buckets

For every finding heading (`### P<X>-<N>: <title>`), read `Status:` and, when present, `File(s):`, `Tracking:`, `Skip reason:`, `Applied:`, and `**Sent to tests:**`. A `**Sweep:**` line beginning `implemented` counts as `Applied:`.

- `done` with `Applied:` is **Fixed**. A `done` finding with a `**Sent to tests:**` value also goes in **Sent to tests**; one with no `Applied:` is **sent to tests only**, never listed under Fixed or counted as fixed. A `done` finding with neither `Applied:` nor `**Sent to tests:**` is **Fixed**, described from its `Fix:` line.
- `deferred` is **Deferred**, with its `Tracking:` ref.
- `wont-fix` is **Skipped (won't fix)**, with its skip reason (`<code> — <free text>`; older docs may carry free text only or none).
- `open` and `in-progress` are not listed; they are counted for the still-open line.

Every finding in the doc goes in the buckets and the counts, whether the sweep or the walk decided it. A re-walk posts a fresh, full roll-up; readers take the latest stamp.

## Layout

```markdown
<!-- cc-forge-log v1: {"skill":"review-walk","event":"review-walk-complete","paths":["docs/reviews/<file>.md"],"followup":true} -->

### 🚶 /review-walk — walk complete

**Summary:** <n> findings — <N> fixed, <M> deferred, <K> won't fix, <T> sent to tests (of which <n> also fixed)
**Tracking:** <owner>/<repo>#<n>, one ref per `Tracking:` line in the doc
**Terms added:** <n> — <term, term, term>

<O> findings still open.

#### Fixed
- **P1-2 <title>** — <one-line what-changed> (`<file>`); applied <as-written|reworked|partial|by the sweep>

<details>
<summary><n> P4 nits fixed</summary>

- **P4-1 <title>** — <one-line what-changed> (`<file>`); applied <as-written|reworked|partial|by the sweep>

</details>

#### Sent to tests
- **P2-4 <title>** — sent to tests only, as I-<NNN> (`<file>`)
- **P3-1 <title>** — fixed above; its test is queued as I-<NNN> (`<file>`)

#### Deferred
- **P2-1 <title>** — <the `Tracking:` ref as a link, e.g. #42> (`<file>`)

#### Skipped (won't fix)
- **P3-4 <title>** — <skip reason, or "reviewer noise"> (`<file>`)

<details>
<summary><n> P4 nits skipped</summary>

- **P4-2 <title>** — <skip reason> (`<file>`)

</details>
```

- Include `"followup":true` and the `**Tracking:**` line only when at least one finding is `deferred`; omit both otherwise. Omit `**Terms added:**` when no term was captured, `, <T> sent to tests` on the Summary line when no finding was sent, and its `(of which …)` clause when none was also fixed.
- Omit any section with no members, and the still-open line when nothing is `open` or `in-progress`.
- P4 `done` and P4 `wont-fix` findings never render as top-level bullets: each bucket's P4s go in its one `<details>` block, after its P1–P3 bullets, so a pile of nits stays one collapsed line. A section whose only members are P4s keeps its heading and holds just the block; a deferred P4 renders as a normal bullet. The Summary counts include P4s.
- Local review-policy rule text never reaches the issue: a skip reason that quotes it (`by-design — review policy: …`) renders as `by-design — per local review policy`, and a `Sweep: implemented — …` line's trailing `, per always-fix rule: <…>` renders as `, per local review policy`.
- For Fixed, describe what changed in plain terms, drawn from the finding's `Fix:` field, its `Sweep: implemented — …` text, or the diff for its file, not a paste of the reviewer's problem statement. `applied by the sweep` marks a finding whose only signature is `**Sweep:** implemented`.
