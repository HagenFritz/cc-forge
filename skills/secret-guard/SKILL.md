---
name: secret-guard
description: Reference spec for the secret guard — the file-name and content scan a skill runs before it commits its own edits or pushes a branch. Not a user command.
user-invocable: false
disable-model-invocation: true
---

# Secret Guard Specification

Every skill that cites this guard runs it before it commits or pushes. Not every skill that commits does, so `/preflight` scans every unpushed commit before a push, whoever made it. Often nobody is watching, and on a public repo a pushed secret is permanent.

This file is the single source of truth for the guard. A skill states only what it scans, when, and what it does after a hit, and links here for the rest. Never restate a rule from this file.

## What to scan

| The caller is about to | Scan |
|---|---|
| Commit its own edits | The files it will commit |
| Push | Every changed and untracked-but-not-ignored file it will commit, and every commit not yet on `origin` |

A caller that commits again after its first scan scans the new edits too, and one that pushes again scans again before each push.

## File names

List the files, deletions excluded:

```bash
git diff --name-only --diff-filter=d HEAD
git ls-files --others --exclude-standard
```

When pushing, also:

```bash
git log --name-only --diff-filter=d --format= HEAD --not --remotes=origin
```

A file is a hit when its basename matches `.env*`, `*.pem`, or `*.key`, or is exactly `credentials`, `credentials.json`, or `.credentials`. Basenames ending `.example`, `.sample`, or `.template` are exempt.

## Added lines

1. Write each diff to its own temp file outside the repo. `--output` keeps the content off the terminal.

   ```bash
   git diff HEAD -U0 --no-color --no-ext-diff --src-prefix=a/ --dst-prefix=b/ --output=<temp> -- <file1> <file2> ...
   ```

   For each untracked file (exit 1 is normal here):

   ```bash
   git diff --no-index -U0 --no-color --no-ext-diff --src-prefix=a/ --dst-prefix=b/ --output=<temp> /dev/null <file>
   ```

   When pushing, also the unpushed commits. A secret added in one commit and removed in a later one is still pushed.

   ```bash
   git log -p -U0 --diff-merges=remerge --no-color --no-ext-diff --src-prefix=a/ --dst-prefix=b/ --format='commit %h' --output=<temp> HEAD --not --remotes=origin
   ```

2. Write this program to a temp file with the Write tool, and run `awk -f <program> <temp> ...` over the diffs. It prints one line per hit, with the place and the kind and never the value.

   ```awk
   function hit(kind) { print where file ":" n ": " kind }
   /^commit [0-9a-f]+$/ { where = $2 " "; next }
   /^diff --git / { header = 1; next }
   header && /^\+\+\+ / { file = substr($0, 7); next }
   /^@@ / { header = 0; split($3, at, ","); n = substr(at[1], 2) + 0; next }
   header || !/^\+/ { next }
   {
     line = substr($0, 2); low = tolower(line)
     if (line ~ /-----BEGIN [A-Z ]*PRIVATE KEY/) hit("private key")
     else if (line ~ /(^|[^A-Za-z0-9])((AKIA|ASIA)[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|glpat-[A-Za-z0-9_-]{20,}|npm_[A-Za-z0-9]{36}|xox[a-z]-[A-Za-z0-9-]{10,}|AIza[A-Za-z0-9_-]{35}|[rs]k_live_[A-Za-z0-9]{16,}|sk-[A-Za-z0-9_-]{20,})/) hit("provider token")
     else if (line ~ /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\./) hit("signed token")
     else if (low ~ /[a-z]:\/\/[^\/ :@]+:[^\/ @${<]+@/ && low !~ /@(localhost|127\.0\.0\.1|db|postgres)[:\/]/) hit("password in a URL")
     else if (low !~ /example|placeholder|dummy|fake|changeme|your[_-]/ && line ~ /[0-9]/ &&
              (low ~ /(password|passwd|secret|token|api[_-]?key|access[_-]?key|private[_-]?key)["']?[ ]*[:=][ ]*["'][^"' ${<]{12,}["']/ ||
               line ~ /^[ ]*(export )?[A-Z0-9_]*(PASSWORD|SECRET|TOKEN|KEY)=[^"' ${<]{12,}$/)) hit("credential")
     n++
   }
   ```

3. Delete the temp diffs, which may hold the secret.

The patterns are a floor. Something the caller can already see is a credential is a hit even when no pattern matches it. When a command here fails, the guard has not passed: stop as for a hit, and give the error.

## On a hit

- Stop before the commit or the push. Name the file and line, the commit when there is one, and the kind. A hit on a file name has no line.
- **Never print the value**, in the terminal, a file, a brief or a post, and never open the line to check it.
- Never edit the secret out, rewrite history, or judge a hit to be harmless. That is the user's call. A hit the user says is safe is theirs to commit and push by hand; once a commit is on `origin` the guard no longer scans it.
