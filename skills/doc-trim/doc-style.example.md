Copy to ~/.claude/doc-style.md and edit; /doc-trim reads only the bullets under the three headings below.

## Agent-facing

- comments and docstrings, trimmed to what an agent needs: a non-obvious why the code cannot show, still true next month
- Delete a comment that says what the code does.
- Keep only what the code cannot contain: a decision's reason, a lock, an ordering, a crash, or an external constraint.
- Drop a comment an agent would learn from code it reads anyway.
- A docstring says how to call the function and what it does, not how it works.
- Write param, return, and raises lines only when they add information, and never repeat a type.
- Remove finished TODOs and change-history narration.
- Never state more than the code does.

## Human-facing

- Lead with what the reader can do.
- Put the most important point first.
- Keep one idea per sentence, and split a sentence over 25 words.
- Keep one topic per paragraph, in five sentences or fewer.
- Use active voice, present tense, and "you".
- Use strong verbs over -tion and -ment nouns.
- Use everyday words, and cut filler.
- Keep a needed technical term, and explain it at first use.
- Define each abbreviation, and write "for example", not "e.g.".
- Never write "currently", "new", "soon", "simply", or "easy".
- Use "must" only for a real requirement.
- Add no capability, guarantee, or condition that the original or the code does not have.

## Never touch

- Directive comments: `noqa`, `type: ignore`, `eslint-disable`, `@ts-*`, `//go:build`, and pragmas.
- Shebangs.
- License headers.
- JSDoc type tags in plain JavaScript.
- Hidden markers, for example `<!-- cc-forge-log v1 -->`.
- A docstring that is a function's only body.
- Docstrings read at runtime: doctests, CLI help, and schema or tool descriptions built from `__doc__`.
- When unsure whether a comment belongs here, leave it.
