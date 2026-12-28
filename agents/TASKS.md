# Task Guide for AI Agents

This guide defines how an agent creates and maintains a task file.
A task file is one unit of work: intent, status, open questions, and the plan.

A task that needs a file lives on its own branch, `task/<slug>`.
The live file on that branch is `tasks/live/<slug>.md`.
The plan lives in the task file's Plan section.
Do not write a separate plan file.

The repository is the source of truth.
Do not track work in GitHub Issues.

## When a task file is required

Create one when any of these hold.

- The work spans more than one session.
- The work needs a multi-commit plan.
- The work carries an open question that needs a durable home.

A change that fits in one commit with nothing left to decide does not need a task file, even when it crosses packages.
A small fix, a typo-level doc edit, or a mechanical rename is such a change.
Git history is enough.
It still reaches `main` only through `bun run land`, run from any branch or from `main`.

## Lifecycle

Statuses: `draft` → `ready` → `done`.
The status lives on one fixed line, exactly `Status: <draft|ready|done>`.

One task = one branch.
Parallel tasks are parallel branches.
Do not serialize work on `main` to keep commits contiguous.
The branch holds the commit train until the human asks to land.

### Flow

Each task has a `Flow:` line, `local` or `remote`.
`local` is the default.

- `local`: commits stay on the branch on this machine.
  Nothing is pushed until Done, where `bun run land` pushes it.
  Other machines cannot see the branch until then.
- `remote`: push after each commit, so CI `checks` runs on every push.
  Use it when the work must be visible elsewhere or needs per-commit CI.

The human picks the flow when the task is scheduled.
To switch, the human asks; update the line in the same commit.
Switching to `remote` pushes the branch at the next commit.

### Draft (create)

1. Sync, then branch from `origin/main`.
   - Run `git fetch origin`.
   - `git status --porcelain` must be empty.
   - `git log origin/main..HEAD` must be empty.
   - If either is not empty, ask the human how to clear that work. Do not push it.
   - Then run `git checkout -b task/<slug> origin/main`.
2. Add `tasks/live/<slug>.md` with `Status: draft`, its `Guides:` line, and its `Flow:` line (default `local`).
   - Route the work in `agents/INDEX.md` and list the guides it needs on that line.
   - Include the guides the Plan will need, not only the first change's.
3. Commit it with the subject `Draft task <slug>` and the `Task: <slug>` line.
4. Push the branch only if `Flow` is `remote`.

When the work is a backlog item (§Backlog):

- The task takes the entry's slug.
- Read the brief before writing the task file.
- The commit that adds the task file also removes the entry from `tasks/BACKLOG.md` and deletes the brief.
  - The task file restates what it needs from the brief; later sessions cannot open it.
  - Intent names the brief's path and the `main` commit it was read at, for provenance only.
- A task that takes only part of the item trims the entry and the brief to what remains instead.

The branch and its task file are the scheduled unit of work.
Find scheduled and in-flight work by listing `task/*` branches (§Session protocol), not by grepping `main`.
A `draft` file exists while intent and the plan are being shaped on the branch.

### Ready (plan approved)

Plan approval flips the file to `Status: ready`.
Approval is not an instruction to implement.
Wait for the human to explicitly ask to implement.
Do not change status for that ask.
`ready` stays `ready` until `done`.

Before approval the branch holds only the Draft commit.
Answers, Scope edits, and the Plan stay in the working tree; do not commit them on their own.
The approval commit carries them with the status flip, with the subject `Approve <slug> task`.
If `Flow` is `remote` and the draft must reach another machine before approval,
amend the Draft commit and force-push with lease.

If the task depends on another open task, say so in Plan `Depends on:`.
Then either stack or wait.

- Stack this branch on that task's branch.
- Wait to branch from `origin/main` until the dependency has landed.

Do not assume the order in which tasks land.

### Implement

When the human asks to implement.

1. Implement one Plan item per commit on `task/<slug>`.
2. Every commit that belongs to the task carries one body line: `Task: <slug>`.
   - The slug is the identity.
   - The folder is not the identity.
3. Tick each Plan checkbox when that commit exists.
4. If `Flow` is `remote`, push the branch as commits are made.
   - Each push runs the CI job `checks` on the tip.
   - If `Flow` is `local`, do not push.
