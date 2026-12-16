# Verification Guide for AI Agents

This guide defines how an agent proves a change.
Machine checks stay on unit and integration tests.
For user-facing behavior, the agent proposes the checks it can run and asks before starting any.
The human verifies the rest from a short brief the agent writes.

Playwright suites (`apps/web-e2e`, `apps/electron-e2e`) launch apps, so they need approval (§Launches need approval).
The web suite also runs on the GitHub Pages deploy, before the build is published.
It also runs every night on `main` (`.github/workflows/nightly.yml`), which reports a red run the next morning.

Neither suite runs in the CI `checks` job that gates `main`.
That is intentional.
The deployed web app is the only public surface, and the suites are too heavy to run on every push.
Do not add them to `checks`, `bun run check:push`, or `bun run check:changed`.

An approved suite run can prove a verify path, but no task requires one (§Suite runs).

## Split of ownership

| Layer | Who runs it | Home |
| --- | --- | --- |
| Domain, twin rules, persistence, async coordination | Agent | `agents/TESTING.md` |
| User-visible flows a command can drive | Agent, after approval | §Propose agent checks |
| User-visible flows that need a person's judgment | Human | §Verify block |

## Suite runs

While the project is early, no task waits on an e2e suite run.
Making both suites green before Archive slowed tasks down too much.
Neither Archive nor the landing gate asks for a run.

- An item that adds or edits e2e cases is done when the specs typecheck.
  A typecheck proves the specs compile, not that they pass.
- A red suite can sit on `main` until the human runs it and chooses when to fix it.
- The web suite still gates the GitHub Pages deploy (`docs/decisions/APP-ROLES.md`).
  A red web suite holds the demo at its last published build.
- Bring back a recorded suite run per task when the desktop app ships to users.

## Launches need approval

A launch is any command that starts an app, a dev server, a Playwright run, or an emulator.
Never run one without the human's approval for that command in this session.

These commands launch:

- `nx run @koloda/web:serve`, `nx run @koloda/electron:serve`, `nx run @koloda/electron-react:serve`,
  `nx run @koloda/design-system:serve`, or any other long-lived app process.
- `nx run @koloda/mobile:start` (Metro), `nx run @koloda/mobile:android`, or `emulator -avd koloda`.
- `nx run @koloda/mobile:ios`, `nx run @koloda/mobile:ios-release`, or booting an iOS simulator.
- A command that includes a Playwright suite:
  - `nx run web-e2e:e2e`, `nx run electron-e2e:e2e`, `nx run @koloda/electron:test:e2e`, or a filtered Playwright spec.
  - `nx run @koloda/web:test` or `nx run web-e2e:test`, which run the web suite.
  - `nx run @koloda/electron:test` without `-c unit`, which also runs the desktop suite.
  - `bun run check:web-all`, or `nx run-many` or `nx affected` over `test` without a lib filter.
- A Playwright script of the agent's own, even a headless one.

## Agents must not

- Claim the UI works because unit tests passed.
- Ask the human to "test the assistant" or "check settings" without concrete paths.

## Agents must

1. Run `bun run check:changed`, or the scoped commands from `agents/TESTING.md` (§Running) for the packages touched.
2. When the change alters user-visible behavior, write its verify paths (§How to write each path).
3. Propose the agent-checkable ones and ask once (§Propose agent checks).
4. Run what the human approves and report each result.
   Declined paths go to the human's list.
5. End the session, or the Plan item, with a **Verify** block.
6. When the change is pure wiring, barrel exports, or non-UI internals, do not invent clicks.
   Write `Manual verify: none — <one-line why>`.

## Propose agent checks

A path is agent-checkable when a command can reach the same UI state and observe the same result:

- An e2e spec that covers the path, run filtered to that spec.
- A Playwright script in `tmp/`, run against the human's dev server.
- The Android emulator, driven through `adb`, for `apps/mobile` changes.

Look and feel, motion, color, frame rate, and a real phone stay with the human.

For each check, give the command, what it launches, whether a window appears, and the paths it covers.

## Verify block

Put it in the task close-out, the Plan item notes, or the message that hands work back to the human.
Keep it short: usually 3–7 paths, never a tour of the product.
Drop a line that has nothing to list.

```markdown
## Verify
- Agent checks: `<command>` — <launches what, window or headless> → <paths>; <pass | fail | needs approval>
- Manual verify:
  - Host: web (add desktop only if this diff touched Electron, IPC, or desktop persistence)
  - Paths:
    - <route or entry> → <action> → <what you should see>
    - <one negative or cancel path when the change adds a guard>
  - Skip if: <when a listed path does not apply after this diff>
```

### How to write each path

- Start from a reachable UI state (named route, deck, conversation), not from an internal function.
- Name the action the human takes (click, key, submit), not the store method.
- Name the observable result (copy, list row, disabled control, restored messages).
- Prefer paths that would fail if the bug were real.
- Cite the owning spec section when it helps disambiguate (`docs/specs/….md` (§…)).

### Hosts

- Default to **web only**.
- Add a **desktop** path only when the diff touched desktop code.
  That is `apps/electron`, `apps/electron-react`, desktop IPC, or desktop-owned persistence.
- Add a **mobile** path only when the diff touched `apps/mobile`; pick from `apps/mobile/README.md` (§Device checks).
- Do not duplicate the same path on both hosts for parity unless the change is host-specific.

## When VERIFY is in the prompt

Include this file when:

- The task's Intent or Done when is user-visible, or
- The Plan item's Done when includes manual steps, or
- The change is to `apps/mobile`, or
- The human asked how to verify the change.

Do not include it for pure domain or schema work that has no UI surface.
`agents/TESTING.md` is enough there.

## Relationship to other guides

- `agents/TESTING.md` — what automated tests to write and which commands to run.
- `agents/TASKS.md` — Plan `Done when` may point at test commands and at this Verify block.
- `apps/web-e2e/README.md`, `apps/electron-e2e/README.md` — how to run Playwright.
  The web README also covers how the deploy runs its suite.

## Checklist

- [ ] No launch ran without approval
- [ ] Scoped unit/integration commands run for touched packages
- [ ] User-visible change → Verify block with concrete paths, or an explicit none
- [ ] Agent checks proposed before any ran; proven paths left off the human's list
- [ ] Paths are actions and observables, not module names
- [ ] Desktop or mobile listed only when the diff needs it
