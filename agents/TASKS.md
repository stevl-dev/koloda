# Task Guide for AI Agents

A task file is one unit of work: intent, scope, questions, decisions, and what a new session needs.
A task lives on its own branch, `task/<slug>`, with its file at `tasks/live/<slug>.md`.
The repository is the source of truth; do not track work in GitHub Issues.

## When a task file is required

Create one when the work spans more than one session, or carries an open question that needs a durable home.
A change that fits in one commit with nothing left to decide needs none, even when it crosses packages.
It still reaches `main` only through `bun run land`, run from any branch or from `main`.

## Working on a task

Start from a fetched `origin/main`, with `git checkout -b task/<slug> origin/main`.
If the tree is dirty or `HEAD` is ahead of `origin/main`, ask the human how to clear that work.
The first commit adds the task file.
Every commit of the task carries one body line, `Task: <slug>`.
Commits are small and green; how to split them is your choice, and serves later review and audit.
No plan or item list is required; write a plan when the human asks for one.

Before a schema change, a sync protocol change, a dependency change, or a change the user sees beyond the request,
say what will change and wait for the human to agree.
Record open questions as they appear, and do not guess answers.

Keep history linear: no merge commits and no squash.
Sync with `git fetch origin && git rebase origin/main`.

`Flow: local` (the default) keeps the branch on this machine until landing.
`Flow: remote` pushes after each commit, so CI `checks` runs each time.
The human picks the flow.

## Self-review

When the work is complete, review `origin/main..HEAD` per `agents/REVIEW.md` and the task's area guides.
Fix what it finds in new commits and review again.
The tip must pass `bun run check:changed`, and for `remote` the CI job `checks`.
On a flake in a touched project, follow `agents/TESTING.md` (§Write tests for).
Then report to the human, naming the app checks the Archive commit will add (§App checks), and wait.

## Done

Starts only when the human asks to land; a passing self-review is not that ask.

1. Fill Outcome and set `Status: done`.
2. Add to `tasks/DEFERRED.md` each item left undone (§Deferred work),
   and to `tasks/CHECKS.md` the app checks nobody has run (§App checks).
3. Move the file to `tasks/archive/<slug>.md` and commit it with those, as `Archive <slug> task`.
4. Run `bun run land`.
   It rebases, pushes, waits for `checks` on that exact tip, fast-forwards `main`, and deletes the remote branch.
   It reruns failed jobs once; name those jobs in the report as a possible flake.
   If the rerun fails too, report it and wait.

`land` refuses a train unless the oldest commit adds the task file, the newest is the Archive commit,
every commit carries the trailer, and Outcome is filled with lines that match the commits.
The CI job `checks` tests only affected projects on a branch; no e2e run is required
(`agents/VERIFY.md` §Suite runs).

### Fix after Archive

Never commit on top of Archive, and do not archive on a red tip.
If Archive is the tip and something must change, reset that commit, add the fixes, and archive again.
Force-push with lease if the branch was already pushed.

## File

The slug is lowercase kebab-case and never renamed.
Status is `draft` until the Archive commit makes it `done`.

```markdown
# <short title>

Status: draft
Guides: <comma-separated repo paths from agents/INDEX.md, or none>
Flow: local

## Intent

<the outcome wanted, and done-when in user-visible terms>

## Scope

In: <what this work covers>
Out: <explicit non-goals>

## Open questions

- [ ] <question> — open
- [x] <question> — <answer>

## Outcome

<what shipped>

Spec: <comma-separated paths under docs/specs/, or none — reason>
Review: <findings by tier, none, or not run>
Change rounds: <N>
```

Add sections as the work needs them, for decisions, traps, and progress.
Write them so a session without this chat can carry on.

- `Spec:` names the specs the task changed.
  Use `none — <reason>` when no user-visible behavior changed, or the change is below the grain of a spec.
  `land` fails when the line and the commits disagree.
