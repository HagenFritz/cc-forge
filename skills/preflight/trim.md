# Trim the Branch's Comments and Docs

`/preflight` follows this file in its trim phase. Code files and agent instruction files get the **agent pass**: changed comments, docstrings, and instructions are trimmed to the agent-facing rules. Human-facing docs get the **human pass**: their changed prose is rewritten in plain language. Everything lands as one commit.

It edits only text the branch added or edited, never a whole file.

## Style rules

The rules are [doc-style.md](doc-style.md), read on every run; each bullet is one rule.

**Repo style guide.** Find the repo's own writing style guides by file name: `git ls-files` filtered case-insensitively for names containing `style_guide`, `style-guide`, `styleguide`, or `writing_style`, or named `STYLE.md`. Read every guide found; finding none is normal. A guide applies to the human pass only, and **wins over `## Human-facing`** where the two conflict.

**Matching.** Rules apply as written. When it is unclear whether a rule applies to a piece of text, leave the text unchanged.

## Collect the changed lines

1. Run `git diff -U0 -M -C -w --diff-filter=d origin/<base>...HEAD`: three dots, so only the branch's net change counts, even across merges from `<base>`; zero context, rename and copy detection on, whitespace-only changes ignored, deleted files skipped. A moved or reindented file does not count as new.
2. From each hunk header, record the changed lines of each file by their line numbers in the file as it is now.
3. **With an open PR,** also run `git diff -U0 -M -C -w --diff-filter=d origin/<branch> HEAD`, and keep only the lines both diffs hold. The second diff alone would bring in text merged from `<base>`.
4. **Drop the hard exclusions** by path, before any judgment: generated, vendored, lockfile, and binary files, and any path the record lists under `Left uncommitted`.
5. **Classify each remaining file**, by judgment:
    - **Code** — source in a language with comments or docstrings. It gets the agent pass.
    - **Agent instructions** — prose an agent reads as instructions: `CLAUDE.md`, `AGENTS.md`, `SKILL.md` and the files beside it, agent prompt files, and PR or issue templates. It gets the agent pass.
    - **Human-facing doc** — prose written for people: a README, a user guide, a docs page, a changelog. It gets the human pass.
    - **Other** — everything else, including config, data, notebooks, and `.vue`, `.svelte`, and `.html` files. Skipped.
6. **Record the in-scope units** of each classified file, with their line ranges:
    - Code: a comment block (consecutive comment lines) or a docstring is in scope when any of its lines is a changed line, and is judged whole.
    - Agent instructions and human-facing docs: the paragraph, list item, or table row that contains a changed line.
    - Leave out a unit that holds a line the user approved word for word: one in the `After`, and not in the `Before`, of an item marked `approved` or `applied` under `## Suggested CLAUDE.md edits` in this branch's [report](../debrief/report.md), `docs/debriefs/*-debrief.md` with this `branch:`.

## Edit

Edit each in-scope unit with Edit, in the main session. Never touch a line outside a recorded unit.

7. **Never-touch class, both passes.** Leave every unit the `## Never touch` list names unchanged. Also leave every comment that shares a line with code.
8. **Agent pass (code and agent instructions).** Trim each in-scope comment or docstring to the `## Agent-facing` rules, and each instruction unit to the `## Agent instructions` rules. When nothing worth keeping remains, delete it, unless it falls in the never-touch class.
9. **Human pass (human-facing docs).** Rewrite the prose of each in-scope unit to the `## Human-facing` rules, with the repo style guide winning where they conflict. Edit prose only: fenced and inline code, link targets, frontmatter, MDX and JSX components, and headings stay unchanged (headings carry anchors).
10. A unit that already meets the rules gets no edit, so a rerun leaves what an earlier run trimmed unchanged.

## Self-check

A mechanical check, not a judgment. Leftovers are committed before the trim, so `HEAD` holds every edited file's starting state.

11. For each edited file, run `git diff -U0 HEAD -- <path>`. Every changed line must fall inside a recorded unit range, and a pure insertion must sit inside one; compare each hunk's `HEAD`-side (old) line numbers, the numbering the unit ranges use.
12. For each edited code file, also compare the file at `HEAD` (`git show HEAD:<path>`) with the edited file, both with their full-line comments and docstrings stripped. The two must be identical.
13. **On any violation**, undo every trim edit in that file with `git restore <path>`, name it in the report as touched code, and continue with the other files. Never keep part of a file's trim.

## Commit

14. When a file is still changed, [commit](SKILL.md#committing) them all as one commit with the subject `docs: trim comments and docs (preflight)`. A commit that cannot be made is a report line, and the run goes on without the trim.
