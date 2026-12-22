---
name: issue-from-context
description: Generate a GitHub issue from conversation context and add it to a project
argument-hint: "[--prefix <str>] [--who <names>] [context]"
allowed-tools: Bash, AskUserQuestion, Read, TaskCreate, TaskUpdate, TaskList
---

# Create GitHub Issue from Context

Create a GitHub issue using the current conversation context and git diff/log to auto-generate the title and body. The target repository is always detected from the current git directory.

## Progress Tracking

Before starting, use `TaskList` to find any lingering tasks and delete them all with `TaskUpdate` (status: `deleted`). Then create fresh tasks upfront using `TaskCreate` so the user can see the full checklist. Mark each task `in_progress` when you start it and `completed` when done. Create these tasks:

1. "Detect repo and check auth" (activeForm: "Detecting repository...")
2. "Gather context and git signals" (activeForm: "Collecting signals...")
3. "Select label and issue type" (activeForm: "Fetching GitHub metadata...")
4. "Generate title and body" (activeForm: "Drafting issue...")
5. "Create issue on GitHub" (activeForm: "Creating issue...")
6. "Assign users" (activeForm: "Assigning users...") — only when `--who` was given
7. "Add to project" (activeForm: "Adding to project...")

## Steps

0. **Parse flags**
   - Scan the argument for `--prefix <str>` and `--who <name>[,<name>…]`. If neither is present, this step is a no-op.
   - `--prefix <str>`: remember `<str>` verbatim for step 5. Everything up to the next whitespace is the value; quote it to include spaces.
   - `--who <names>`: split on commas, lowercase each name, and resolve against the map below.

     | Name | GitHub login |
     | --- | --- |
     | hagen | `HagenFritz` |
     | james | `james-wagner11` |
     | yazen | `YazenB-PBI` |
     | chloe | `chloe-mc` |
     | joe | `starkjoe` |
     | chris | `ro-chris93` |
     | bruno | `bchiquini` |
     | holmes | `jdh208` |
     | ryan | `rweaver11` |
     | sean | `scostello-dev` |

   - If any name is not in the map, STOP before any GitHub call — nothing is created. Report:
     > "Unknown name in `--who`: `<name>`. Known names: hagen, james, yazen, chloe, joe, chris, bruno, holmes, ryan, sean."
   - Strip both flags and their values from the argument. Whatever text remains is the framing lens used in step 3; if nothing remains, treat the argument as absent.

1. **Require context or code changes**
   - If there is no prior conversation context **and** no recent git changes, STOP and tell the user they should only invoke this skill from within an active conversation or after inspecting code.
   - Otherwise, gather both: conversation context and git signals.

2. **Detect repository from current directory**
   - Run `git remote get-url origin` and parse `owner/repo` from the URL
   - If not in a git repo or no GitHub remote found, error:
     > "Not in a GitHub repository. Run this from within a git repo with a GitHub remote."
   - Verify `gh auth status` succeeds; if not, error:
     > "GitHub CLI is not authenticated. Run: `gh auth login`"

3. **Collect signals for smart suggestions**
   - **User argument** (if provided): use as a framing lens — it guides the issue's focus, title, and scope but does not replace conversation or git context. All three sources are combined.
   - **Conversation context**: recent discussion summary
   - **Git signals**: run `git status --short` and `git diff --stat` to see touched files; if needed, grab `git diff -U5` for key hunks. If there are recent commits not yet included, use `git log -5 --oneline` to reference the latest changes.
   - If all three sources (argument, conversation, git) are empty, STOP and tell the user to gather more information.

4. **Fetch labels and issue types, then prompt for both at once**
   - Fetch both in parallel:
     ```bash
     gh label list --repo <owner>/<repo> --json name,description --limit 100
     ```
     ```bash
     gh api graphql -f query='
     {
       repository(owner: "<owner>", name: "<repo>") {
         issueTypes(first: 20) {
           nodes { id name description }
         }
       }
     }'
     ```
   - Rank the fetched labels and types against the signals from step 3. Suggest only labels and types from these lists, never one outside them.
   - Use a single `AskUserQuestion` call with two questions so the user sees both and submits once:
     - **Question 1 (Label)**: Show up to 3 fetched labels, most relevant first, then a **No label** option (description: "Create the issue without a label"), always last. If no labels exist on the repo, omit this question and use no label.
     - **Question 2 (Issue type)**: Show all available types, suggested type first. If no issue types exist on the repo, omit this question.
   - If both questions are omitted, skip the prompt.
   - If user provides a label not found in the repo, show error and re-prompt with full list