5. Keep history linear.
   - Never create a merge commit.
   - Never run `git merge`.
   - Never run `git pull` without `--rebase`.
   - To sync, run `git fetch origin && git rebase origin/main`.
   - Do not squash.
   - Plan items stay separate commits for reviewability.

### Self-review (agent, before the human's ask)

Self-review is the agent checking its own work.
It is not the human's approval.

1. Self-review after the last Plan item.
   - The diff under review is `origin/main..HEAD`.
   - Review per `agents/REVIEW.md` plus the task's area guides.
2. If changes are needed, add them as new commits on `task/<slug>`.
   - Each commit carries a `Task: <slug>` trailer.
   - Update Plan checkboxes if scope changed.
   - Then self-review again.
3. When self-review passes, required checks on the tip must be green.
   - That is `bun run check:changed` on the tip.
     For `remote`, also the CI job `checks` on the pushed tip.
   - On a flake in a touched project, follow `agents/TESTING.md` (§Write tests for).
     A failure outside the touched projects follows `AGENTS.md` (§Verification).
4. Then report to the human and wait.
   - The report names the app checks that the Archive commit will add (§App checks).
   - Do not archive yet; that is Done.
   - If the human asks for changes, add commits and self-review again.

### Done (land, gated)

Done starts only when the human asks to land.
A passing self-review is not that ask.

Gate: the branch lands only if all of these hold.

- The human asked to land.
- The oldest commit on `origin/main..HEAD` is the Draft commit.
  It adds `tasks/live/<slug>.md`.
- The newest commit on `origin/main..HEAD` is the Archive commit.
  It moves the file to `tasks/archive/<slug>.md`, with `Status: done` and Outcome filled,
  including its `Spec:`, `Review:`, and `Change rounds:` lines (§File).
  It adds to `tasks/DEFERRED.md` an entry for each item the task leaves undone (§Deferred work),
  and to `tasks/CHECKS.md` the app checks of the task that nobody has run (§App checks).
- Every commit carries `Task: <slug>`.
- The tip is green: its CI job `checks` passed.
  It gathers the other jobs of `.github/workflows/ci.yml`, which run the checks of `bun run check:push` in groups.
  Three things differ, and only the nightly run covers them on GitHub:
  the phone bundle is lighter, the crates' tests are built together, and SQLite is built with two options off.
  On a branch they test only the projects the change affects (`bun run check:affected`).
  No e2e suite run is required (`agents/VERIFY.md` §Suite runs).

Check the order with `git log origin/main..HEAD --oneline` before landing.
If the gate does not hold, stop.

On the task branch, once self-review has passed and the tip is green:

1. Fill Outcome.
2. Flip Status to `done`.
3. Add an entry to `tasks/DEFERRED.md` for each item the task leaves undone (§Deferred work),
   and to `tasks/CHECKS.md` the app checks that nobody has run (§App checks).
4. Move `tasks/live/<slug>.md` to `tasks/archive/<slug>.md` and commit it with the entries and checks,
   with the subject `Archive <slug> task`.
5. Run `bun run land`.
   - It rebases onto `origin/main`, pushes the branch, and waits for `checks` on that exact tip.
   - For `local`, this is the branch's first push.
   - Then it fast-forwards `main` to the tip and deletes the remote branch.
   - If `main` moved meanwhile, it rebases and checks again.
   - If `checks` fails, it reruns the failed jobs once, in case it was a flake.
     Its last line then names those jobs; name them in the report to the human, as a possible flake.
   - If the rerun fails too, it stops; report it and wait for the human before fixing as in §Fix after Archive.

After landing, the archive file is on `main` and the live path is gone.
Commits on `main` may interleave across tasks.
Recover one task's history with `git log --grep='Task: <slug>'`.

### Fix after Archive

Never commit on top of Archive.
Do not archive on a red tip, or to get past red.
If Archive is the tip and changes are needed or checks are red, reset and re-archive:

1. Reset the Archive commit off the tip.
   - Soft reset if reusing the task-file edit; otherwise recreate it later.
2. Add fix commits, each with `Task: <slug>`.
   - Update Plan if scope changed.
3. Get the tip green.
   - Self-review again if the fix needs it.
4. Create a new Archive commit.
5. Force-push with lease if the branch was already pushed.

## File