- `Review:` lists the review's findings by tier (`agents/REVIEW.md`).
- `Change rounds:` counts the times the human asked for changes after the self-review report.

## Audit-sourced tasks

A task that triages an audit report keeps its findings in the task file.
`tmp/audits/<slug>.md` is gitignored, and a report kept as a backlog brief is deleted when its task starts.
Do not commit the report on the task branch.

- Intent names the audited commit and the report path, for provenance only.
- Scope carries every finding, numbered as in the report.
  Each starts with one line in this shape, so entries can be counted across the archive:
  `- <number>. <classification>, <severity>: <the finding in one sentence>`.
  Classification and severity use the exact words in `agents/AUDIT.md` (§Finding rules).
  Under it go `file:line` evidence and `Decision:` fixed, skipped with reason, or needs-decision.
- Skipped and needs-decision entries stay under Outcome, and go to `tasks/DEFERRED.md` too.
- The Archive commit removes each `tasks/DEFERRED.md` entry that the report lists as resolved.

## Backlog

`tasks/BACKLOG.md` holds work that has to wait.
It is one flat list under `## Items`, in the human's order, sooner at the top; no rule reads the order.

```markdown
- `<slug>`: <the work in one sentence>.
  Area: `libs/<package>`, `crates/<crate>`
  Why: <the reason>.
  Brief: `tasks/backlog/<slug>.md`
```

`Area:` is `Repository` when no single package fits, and `Brief:` is left out when there is none.
The slug becomes the task slug, and no archived task has it.
`bun run check:docs` checks the shape.

### Briefs

A brief is optional free-form material read at triage: a design note, an exploration, or a report.
It lives at `tasks/backlog/<slug>.md`, or at `tasks/backlog/<slug>/brief.md` when it needs several files.

### Who writes

The backlog is the human's: add, move, or drop an entry only when asked, at the bottom unless told where.
It reaches `main` through `bun run land`, with no task file.

### Area lookup

The entries for a target are those whose `Area:` names a path inside it, or a path it is inside.

### How an entry leaves

- The commit that adds the task file removes the entry and deletes the brief.
  The task file restates what it needs, and Intent names the brief's path and the commit it was read at.
- A task that takes only part of an item trims the entry and the brief instead.
- When the human drops an entry, the commit body gives the reason.

## Deferred work

`tasks/DEFERRED.md` holds the work that finished tasks left undone, so the next audit or task in the area sees it.
It is not the backlog: it holds what was left undone, not what the human intends to do (§Backlog).
Nothing in it is promised or ranked.
An item is in one of the two files, never both.
Its header points here and does not restate these rules.

### Kinds

An entry has one of four kinds.

- `skipped`: a finding the task chose not to fix, or the skipped part of a finding it fixed only in part.
- `needs-decision`: a finding left for the human to decide.
- `open question`: a question still unchecked in Open questions at Archive.
- `handoff`: work the task found or caused that its Outcome names as left for a later task,
  and that is not a numbered finding or an open question.
  A check of a running app is not a handoff (§App checks), but a fault that it found is.

A redesign note has no kind of its own.
An audit records one as a Later or Product decision finding (`agents/AUDIT.md` (§Finding rules)),
so it enters as `skipped`.

### Entry shape

An entry is a top-level list item.
Its first line states the item:

- A finding uses the line shape of §Audit-sourced tasks without the number:
  `- <classification>, <severity>: <the finding in one sentence>`.
  When only part of a finding was skipped, the sentence states the skipped part.
- An open question uses `- Open question: <the question>`.
- A handoff uses `- Handoff: <the work in one sentence>`.

These lines follow, indented under it, in this order:

- `Evidence:` as of a named commit: `file:line`, a measurement, or a quote.
- `Kind:` one of the four kinds (§Kinds).
- `Source:` the archived task file's repo path in backticks, then `finding <n>` or `question <n>` if the item has one.
  When several tasks left the same item, it names the first; the others go in `Evidence:` or `Deferred because:`.
  An item from a change without a task file has `commit "<subject>"` instead, as a check does (§Check shape).
