---
name: carry-on
description: "Finish the stage this conversation was running when the user stopped it, with zero prompts: write what he decided in the conversation since then into the stage's document as his decisions, then finish the stage as its own skill says. Use in the reopened conversation of a stopped stage, when the user says 'carry on with the stage', or invokes /carry-on."
---

# Carry On — Finish the Stage He Stopped

The user stopped a stage, may have talked with you in its conversation, and now wants it finished. Ask nothing: running this is his say to go ahead with what is known.

## Step 1: Find the stage

The stage is the last skill from [the stage protocol's table](../stage-protocol/SKILL.md) that was run in this conversation. When there is none, print "No stage was running in this conversation, so there is nothing to finish." and stop.

Read `${CLAUDE_SKILL_DIR}/../<stage>/SKILL.md` again. Its mode and arguments are those it was started with. Its document is the one this conversation wrote, else [the branch's](../stage-protocol/SKILL.md#finding-a-document). When the stage was stopped before it created one, create it as that skill says.

## Step 2: Write down what he decided

Go through what he typed in this conversation since the stage stopped. Only his own words count, never a suggestion of yours he did not take up. Nothing decided is fine: go to Step 3.

In one edit, before acting on any of it, set the document to `in-progress` and write each decision where the stage keeps his decisions, [made safe](../stage-protocol/SKILL.md#text-you-write). An answer to one of the document's open questions goes [beside that question](../stage-protocol/SKILL.md#his-answers). Anything else:

| Stage | Where |
|---|---|
| `/brainstorm` | A requirement or scope boundary without the *(assumed)* mark |
| `/blueprint` | A change he asks for, per [Updating a Plan](../blueprint/SKILL.md#updating-a-plan) |
| `/work` | A new entry under `## Questions for you`, already answered, with `**From:** no vote, he decided it in the stage's conversation` |
| `/deep-review` | The finding it is about, with `Settled by: you`: `open` with the fix he wants as its `Outcome`, or `wont-fix` with his reason. With no such finding, the note |
| The others | The note, as "Decided by the user: <what he decided>" |

These are [decided by him](../stage-protocol/SKILL.md#what-he-decided) and win over any vote. When one changes a requirement, [the note](../stage-protocol/SKILL.md#the-note) says so.

## Step 3: Finish the stage

Go on from where the stage stopped, in the light of what he decided, and follow its skill to its end, including its final `status` and `session`.

- **Uncommitted changes** are the stage's half-made work or his own edits. Keep them and work from them. They are no reason to stop here, whatever the skill's opening checks say.
- **Agents and background commands** that were running when it stopped are gone. Start again those whose result is missing.
- **In `/brainstorm` without `autopilot`,** ask no further round. What is still open becomes an *(assumed)* requirement or a question under `Deferred to Planning`.

The stage's limits still hold. Never start the next stage.
