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

List the files about to be committed, deletions excluded. Name them, so an unrelated file elsewhere in the tree never blocks the commit. Skip these two when nothing is about to be committed:

```bash
git -c core.quotePath=false diff --name-only --diff-filter=d HEAD -- <file1> <file2> ...
git -c core.quotePath=false ls-files --others --exclude-standard -- <file1> <file2> ...
```

When pushing, also:

```bash
git -c core.quotePath=false log --name-only --diff-merges=remerge --diff-filter=d --format= HEAD --not --remotes=origin
```

A file is a hit when its basename matches `.env*`, `*.env`, `*.pem`, `*.key`, `*.p12`, `*.pfx`, or `*.jks`, or is exactly `.netrc`, `credentials`, `credentials.json`, or `.credentials`. Basenames ending `.example`, `.sample`, or `.template` are exempt.

## Added lines

1. Write each diff to its own temp file outside the repo. `--output` keeps the content off the terminal.

   ```bash
   git diff HEAD -U0 --text --no-textconv --no-color --no-ext-diff --src-prefix=a/ --dst-prefix=b/ --output=<temp> -- <file1> <file2> ...
   ```

   For each untracked file (exit 1 is normal here):

   ```bash
   git diff --no-index -U0 --text --no-textconv --no-color --no-ext-diff --src-prefix=a/ --dst-prefix=b/ --output=<temp> /dev/null <file>
   ```

   When pushing, also the unpushed commits. A secret added in one commit and removed in a later one is still pushed.

   ```bash
   git log -p -U0 --diff-merges=remerge --text --no-textconv --no-color --no-ext-diff --src-prefix=a/ --dst-prefix=b/ --format='commit %h' --output=<temp> HEAD --not --remotes=origin
   ```

   And their messages, which are pushed too:

   ```bash
   git log --format='commit %h%n%B' --output=<temp> HEAD --not --remotes=origin
   ```

   Then strip the zero bytes from each, because awk stops reading a line at one. This also makes UTF-16 text readable:

   ```bash
   LC_ALL=C tr -d '\000' < <temp> > <clean>
   ```

2. Write this program to a temp file with the Write tool, and run `LC_ALL=C awk -f <program> <clean> ... text=1 <clean messages>` over the stripped files, with the messages last, after `text=1`. Leave that part out when there are none. It prints one line per hit, with the place and the kind and never the value.

   ```awk
   function hit(kind) { print where file ":" n ": " kind }
   # False for a variable reference or an obvious stand-in.
   function real(v) {
     if (v ~ /^[$]?[{(]*[$]?[A-Za-z_][A-Za-z0-9_.]*[})]+$/ || v ~ /^[$][A-Za-z_][A-Za-z0-9_]*$/) return 0
     return v ~ /[0-9]/ && tolower(v) !~ /example|placeholder|dummy|fake|changeme|your[_-]/
   }
   function url(s, v) {
     while (match(s, /[A-Za-z]:\/\/[^\/ \t:@"'`]*:[^\/ \t@"'`<]+@[^\/ \t"'`]*/)) {
       v = substr(s, RSTART, RLENGTH); s = substr(s, RSTART + RLENGTH)
       if (v ~ /@(localhost|127\.0\.0\.1|db|postgres)(:|$)/) continue
       sub(/^[A-Za-z]:\/\/[^:]*:/, "", v); sub(/@[^@]*$/, "", v)
       if (v !~ /^[$]?[{(]+[^})]*[})]+$/ && v !~ /^[$][A-Za-z_][A-Za-z0-9_]*$/) return 1
     }
     return 0
   }
   function quoted(s, v) {
     while (match(tolower(s), /(pass(word|wd|phrase)?|secret|token|api[_-]?key|access[_-]?key|private[_-]?key)["'`]?[ \t]*[:=][ \t]*(["][^" \t]+["]|['][^' \t]+[']|[`][^` \t]+[`])/)) {
       v = substr(s, RSTART, RLENGTH); s = substr(s, RSTART + RLENGTH)
       sub(/^[^:=]*[:=][ \t]*./, "", v); v = substr(v, 1, length(v) - 1)
       if (length(v) >= 12 && real(v)) return 1
     }
     return 0
   }
   function bare(s, v) {
     v = s
     if (s ~ /_authToken=[^ \t]+/) sub(/^.*_authToken=/, "", v)
     else if (tolower(s) ~ /bearer[ \t]+[a-z0-9._~+\/=-]+/) { sub(/^.*[Bb][Ee][Aa][Rr][Ee][Rr][ \t]+/, "", v); sub(/[^A-Za-z0-9._~+\/=-].*$/, "", v) }
     else if (tolower(s) ~ /^[ \t]*(-[ \t]+)?(export[ \t]+)?["']?([a-z0-9_.-]*[_.-])?(pass(word|wd|phrase)?|secret|token|api[_-]?key|access[_-]?key|private[_-]?key)["']?(=|:[ \t]+)[^"'` \t<(\[]+([ \t]+#.*)?$/ ||
              s ~ /^[ \t]*(export[ \t]+)?[A-Z0-9_]*KEY=[^"'` \t<(\[]+([ \t]+#.*)?$/) sub(/^[^:=]*[:=][ \t]*/, "", v)
     else return 0
     sub(/[ \t].*$/, "", v)
     return length(v) >= 12 && v !~ /^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)+$/ && real(v)
   }
   function scan(line) {
     if (line ~ /-----BEGIN [A-Z ]*PRIVATE KEY/) hit("private key")
     else if (line ~ /(^|[^A-Za-z0-9])((AKIA|ASIA)[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|glpat-[A-Za-z0-9_-]{20,}|npm_[A-Za-z0-9]{36}|xox[a-z]-[A-Za-z0-9-]{10,}|AIza[A-Za-z0-9_-]{35}|[rs]k_live_[A-Za-z0-9]{16,}|sk-[A-Za-z0-9_-]{20,})/) hit("provider token")
     else if (line ~ /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\./) hit("signed token")
     else if (url(line)) hit("password in a URL")
     else if (quoted(line) || bare(line)) hit("credential")
     n++
   }
   FNR == 1 { where = ""; header = 0 }
   /^commit [0-9a-f]+$/ { where = $2 " "; if (text) { file = "message"; n = 1 }; next }
   text { scan($0); next }
   /^diff --git / { header = 1; next }
   header && /^\+\+\+ / { file = substr($0, 7); next }
   /^@@ / { header = 0; split($3, at, ","); n = substr(at[1], 2) + 0; next }
   header || !/^\+/ { next }
   { scan(substr($0, 2)) }
   ```

3. Delete the temp diffs, which may hold the secret.

The patterns are a floor. Something the caller can already see is a credential is a hit even when no pattern matches it. When a command here fails, the guard has not passed: stop as for a hit, and give the error.

## On a hit

- Stop before the commit or the push. Name the file and line, the commit when there is one, and the kind. A hit on a file name has no line.
- **Never print the value**, in the terminal, a file, a brief or a post, and never open the line to check it.
- Never edit the secret out, rewrite history, or judge a hit to be harmless. That is the user's call. A hit the user says is safe is theirs to commit and push by hand; once a commit is on `origin` the guard no longer scans it.