5. **Generate title and body from signals**
   - Title: under 70 chars, concise, include area/scope (e.g., "chat-v2: new chat button clears URL"), avoid redundancy
   - If `--prefix <str>` was given in step 0, the final title is `<str>: <generated title>` — the prefix is used verbatim, never reformatted, and the generated part is written as if the prefix weren't there
   - Do NOT include type or emoji in the title; type will be set separately via GraphQL
   - Body: Use the template format from [issue-template.md](issue-template.md) and fill in each section based on the context and git signals
   - Keep the body concise and low-verbosity
   - If context is thin, ask one clarifying question before proceeding; if still thin, stop and tell the user to gather more context

5a. **Preview and confirm the issue**
   - Use `AskUserQuestion` with a single question. Set the `preview` field on the "Confirm" option to a metadata stub only — never the issue body. The body is far larger than the preview panel and will fail to render:
     ```
     Title: <title>
     Label: <label>
     Type: <type>
     Assignees: <logins>
     Summary: <plain-language summary of what the issue is about, at most 1 sentence,
              wrapped to the panel width>
     ```
   - `Title` is the final prefixed title from step 5. `Label` reads `none` when no label was chosen. Include the `Assignees` line only when `--who` was given; show the resolved logins.
   - Write the `Summary:` value from the issue body composed in step 5. One sentence is a hard cap, not a ceiling to approach. Keep it plain and short; the preview panel is narrow.
   - Options:
     - **Confirm** (description: "Create this issue as shown") — carries the stub preview
     - **Cancel** (description: "Abort without creating")
   - Also allow "Other" (automatic) for the user to type a revised title or notes
   - If user cancels, stop.
   - If user provides custom input via Other, first print the full composed issue body as ordinary message text (not in a `preview` field) so the user can read what they are revising — print it at most once per revision round, and skip the print if this round's body has already been printed. Then treat the input as revision notes, regenerate the title/body accordingly, and re-ask with the updated stub.

6. **Create the issue**
   - Create the issue (HEREDOC for body). Include `--label` only when a label was chosen in step 4:
     ```bash
     gh issue create \
       --repo <owner>/<repo> \
       --title "<title>" \
       --label "<label>" \
       --body "$(cat <<'EOF'
     <LLM-generated body>
     EOF
     )"
     ```
   - Capture the issue number from the output (e.g., extract from URL)
   - Then set the issue type via GraphQL (since `gh issue create` doesn't support types natively):
     - Get the issue's node ID:
       ```bash
       gh api graphql -f query='
       {
         repository(owner: "<owner>", name: "<repo>") {
           issue(number: <issue-number>) { id }
         }
       }'
       ```
     - Set the type using the ID fetched in step 4:
       ```bash
       gh api graphql -f query='
       mutation {
         updateIssue(input: {
           id: "<issue-node-id>",
           issueTypeId: "<type-id>"
         }) {
           issue { number title issueType { name } }
         }
       }'
       ```

6b. **Assign (only if `--who` was given)**
   - Assign after creation, never via `gh issue create --assignee` — a non-assignable login there rejects the whole creation.
   - One call per resolved login (whether `--add-assignee` accepts a comma-separated list may be verified live; one call per login is always safe):
     ```bash
     gh issue edit <issue-number> --repo <owner>/<repo> --add-assignee <login>
     ```
   - Collect every failure and emit ONE warning line naming the logins that could not be assigned:
     > "Could not assign: <login>, <login>. The issue was created."
   - Never treat an assignment failure as a creation failure — continue to step 7 regardless.

7. **Add to project (optional)**
   - Fetch projects live:
     ```bash
     gh project list --owner <owner> --format json --limit 20
     ```
   - If projects exist, use `AskUserQuestion` to prompt:
     > "Select a project to add this issue to:"
     - Show available projects
     - Include a "Skip (don't add to project)" option
   - If project selected:
     ```bash
     gh project item-add <project-number> \
       --owner <owner> \
       --url "$(gh issue view <issue-number> --repo <owner>/<repo> --json url --jq .url)"
     ```
   - If it fails, report the error but still return the issue URL

8. **Output the issue URL, type, and project add status**
    - Show:
      > "Created issue #<number>: <title>"
      > "Type: <type>"
      > "Label: <label>" (`none` when no label was set)
      > "Assignees: <logins>" (if `--who` was given)
      > "Project: <project-name>" (if added)
      > ""
      > "<issue-url>"

## Rules
- Always detect the repository from the current git directory — never use a config file
- Fetch all GitHub metadata (labels, types, projects) live via `gh` CLI
- Use HEREDOC for multi-line bodies
- If project add fails, report the error and provide the issue link
