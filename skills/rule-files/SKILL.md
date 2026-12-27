---
name: rule-files
description: Reference spec for the user's rule files in ~/.claude/flight-rules/ — where they are, who gets them, which rule wins, and what stops a run. Not a user command.
user-invocable: false
disable-model-invocation: true
---

# Rule Files Specification

The rule files hold the user's own rules for how code is written and reviewed. He also calls them Flight Rules.

This file is the single source of truth for them. A skill that uses them states only when it reads them and which agents it briefs, and links here for the rest. Never restate a rule from this file.

## The files

They live in `~/.claude/flight-rules/`, outside every repo. Expand `~` to an absolute path.

| File | Holds rules for | Required |
|---|---|---|
| `general.md` | every agent in every repo | yes |
| `repos/<repo>.md` | every agent in one repo | no |
| `agents/<agent-name>.md` | one agent in every repo | no |

- **`<repo>`** is the last part of the `origin` URL, without `.git`. With no `origin`, it is the folder name of the parent of `git rev-parse --path-format=absolute --git-common-dir`. Never use the current folder's name, which in a worktree is the branch's.
- **`<agent-name>`** is the last part of the agent's full name: `forge:review:correctness-auditor` reads `agents/correctness-auditor.md`. A `general-purpose` worker has no file of its own.

Each top-level bullet is one rule, with any lines indented under it. It says what to do and when. Ignore headings and other text.

## Reading them

The main session reads the files before it starts any agent: the general file, the repo's, and one for each agent it may start.

- **The general file** stops the run when it is missing, unreadable, or holds no rules.
- **A repo or agent file** that does not exist is normal. Say nothing. One that exists but is unreadable or holds no rules stops the run.

To stop, print one line with the file's absolute path and what is wrong with it. Never go on without the rules.

Name every file read, by absolute path, in the run's report, except in `/brainstorm`, whose closing output is fixed.

## Who gets them

- **Reviewers, voters, and workers that write code** get the rules in their brief.
- **Agents that only fetch, list, or extract** do not.
- **The main session** follows the general and repo rules when it edits code or settles a finding itself.

Give each agent one value labelled `rules`, apart from the rest of its brief. It holds the general rules, then the repo's, then the agent's own, word for word, each group under its name. Leave out a group with no file. Add the two rules under [Applying them](#applying-them), because the agent does not read this spec.

## Applying them

- When two rules conflict, the narrower one wins: the agent's, then the repo's, then the general one.
- When it is unclear whether a rule fits, it does not.

## Privacy

The rules are private. Never put their text, quoted or reworded, in an issue, a comment, a PR, a commit message, or a file git tracks. Tell the agents you brief the same when they write any of these.
