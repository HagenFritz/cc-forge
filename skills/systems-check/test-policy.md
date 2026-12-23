# Test policy

These are internal tools, and fixes ship fast. A bug someone would notice and report needs no test. A bug that does damage before anyone notices does.

## What earns a test

A test earns its place only if it would catch one of these:

1. Data lost, corrupted, or saved wrong.
2. Wrong money, or wrong numbers that people rely on.
3. Someone seeing or doing something they should not.
4. A message or write going to the wrong person or outside system.
5. A core flow that is completely unusable.

Write a new automated test only for items 1–4. `/systems-check`'s testing agents cover item 5.

Importance is the only filter. There is no target or limit on how many tests exist.

## Never tested

Even when it touches something above:

- Looks, layout, or wording.
- Hard-coded lists or constants.
- Whether one function called another.
- What a library already guarantees.
- Anything another test covers.
