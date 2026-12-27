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

In one edit, before acting on any of it, set the document to `in-progress` and write each decision down, [made safe](../stage-protocol/SKILL.md#text-you-write):

- **An answer to an open question in the document** goes beside that question, in the form the document already uses.
- **Everything else** goes in [the note](../stage-protocol/SKILL.md#the-note), as "Decided by the user: <what he decided>".

These are [decided by him](../stage-protocol/SKILL.md#what-he-decided) and win over any vote.

## Step 3: Finish the stage

Go on from where the stage stopped, in the light of what he decided, and follow its skill to its end, including its final `status` and `session`.

- **Uncommitted changes** are the stage's half-made work or his own edits. Keep them and work from them. They are no reason to stop here, whatever the skill's opening checks say.
- **Agents and background commands** that were running when it stopped are gone. Start again those whose result is missing.
- **In `/brainstorm` without `autopilot`,** ask no further round. What is still open becomes an *(assumed)* requirement, with [its entry](../brainstorm/SKILL.md#decisions-made-for-you), or a question under `Deferred to Planning`. When he has not answered the question about success criteria, write none for him, as [that skill](../brainstorm/SKILL.md#14-success-criteria) says.

The stage's limits still hold. Never start the next stage.
