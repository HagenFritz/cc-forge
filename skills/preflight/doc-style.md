# Trim rules

`/preflight`'s [trim](trim.md) reads only the bullets under the four headings below.

## Agent-facing

- Delete a comment that says what the code does.
- Keep only what the code cannot contain: a decision's reason, a lock, an ordering, a crash, or an external constraint.
- Keep the reason a constant has its value; delete a comment that only repeats the value.
- Keep a link to an external standard the code follows, or to the source of copied code.
- Drop a comment an agent would learn from code it reads anyway.
- A docstring says how to call the function and what it does, not how it works.
- Write param, return, and raises lines only when they add information, and never repeat a type.
- Drop the docstring on an `@override` method unless the override changes the contract.
- Remove finished TODOs and change-history narration; a kept TODO carries a tracking link, not a person's name.
- Never state more than the code does.

## Agent instructions

- Keep a line only when a fresh agent would get something wrong without it.
- Cut a line that can be inferred from the code or the repo's docs.
- Cut a line that restates what the code, a `SKILL.md`, a spec, or a README already says; cite the source instead.
- Cut a line that has no exceptions and that a script or hook already enforces.
- Cut a line that will not still be true next month.
- Replace a vague rule with a concrete one: "Use 2-space indentation", not "Format code properly".
- Strip IMPORTANT, YOU MUST, CRITICAL, and all-caps emphasis; state the rule plainly.
- Use one term for each concept throughout a file.
- Replace a list of equal alternatives with one default and its exception.
- Never change what a rule requires, and never delete a rule that passes the tests above.

## Human-facing

- Lead with what the reader can do.
- Put the most important point first.
- Put the goal or condition before the action: "To delete the document, select **Delete**."
- Write one action per numbered step: the action first, then its result.
- Bold each UI label with its exact on-screen wording, never in quotation marks.
- Put a warning before the step it applies to, and only for a step that cannot be undone or can cause harm.
- Keep explanation out of task steps; link to it instead.
- Keep one idea per sentence, and split a sentence over 25 words.
- Keep one topic per paragraph, in five sentences or fewer.
- Use active voice, present tense, and "you".
- Use simple tenses: "builds", not "is building".
- Use contractions.
- Use strong verbs over -tion and -ment nouns.
- Use everyday words, and cut filler.
- Drop "you can", "there is", and "there are" where they add nothing.
- Cut vague words: "maybe", "might", "some".
- Keep a needed technical term, and explain it at first use.
- Define each abbreviation, and write "for example", not "e.g.".
- Never write "currently", "new", "soon", "simply", or "easy".
- Use "must" only for a real requirement.
- An error message states the problem, its cause, and a fix the reader can do, with no "please" or "sorry".
- Add no capability, guarantee, or condition that the original or the code does not have.

## Never touch

- Directive comments: `noqa`, `type: ignore`, `eslint-disable`, `@ts-*`, `//go:build`, and pragmas.
- Shebangs.
- License headers.
- JSDoc type tags in plain JavaScript.
- Hidden markers, for example `<!-- cc-forge-log v1 -->`.
- A docstring that is a function's only body.
- Docstrings read at runtime: doctests, CLI help, and schema or tool descriptions built from `__doc__`.