Slug is lowercase kebab-case.
Do not put status in the filename.
Do not rename the slug or the file.
The only move is `live/` → `archive/` on `done`.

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

## Plan

- [ ] 1. <imperative title>
  Goal: <self-contained description; the entire prompt the implementer receives>
  Constraints: <scope; files or areas to touch or avoid>
  Done when: <observable checks — test commands, manual steps>
  Commit: <one-line subject; the agent writes it, the human may edit it at approval>
  Depends on: <plan item numbers, or none>

## Outcome

<what shipped>

Spec: <comma-separated paths under docs/specs/, or none — reason>
Review: <findings by tier with the rule each cites, none, or not run>
Change rounds: <N>
```

`Guides:` sits on the line right under `Status:`.
It is one line of comma-separated repo paths, the set `agents/INDEX.md` routed for the whole task.
It is not an open question: do not record "area guides?" there.
When scope changes the set, update the line in the same commit.
`Flow:` sits under `Guides:`, as described in §Flow.

Outcome ends with three fixed lines, so later sessions can count them across the archive.

- `Spec:` names the specs the task changed, as comma-separated paths under `docs/specs/`.
  Write `none — <reason>` when no user-visible behavior changed, or the change is below the grain of a spec.
  It backs the rule that a spec changes with the code (`agents/FUNCTIONAL-SPECIFICATIONS.md`).
  `bun run land` fails when the line and the task's commits disagree:
  a named spec that no commit changes, a changed spec the line leaves out, or `none` beside a spec change.
- `Review:` lists the independent review's findings by tier, each with the rule it cites (`agents/REVIEW.md`).
  Example: `Review: blocking 2 (CODE-DOCUMENTATION §Strict Commenting Rules, TESTING §One home per behavior), nit 1`.
  Write `none` when the review found nothing, and `not run` when there was no review.
- `Change rounds:` counts how many times the human asked for changes after the self-review report (§Self-review).

Omit `Green` unless the item is red.
Then add `Green: no — restored by item N`.
When `Green` is `no`, `Done when` is not the test suite.

This file is the task.
Each Plan line is one commit.
Never call a Plan line a task.

How to split work and get approval is `agents/IMPLEMENTATION-PLAN.md`.
Each item's `Commit:` line is its commit message.
After approval, flip Status to `ready`.

## Audit-sourced tasks

A task that triages an audit report keeps the report's findings in its task file.
`tmp/audits/<slug>.md` is gitignored, so the task file is the report's only durable form.
The same holds for a report kept as a backlog brief: scheduling its task deletes the brief (§Draft).
Do not commit the report on the task branch.
It would add a second file under `live/` that the Archive gate does not move.

- Intent names the audited commit and the report path, for provenance only.
  - For a report that was a backlog brief, the path is the brief's, with the `main` commit it was read at.
- Scope or Plan carries every finding, numbered as in the report.
  - Each entry starts with one line in this shape, so entries can be counted across the archive:
    `- <number>. <classification>, <severity>: <the finding in one sentence>`.
    Classification and severity use the exact words in `agents/AUDIT.md` (§Finding rules).
  - Under it go `file:line` evidence and `Decision:` fixed, skipped with reason, or needs-decision.
  - Skipped and needs-decision entries stay in the file after Archive, under Outcome.
    The Archive commit also adds them to `tasks/DEFERRED.md`, as §Deferred work says.
- Restate evidence in the task file, not as a pointer to `tmp/`.
  - The next session and the archive reader must not need the report.
- The Archive commit removes each `tasks/DEFERRED.md` entry that the report lists as resolved.

## Backlog

`tasks/BACKLOG.md` holds ideas and artifacts for work that will not be addressed right away.
Its header points here and does not restate these rules.

Work does not have to pass through the backlog.
Work that starts now is scheduled directly (§Draft), or done as a small fix with no task file.
An item goes on the backlog only when it has to wait.

### Index

The index is one flat list under `## Items`, one entry per item.
The order is the human's, sooner at the top.
No position is a promise, and no rule reads the order.

An entry is a top-level list item.
Its first line gives the slug in backticks, a colon, and the work in one sentence.
These lines follow, indented under it, in this order:

- `Area:` the package directories the work touches, as comma-separated paths in backticks.
  An item that belongs to no single package uses `Repository`.
