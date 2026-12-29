# Code Documentation Guide for AI Agents

Document traps beside the code: what another agent would "fix" and break.
Do not comment what the code does, and do not write JSDoc that narrates an API.

## Strict Commenting Rules

An inline comment carries one of these tags, or matches an exception below.

- `// WHY:` — the code looks weird, redundant, or backwards.
  `// WHY: the SDK's for-await loop can swallow the API error; prefer the onError payload.`
- `// INVARIANT:` — a state rule or boundary that must not change.
  `// INVARIANT: canceling a run still persists the partial content.`
- `// WORKAROUND:` — a library bug or missing feature.
  `// WORKAROUND: elementStream can finish empty although result.text has the cards.`

### Exceptions

- **Complex logic**: untagged comments on the steps of a hard algorithm, such as a regex.
- **Orientation**: short module rustdoc or a rare type doc that states ownership, mappings, or do-not-interpret rules,
  such as `/// FSRS state ints stored in SQLite (mirror ts-fsrs State).`
  Not API narration, not layer essays, not a copy of the README.
- **Test steps**: labels of setup, action, and assertion in tests and e2e specs. No separator banners.
- **`// SAFETY:`**: directly above every Rust `unsafe` block, and nowhere else.

## Comments vs. decisions

A tagged comment is the home for a local trap.
A file under `docs/decisions/` is current law when the ruling spans two or more layers.
Use one only when no single comment or README can be the home.
A comment in `provider-catalog.ts` will not be seen by an agent editing `domain/ai.rs`.
Rules for creating, updating, and deleting those files: `agents/DECISIONS.md`.
Load `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md` when a change touches both the TS domain and `koloda`.
