# Audit Guide for AI Agents

An audit is a read-only analysis of code as it stands; its output is a report, not code changes.
`agents/REVIEW.md` judges a diff, so its changed-lines-only rule does not apply here.

## Target and inputs

The prompt names the target.
It is one of: one primary spec, one package, or one named cross-cutting concern.
Examples of a concern: dead code, mirror desync, test coverage.
If the target spans more than one primary spec without a single cross-cutting question, ask to split before analyzing.
If you cannot restate the include/exclude in a short paragraph, the target is too big — split it.

Always read `agents/REVIEW.md` (§Project-specific noise), and the guides `agents/INDEX.md` routes for the target.

Read the entries in `tasks/DEFERRED.md` for the target: those whose heading or `Evidence:` names a path inside it.
They are work earlier tasks left undone on purpose (`agents/TASKS.md` (§Deferred work)).

Read the entries in `tasks/BACKLOG.md` for the target, and their briefs (`agents/TASKS.md` (§Area lookup)).
They are work the human already intends to do.

Read the README of each package in scope (`Where it sits`, `Does NOT own`).
Read the owning specs before the code.
Code is judged against its spec, not against taste.
The tests are part of the audited surface.

## What to look for

Name the harm the audit looks for before reading code, such as lost progress, two devices that stay different,
a spec the app does not keep, or a cost that grows with the collection.
Restate the scope, read the owning specs before the code, and check conformance in both directions.

Residue that agent-written code leaves here:

- Mirror desync — TS and Rust domains disagree (`docs/decisions/TS-RUST-DOMAIN-MIRRORING.md`).
- Host desync — web SQLite and the native hosts disagree.
- IPC drift — `apps/electron/IPC.md` against main or renderer.
- Layer leaks — a README "Does NOT own" line or `agents/ASSISTANT-MAP.md` (§Do not reintroduce).
- Half-finished playbooks, leftover shims, and dead code (cite the search that found no caller).
- Tests that would not fail if the behavior were wrong.

The job is desync, not unification: do not recommend collapsing the two sides.
Run the narrowest test command for the target when correctness or coverage is in question, and record it.
Ask before running an e2e suite (`agents/VERIFY.md` (§Launches need approval)).

## Finding rules

Every finding cites `file:line`, and you have read those lines.
A correctness finding gives the input that breaks it, and a failing test where possible.
A spec violation cites the spec section.

Every finding carries one classification:

- **Spec violation** — code contradicts its spec, or the spec contradicts the code.
- **Risk** — works today, fails under a foreseeable change or input.
- **Improvement** — a judgment call with a concrete payoff.
- **Product decision** — a deliberate spec position worth revisiting.
  Name it as such, not as a bug.

Every finding also carries one severity, independent of classification:

- **Must-fix** — wrong, or will fail under ordinary use.
- **Should-fix** — real debt with a bounded, local fix.
- **Later** — payoff is real but not worth a commit on its own.

State a local fix in one or two sentences.
If only a redesign would help, say so as Later or Product decision;
it is weighed in an architecture review (`agents/ARCHITECTURE-REVIEW.md`).
A finding whose only basis is taste is not a finding.

A finding that matches a deferred entry is reported as known, citing the entry's `Source:`, not as new.
A finding that matches a backlog entry or its brief is reported as known too, citing the entry's slug.
A deferred entry for the target that no longer holds is reported as resolved, with what resolved it.

## Noise: do not raise

`agents/REVIEW.md` (§Project-specific noise), with these changes:

- Inconsistent naming across an area may be an Improvement when the payoff is concrete.
- Existing shims, optional parameters, and "Edge Cases" sections are residue; flag them.

## Report

Write the report to `tmp/audits/<slug>.md`, creating the directory if needed.
The slug names the target, for example `assistant-messages` or `core-dead-code`.
`tmp/` is gitignored; the report is ephemeral.
Its durable form is the task file that triages it (`agents/TASKS.md` (§Audit-sourced tasks)).
The audit session does not create that file and does not implement.

The report gives, in order: title and audited commit; scope read and commands run; a verdict;
strengths worth keeping; findings by classification, then severity;
resolved deferred entries, or `none`;
and recommendations as a table of number, action, severity, effort, and impact.

## After the report

Deliver the report and stop.
Do not fix findings in the audit session.

The human triages each finding: fix, skip, or needs-decision.

When the human asks to keep the report for later, put it on the backlog (`agents/TASKS.md` (§Backlog)):
move the report to the item's brief path and add its entry.
The brief is then the report's durable form until a task is scheduled from it.