- `Why:` the reason the work is wanted, in one line.
- `Brief:` the brief's path in backticks.
  It is left out when the item has no brief.

```markdown
- `<slug>`: <the work in one sentence>.
  Area: `libs/<package>`, `crates/<crate>`
  Why: <the reason>.
  Brief: `tasks/backlog/<slug>.md`
```

The slug is lowercase kebab-case, and no archived task has it.
It becomes the task slug when the item is scheduled.

`bun run check:docs` fails when an entry breaks this shape, repeats a slug, or takes an archived task's slug.
It also fails when a `Brief:` line names a path that is missing or is not the entry's own,
or when a brief belongs to no entry.

### Briefs

A brief is the material that describes an item before triage:
a design note, an exploration, or an audit or architecture review report.
It is optional; an idea that fits in one sentence is only its entry.

A brief lives at `tasks/backlog/<slug>.md`.
An item that needs images or several files uses the directory `tasks/backlog/<slug>/`, with `brief.md` as its entry.
The `Brief:` line then names that `brief.md`.

A brief is free-form below its title.
It is what triage reads, not a task file: it has no Status and no Plan.

### Who writes

The backlog is the human's.
An agent adds, moves, or drops an entry only when the human asks.
It adds at the bottom unless told where.

An entry and its brief reach `main` like any small doc edit: through `bun run land`, with no task file.

### Area lookup

The entries for a target are those whose `Area:` names a path inside the target, or a path the target is inside.

- Scheduled work lists the entries for its area to the human, in step 1 of §Session protocol.
- An audit reads the entries for its target, and their briefs (`agents/AUDIT.md` (§Target and inputs)).
- An architecture review reads the entries for its area, and their briefs
  (`agents/ARCHITECTURE-REVIEW.md` (§Target and inputs)).

### How an entry leaves

- Scheduling an item removes its entry and deletes its brief, in the commit that adds the task file (§Draft).
  Both leave `main` when the task lands, and both stay if the branch is abandoned.
- A task that takes only part of an item trims the entry and the brief to what remains.
- The human drops an entry; the commit body gives the reason.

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
- A task that triages an audit report removes the entries the report lists as resolved (§Audit-sourced tasks).
- Dropping an entry without resolving it gives the reason in the commit body.
- Putting an entry on the backlog removes it here in the same change.
  Its brief carries the entry's evidence and its `Source:` (§Briefs).
  Only the human decides that (§Who writes).

A fix made without a task file does not load this guide, so it may leave its entry behind.
The next audit of the area reports that entry as resolved.

### Reading

- Scheduled work lists the entries for its area to the human, in step 1 of §Session protocol.
- An audit reads the entries for its target (`agents/AUDIT.md` (§Target and inputs)).
- An architecture review reads the entries for its area (`agents/ARCHITECTURE-REVIEW.md` (§Target and inputs)).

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

1. Before starting work, list `task/*` branches.
   - Run `git ls-remote --heads origin 'task/*'`; also check local `git branch --list 'task/*'`.
   - For each overlapping candidate, read `tasks/live/<slug>.md` on that branch.
   - Check Intent and Scope.
   - If any overlap, surface it to the human.
   - Never resolve overlap silently.
   - A `local` task is visible only on the machine that holds it; say so when overlap cannot be ruled out.
   - Do not grep `tasks/live` on `main`.
   - In-flight files are not there.
   - For the task you pick up, read its `Guides:` line and load those guides;
     route again in `agents/INDEX.md` only if scope changed.
   - When work is scheduled in an area, list the area's entries in `tasks/DEFERRED.md` to the human
     with the overlap check (§Deferred work).
   - List the area's entries in `tasks/BACKLOG.md` beside them (§Area lookup).
2. Record open questions as they appear.
   - Do not guess answers.
3. Before ending a session, update Open questions and Plan on the task branch.
   - Before approval, these edits stay uncommitted (§Ready).
   - The next session starts from the file.
4. After self-review passes on a green tip, report to the human and wait (§Self-review).
5. When the human asks to land, follow §Done.
6. To abandon, delete the branch locally, and on `origin` if it was pushed.
   - A backlog entry and brief the task was scheduled from are still on `main`; leave them there.

A new session starts from the task file on its branch.
It does not start from memory or chat history.
