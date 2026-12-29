# Architecture Review Guide for AI Agents

This guide defines how an agent reviews the structure of one area and weighs whether it should change.
It runs only when the human asks for it.
Its output is a report with at most three proposals, not code changes.

An audit (`agents/AUDIT.md`) keeps every fix local and never recommends rewriting a module.
That keeps audits quiet, but it means structural problems only pile up as Later findings.
This review is where they are weighed together.
It is the only place an agent may recommend a structural change.

## Target and inputs

The prompt names one area: a package, a subsystem such as sync, or one primary spec with the code that implements it.
If you cannot restate the area's include and exclude in a short paragraph, ask to split it.

Load `agents/DECISIONS.md` and `agents/BACKWARDS-COMPATIBILITY.md`.
Then read, for the area:

- its primary spec, its decisions, and the README of each package in it (`Where it sits`, `Does NOT own`);
- its entries in `tasks/DEFERRED.md`: the skipped and needs-decision findings, open questions, and handoffs
  that earlier tasks left undone (`agents/TASKS.md` (§Deferred work));
- its entries in `tasks/BACKLOG.md` and their briefs: work the human already intends to do
  (`agents/TASKS.md` (§Area lookup));
- its git history since the area's last architecture review, or for the whole area if there was none.

From the history, measure:

- which files change together in the same commits;
- where follow-up and fix commits cluster, including commits that carry `Escapes:`;
- which findings recur across audits.

## What to look for

The report opens with the area as the code has it, not as the README says.
Then weigh friction: several conventions for one job, files that always change together across a boundary,
findings that keep coming back, and boundaries a README or decision states but the code does not hold.

## Proposals

Make at most three proposals.
Each one is a draft decision in the `agents/DECISIONS.md` template, followed by its options.

Every proposal compares these options:

- **Do nothing.**
  Always present, and argued seriously: the cost of keeping things as they are, with evidence.
- **Consolidate locally.**
  The smallest change that removes most of the friction.
- **Change the structure.**
  Only if the evidence supports it.

For each option, state:

- the evidence it rests on: measured history, `file:line`, or cited findings;
- the rough cost in commits and files, and the net lines it adds or removes;
- what it puts at risk, and whether it can be undone once released (`agents/BACKWARDS-COMPATIBILITY.md`);
- what it unblocks or deletes.

A proposal whose only basis is taste is not a proposal.
Prefer the option that deletes more than it adds.

## Report

Write the report to `tmp/audits/<slug>-architecture.md`, creating the directory if needed.
`tmp/` is gitignored; the report is ephemeral.
A report whose proposals will not be decided soon can wait as a backlog brief (§After the report).

Structure, in this order:

1. Title, the area, and the reviewed commit hash.
2. Scope read: specs, decisions, packages, deferred and backlog entries, and the history range.
3. The map: the area as it is (§What to look for).
4. The friction found, each with evidence.
5. Proposals, at most three, each with its options.

## After the report

Deliver the report and stop.
Do not change code or write a decision in the review session.

The human decides each proposal.

- Accepted: a decision is written or updated per `agents/DECISIONS.md`, and a task implements it per `agents/TASKS.md`.
- Rejected: the human picks where the rejection is recorded, usually Rejected designs of the area's decision,
  so the next review does not propose it again.

When the human asks to keep the report for later, put it on the backlog (`agents/TASKS.md` (§Backlog)):
move the report to the item's brief path and add its entry.
