---
name: model-stamp
description: Reference spec for the model stamp — the models frontmatter field that records which model version and effort contributed to a workflow doc. Not a user command.
user-invocable: false
disable-model-invocation: true
---

# Model Stamp Specification

A **model stamp** is the `models:` frontmatter field on a workflow doc. It lists the main session and every subagent that contributed, each with its exact model version and effort, so outcomes can be compared by model. It is not the GitHub issue stamp, which [`issue-log`](../issue-log/SKILL.md) owns.

This file is the single source of truth for every model-stamp rule. A skill states only when its own stamp fires and which roles it adds, and links here for the rest. Never restate a rule from this file, not even paraphrased.

## The field

```yaml
models:
  - {skill: deep-review, role: main, model: claude-opus-5-6, effort: 4}
  - {skill: deep-review, role: correctness-auditor, model: claude-sonnet-5-6, effort: 1.5}
  - {skill: work, role: worker, model: claude-opus-5-6, effort: 4, runs: 3}
```

One entry per line, keys in this order:

| Key | Value |
|---|---|
| `skill` | The skill that was running, without the `forge:` prefix |
| `role` | `main` for the main session; an agent's short name (`forge:review:correctness-auditor` → `correctness-auditor`); for a general-purpose subagent, the lowercase label the dispatching skill gives it (`worker`) |
| `model` | The exact ID the model is told it runs as (`claude-opus-5-6`), never an alias (`opus`), without any bracketed suffix such as `[1m]`; the most recent one when the context holds several, since `/model` leaves the old ID in place; `unknown` when it is not told, never a guess |
| `effort` | The raw number the model sees in its context, copied as is; the key is left out when it sees none, and always with `unknown` |
| `runs` | How many returns the entry covers; left out when 1, never on a `main` entry |

- `models:` is the last frontmatter key. A key added later goes above it.
- An `effort` holding a level name (`medium`) comes from the one-time backfill, which read logs that hold no number. Never convert one form to the other.
- Effort numbers compare only within one model: medium shows as 1.5 on Sonnet 5.6 and as 4 on Opus 5.6.

**Adding entries**

- **`main`:** add one only when no `main` entry has the same skill, model, and effort. The doc, not memory, says whether the session already stamped, so this holds after a compaction or a resume.
- **Agents:** when an entry has the same skill, role, model, and effort, raise its `runs` (absent means 1). Otherwise append an entry. Count only returns that were used, never a rejected or failed dispatch.
- Two entries that both lack `effort` match on it. An entry without it never matches one that has it.
- Raising `runs` is the only change ever made to an existing entry. A skill that rewrites a doc whole carries its entries over.

## The brief line

Every dispatch whose output feeds a stamped doc carries this line verbatim, as its own labelled value, never joined to another instruction:

```
Model stamp: End your final report with one extra last line, `Model: <id> | effort <n>`. `<id>` is the exact model ID your context says you run as, in the form claude-<family>-<version>, never an alias and without a bracketed suffix. `<n>` is the reasoning effort number your context shows, copied as is; with no number visible, write only `Model: <id>`. Not told your model ID, write `Model: unknown`. Never guess either one. Put the line in your report, never in a file you write. If your report must be a single JSON block, put the same text in a top-level "model_stamp" key instead of a last line.
```

The dispatcher pastes the line, not a link to it, because an agent working in another repo cannot open this file.

A rule that limits a brief to its named inputs allows this line, and a rule that limits which lines of a doc may change allows the `models:` field. Each such rule links here.

## Taking the line off a return

Do this before any other check on the return, so a bad or missing model line never fails a return check, a dispatch, or a run.

1. **Remove it.** Take off the last non-empty line when, backticks and bold ignored, it starts with `Model:`, whether or not it is well formed; look inside a code fence that closes the return. When the return is checked line by line and its last line is not the model line, take off the line matching step 2's shape wherever it sits. In a JSON return, remove the `model_stamp` key. Then run the skill's own check on what is left.
2. **Check its shape** before any of it goes into YAML. Ignore backticks or bold around the line and a bracketed suffix on the ID; the rest must match:

   ```
   ^Model: (unknown|claude-[a-z]+(-[0-9]+)+( \| effort [0-9]+(\.[0-9]+)?)?)$
   ```

3. **Missing or malformed:** the entry reads `model: unknown` with no `effort`.

A return saved whole to a scratch file may keep its line. Tell the agent that reads the scratch that the line is not content.

## When to stamp

- **Only the main session writes the field.** Synthesizers and other agents that write a doc never do; the main session adds it once their doc verifies.
- **A creator** stamps as it writes the doc: its `main` entry plus the agents whose output fed it.
- **An editor** stamps `main` with every contributing write, so a model or effort switched mid-run is recorded.
- **An agent** is stamped with the write that uses its output, and only when its output fed the doc.
- **Bookkeeping is not a contribution** and never stamps: ticking a plan checkbox, or setting `status:`, `tracking:`, or `parent_issue:` in another skill's doc.
- **Never stamped:** raw scratch, HTML reports, [round files](../stage-protocol/SKILL.md#the-round-file), [landing files](../stage-protocol/SKILL.md#the-landing-file), and a doc with no frontmatter.

When inserting the field with an edit, anchor on the last frontmatter line, or on the last entry when the field exists. Never anchor on `---`, which may not be unique in the doc.