- `Deferred because:` the reason, in one line.

```markdown
## crates/koloda-server

- Risk, Later: <the finding in one sentence>.
  Evidence: at `<commit>`, `crates/koloda-server/src/<file>.rs:<line>`.
  Kind: skipped
  Source: `tasks/archive/<slug>.md`, finding <n>
  Deferred because: <the reason>.
```

`bun run check:docs` fails when an entry has no `Source:` line in either form, or names a file that is not in
`tasks/archive/`.

### Grouping and lookup

Entries sit under one `##` heading per package directory, named by its path, such as `crates/koloda-server` or `tools`.
An entry that belongs to no single package goes under `## Repository`.
Headings are sorted by path, and `## Repository` comes last.

Lookup is by path, not by heading name.
The entries for a target are those whose heading or `Evidence:` names a path inside the target.

### Adding

The Archive commit adds an entry for each item the task leaves undone (§Done):
skipped and needs-decision findings, the skipped part of a partly fixed finding,
unchecked open questions, and handoffs.
A change without a task file adds its entry, such as a flaky test that it met, in its own commit.
An item that matches an entry already in the file updates that entry instead of adding a second one.
A task that leaves nothing undone adds nothing.

### Removing

- A change that resolves an entry removes it in the same change.
- Dropping an entry without resolving it gives the reason in the commit body.
- Moving one to the backlog, which only the human decides, removes it here in the same change.
  Its brief carries the entry's evidence and `Source:`.

## App checks

`tasks/CHECKS.md` holds the checks of the running apps that wait for the human, who runs them in bulk.
A waiting check is not work left undone, so it does not go into `tasks/DEFERRED.md`.
Its header points here and does not restate these rules.

### Check shape

There is one `##` heading per pass, which is one device or setup.
The heading starts with the setup that its checks share, as prose and fenced commands and never as a list.
Mark a setup step that nobody has tried as untried.

A check is a top-level list item: what to do, then what to see.
It includes what it takes to reach the state, such as a row to set in a database.
Its last line is `Source:`, in one of two forms:

- the archived task file's repo path and the commit that the check was written at;
- for a change without a task file, the subject of its commit.

```markdown
- <what to do>: <what to see>.
  Source: `tasks/archive/<slug>.md`, at `<commit>`

- <what to do>: <what to see>.
  Source: commit "<subject>"
```

A check for several devices is split, so that each part sits under its own heading.
One that needs data from another device goes under the two-device heading.
An e2e spec that somebody should run is a check of its app.

`bun run check:docs` fails when a check does not end with such a line, or names a file that is not in `tasks/archive/`.

### Adding a check

An agent adds the app checks of every change it makes, without asking.

- A task adds them in the Archive commit (§Done).
- A change without a task file adds them in its own commit.

A check that is already on the list is updated instead of added again.

### Updating and removing a check

- A change that makes a check wrong updates it in the same change.
- A check that passed is removed.
- A check that failed is removed too, and becomes a fix, or a deferred entry that keeps its `Source:` (§Deferred work).
- Dropping a check that nobody ran gives the reason in the commit body.

## Session protocol

A new session starts from the task file on its branch, not from memory or chat history.

1. Before starting work, list `task/*` branches (`git ls-remote --heads origin 'task/*'`, `git branch --list 'task/*'`).
   - Read the task file of each that may overlap, and surface any overlap; never resolve it silently.
   - In-flight files are not on `main`, and a `local` task is visible only on its own machine.
   - List the area's entries in `tasks/DEFERRED.md` and `tasks/BACKLOG.md` to the human.
2. On the task you pick up, load the guides on its `Guides:` line; route again only if scope changed.
3. Before ending a session, update the task file and commit it.
4. To abandon a task, delete the branch locally, and on `origin` if pushed.
