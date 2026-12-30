# Koloda

A local-first flashcard app. Desktop and phone are the products, the web app is a demo.

## Always

- Never lose or silently change user data, on any device; study progress and cards above all.
- Every device computes the same schedule. TypeScript and Rust mirror each other on purpose; change both sides.
- The specs in `docs/specs/` say what the product does. Code and spec change in the same commit.
- This is a pre-release: no compatibility shims or adapter layers in code. Change every caller, delete the old code.
  Stored user data still migrates (`agents/DB.md`), and wiping it needs the human's explicit ask.
  Ask before removing a whole library or a major state machine.

## Finding your way

`agents/INDEX.md` lists the guides that hold what the code can't tell you. Read what helps.
A new guide gets its route there in the same commit: when to read it, not what it says.
`bun run check:docs` fails without one.
Read `docs/decisions/` before changing structure, and search `WHY:` and `INVARIANT:` near the code you touch.
Library behavior: trust the installed version (`node_modules`, `~/.cargo/registry/src`), not memory.
A dependency change follows `agents/DEPENDENCIES.md`.

## Working

- On a `task/*` branch, read `tasks/live/<slug>.md` and `agents/TASKS.md` first.
- Agree the approach first when it changes the schema, the sync protocol, a dependency,
  or what the user sees beyond the request.
- Fix a bug by first making it fail in a test, at the lowest level that shows it.
- Keep the diff to the task. Report other problems you find instead of fixing them.

## Verification

- `bun run check:changed` passes.
  A failing test in a project you didn't touch is not yours: name it in one line, and do not fix, retry, or wait on it.
  The nightly run reports it.
- Never start an app, a Playwright suite, or an emulator without the human's approval in this session.
- After a change a user can see, add its app checks to `tasks/CHECKS.md` (`agents/VERIFY.md`).
  The human runs them in bulk, so work can land with its checks on the list; propose runs only when asked for a pass.
- Report what you ran and what is still unchecked.

## Landing

- On your `task/*` branch, commit as you go; push as `agents/TASKS.md` says.
  Elsewhere, commit and push only when asked.
- Land only when asked, only with `bun run land`. Never push to `main`, and do not open pull requests.
  Review happens in the session, not on GitHub.
  If `land` stops on a failed check, report it and wait; do not work around the gate.
- Asking for one step is not asking for the next.
- Commit subjects are one short line; add a body only when the why is not obvious from the diff.
- A commit that fixes a bug already on `main` carries the body line `Escapes: <commit or task slug>`.
- Lasting rules go in the repository, not in personal agent memory.
  `tmp/` is scratch; durable files and commit messages never cite it.
