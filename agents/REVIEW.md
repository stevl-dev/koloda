# Review Guide for AI Agents

How to review a diff; `agents/AUDIT.md` covers judging code as it stands.
Also read `agents/CODE-DOCUMENTATION.md`, the guides `agents/INDEX.md` (§Reviewing) routes,
and the specs and decisions the change touches.

## Scope

Comment only on changed lines and their immediate neighbors.
A problem in code the diff does not touch is at most one line under Out of scope.

## Prove the finding

A correctness finding gives the input that breaks it, and a failing test where one can be written.
Do not raise style findings or opinions you cannot show doing harm.

Lead each finding with its tier and `file:line`, then the problem and the fix.

## Severity tiers

Use exactly these three.

- **Blocking** — wrong, or breaks a project invariant: a correctness error, behavior against a spec,
  a layer boundary ("Does NOT own" in a README, "Do not reintroduce" in `agents/ASSISTANT-MAP.md`),
  a missing spec or decision update, a missing trap comment, or desync between mirrors, hosts, or devices.
- **Nit** — optional; never re-raised as Blocking.
- **Out of scope** — a heads-up about something outside the diff.

## Mirror, host, and device desync

- TypeScript and Rust must agree: provider enum, theme ids, schema, and every field both sides read
  (`docs/decisions/TS-RUST-DOMAIN-MIRRORING.md`).
- Web SQLite and the native hosts must agree on columns and behavior.
- A product write in `crates/koloda` opens `Capture::begin` in its transaction, or sync never sends the change
  (`crates/koloda/src/repo/sync/README.md` (§Sync capture)).

## Project-specific noise: do not raise

- JSDoc for ordinary APIs. Module and type orientation docs are allowed.
- A missing deprecation shim, adapter layer, compatibility wrapper, optional parameter, or future-proofing branch.
  One that the diff adds is a finding (`AGENTS.md` (§Always)).
- Collapsing the TS ↔ Rust duplication or unifying the two persistence owners.
- FSRS staying TypeScript-side.
- Provider HTTP calls living in `libs/ai` instead of the store.
- `Select.Root = SelectRoot` assignment as a re-export; it is the compound component exception.
- i18n for theme labels; they are plain strings in the theme registries.
- A "cleaner" shape that contradicts a spec. If code and spec disagree, raise that as Blocking and stop.
- A new spec, sibling specs, or an "Edge Cases" section, and a pointer (`FILE.md (§Section)`) as missing detail.
- That adjacent code the task did not touch could be renamed or reformatted.
- Running Playwright suites in CI `checks` or the push gate (`agents/VERIFY.md`).
- A product-only feature, or a demo gap such as missing export or backup (`docs/decisions/APP-ROLES.md`).
