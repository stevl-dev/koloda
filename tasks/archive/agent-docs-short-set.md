# A short set of agent guides

Status: done
Guides: agents/TASKS.md, agents/INDEX.md, agents/MARKDOWN.md, agents/DECISIONS.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md
Flow: local

## Intent

Keep in the guides only what an agent cannot work out from the code, and remove the rest.
The specs, decisions, trap comments, and checks stay.
The step-by-step process and the long playbooks shrink.
The guides in `agents/` go from about 203 KB to about 95 KB. The size is a guide, not a target to force.

This is the second of two tasks; `agent-docs-safe-cuts` was the first and has landed.
The material comes from a review of the agent docs on 27 Dec 2026, which is not in the repository,
so this file restates what the work needs.
Drafting checked sizes, the trial commits, and the gate at `5c59bb599`. No test and no app ran.

The human had already decided:

- Agents still ask before they start an app, an e2e suite, or an emulator.
- App checks may wait. The human runs them in bulk.

Why: from 9 Nov to 27 Dec, a median archived task listed 16 guides (about 158 KB),
51 of 72 rules cited in `Review:` lines came from the style, comment, testing, and doc-writing guides,
and the serious December bugs were found by audits and random sync histories, not by a rule in a guide.

Done when the guides are short, `bun run check:docs` and the land gate pass, the trial holds,
and the human has seen its result.

## Scope

In: the guides in `agents/`, `AGENTS.md`, the task gate in `tools/land.ts`, and pointers that the cuts break.
Out:

- `agents/DB.md`, `DEPENDENCIES.md`, `I18N.md`, and `VERIFY.md` (shortened by the first task);
- the specs, the decisions, `PROTOCOL.md`, and `tasks/archive/`;
- letting agents start an app without asking, moving the playbooks into skills, and widening `check:changed`.

### Rules while this task runs

- Follow the guides as they are on `main`, not as this branch has them: `git show origin/main:agents/TASKS.md`.
- A new rule counts only once it has landed.
- `bun run land` runs the branch's own `tools/land.ts`.
  The new gate must accept a train made under the old rules, for this task and for any task open when it lands.
- The change to `AGENTS.md` is the last Plan item, since agents load it from the branch on their own.

### Rule for every cut

Before dropping a rule, ask whether the code, a type, a lint rule, or a test already says it. If none does, keep it.

### Traps

- Drop a playbook step only after reading the test that catches it.
  A short theme playbook once lost the phone's hand-mixed colors, which no test checks.
- `check:changed` tests only the projects that own a changed file.
  A new theme id in `libs/app` passes it, and only CI reports that `libs/ai` and `apps/mobile` lack it.
  A playbook that leans on tests names those suites.
- Comments, workflows, and READMEs point at guide sections.
  `apps/electron-react/src/components/titlebar.tsx:72` points at `ADD-COLOR-THEME.md` §4.
  After a heading goes, search for its name too; do not rely on `check:docs` alone.
- `check:docs` fails when no file in `agents/` names a decision, so a cut index row may need its pointer moved.

## Open questions

- [x] 1. What is the order of priorities for `AGENTS.md`? — never lose or silently change user data (study progress and
  cards above all); the same schedule on every device; specs change with code; no compatibility shims in code,
  while stored data still migrates.
  All four are in `AGENTS.md`, unranked, and `agents/BACKWARDS-COMPATIBILITY.md` folds into it.
- [x] 2. How far does the task process shrink? — keep the `task/<slug>` branch, the `Task:` trailer, the task file,
  `land`, and Outcome.
  The task file holds intent, scope, open questions, decisions, and what a new session needs; no plan or items are
  required, and there is no item template.
  The first commit adds the task file, with no other rule about it. There is no Approve commit and no `ready` status.
  The same agent does the whole task.
- [x] 3. Which work still needs a written plan? — none; a plan is written when the human asks for one.
  Before a schema, sync protocol, or dependency change, or a change the user sees beyond the request,
  the agent says what will change and waits for the human to agree.
  Commits are small and green. How they are split is the agent's choice;
  it serves the work and later review, audit, and analysis, and the human does not approve it.
- [x] 4. Do `Spec:`, `Review:`, and `Change rounds:` stay in Outcome? — yes, all three stay.
- [x] 5. May an agent commit on its own branch without being asked? — yes; landing still waits.
- [x] 6. Is the trial (no app) worth it? — yes, with a third case that adds a color theme, six runs in all.

## Plan

- [x] 1. Shorten the task guide and its gate
  Goal: `agents/TASKS.md` keeps §When a task file is required, landing, §Fix after Archive, §Deferred work, §App checks,
  the §Backlog shapes, and audit findings kept in the task file. The process is as questions 2 to 5 answer.
  About 8 KB, from 24.
  Constraints: The gate (`tools/land.ts:115`) keeps its checks and accepts a train made under the old rules;
  only wording that names a dropped step changes, with `tools/land.test.ts`.
  Done when: `bun run check:docs` passes, and `bun run check:changed`.
  Commit: Shorten the task process
  Depends on: none

- [x] 2. Delete the planning guide
  Goal: `agents/IMPLEMENTATION-PLAN.md` is gone. What still holds (small green commits, open choices go to the human)
  is in `agents/TASKS.md`.
  Constraints: Remove its index row, its pointers, and its entry on this file's `Guides:` line.
  Done when: `bun run check:docs` passes.
  Commit: Delete the planning guide
  Depends on: 1

- [x] 3. Shorten the review guide
  Goal: `agents/REVIEW.md` keeps the noise list, mirror and host desync, and the severity words that `TASKS.md` and the
  archive use. A correctness finding gives the input that breaks it, and a failing test where one can be written.
  Constraints: Drop citing a rule for every comment, the checklist, and style findings.
  `Review:` lines may still name a rule.
  Done when: `bun run check:docs` passes.
  Commit: Make reviews prove their findings
  Depends on: none

- [x] 4. Shorten the audit guide
  Goal: `agents/AUDIT.md` keeps the noise list, the finding words, and where the report goes.
  An audit names the harm it looks for, such as lost progress or two devices that stay different,
  and a correctness finding gives its input and a failing test where possible.
  Constraints: Drop the checklist and style findings. With items 3 and 5, about 11 KB from 25.
  Done when: `bun run check:docs` passes.
  Commit: Aim audits at named harms
  Depends on: none

- [x] 5. Shorten the architecture review guide
  Goal: `agents/ARCHITECTURE-REVIEW.md` keeps its inputs, at most three proposals, and what happens after the report.
  Constraints: Drop the checklist.
  Done when: `bun run check:docs` passes.
  Commit: Shorten the architecture review guide
  Depends on: none

- [x] 6. Shorten ADD-AI-PROVIDER
  Goal: `agents/ADD-AI-PROVIDER.md` (now 17 KB) keeps the steps no check catches, the traps,
  and the choices the human makes.
  Constraints: Drop code samples, key-file tables, and steps that a named test reports.
  Read the test before dropping its step.
  The five playbooks total about 20 KB, from 48.
  Done when: `bun run check:docs` passes.
  Commit: Cut ADD-AI-PROVIDER to what no check catches
  Depends on: none

- [x] 7. Shorten ADD-ASSISTANT-TOOL
  Goal: `agents/ADD-ASSISTANT-TOOL.md` (now 14 KB) keeps the steps no check catches, the traps,
  and the choices the human makes.
  Constraints: Drop code samples, key-file tables, and steps that a named test reports.
  Read the test before dropping its step.
  The five playbooks total about 20 KB, from 48.
  Done when: `bun run check:docs` passes.
  Commit: Cut ADD-ASSISTANT-TOOL to what no check catches
  Depends on: none

- [x] 8. Shorten ADD-COLOR-THEME
  Goal: `agents/ADD-COLOR-THEME.md` (now 9 KB) keeps the steps no check catches, the traps,
  and the choices the human makes.
  Start from §Drafts.
  Fix the §4 pointer in `titlebar.tsx`.
  Constraints: Drop code samples, key-file tables, and steps that a named test reports.
  Read the test before dropping its step.
  The five playbooks total about 20 KB, from 48.
  Done when: `bun run check:docs` passes.
  Commit: Cut ADD-COLOR-THEME to what no check catches
  Depends on: none

- [x] 9. Shorten ADD-HOTKEY
  Goal: `agents/ADD-HOTKEY.md` (now 4 KB) keeps the steps no check catches, the traps,
  and the choices the human makes.
  Constraints: Drop code samples, key-file tables, and steps that a named test reports.
  Read the test before dropping its step.
  The five playbooks total about 20 KB, from 48.
  Done when: `bun run check:docs` passes.
  Commit: Cut ADD-HOTKEY to what no check catches
  Depends on: none

- [x] 10. Shorten ADD-HOST-COMMAND
  Goal: `agents/ADD-HOST-COMMAND.md` (now 3 KB) keeps the steps no check catches, the traps,
  and the choices the human makes.
  Constraints: Drop code samples, key-file tables, and steps that a named test reports.
  Read the test before dropping its step.
  The five playbooks total about 20 KB, from 48.
  Done when: `bun run check:docs` passes.
  Commit: Cut ADD-HOST-COMMAND to what no check catches
  Depends on: none

- [x] 11. Shorten the testing guide
  Goal: `agents/TESTING.md` keeps §The survival question, §One home per behavior, §The TS ↔ Rust twin rule, §Sync crates,
  the commands, the mock-leak trap, and the flaky-test rule of §Write tests for, which `TASKS.md` points at.
  About 9 KB, from 18.
  Constraints: Drop §Banned patterns, §Exemplars, §Coverage, and §Repetition and tables.
  Done when: `bun run check:docs` passes.
  Commit: Shorten the testing guide
  Depends on: none

- [x] 12. Shorten the code style guide
  Goal: `agents/CODE-STYLE.md` keeps §Change Discipline, no re-exports, and what no lint rule enforces.
  Constraints: Drop what lint enforces and long examples.
  Done when: `bun run check:docs` passes.
  Commit: Shorten the code style guide
  Depends on: none

- [x] 13. Shorten the comment guide
  Goal: `agents/CODE-DOCUMENTATION.md` keeps the comment tags with one example each, and the exceptions.
  Add a lint check for untagged comments only if it can tell the exceptions apart without a growing allow-list;
  otherwise leave it to review (about 2,236 tagged line comments and 108 untagged, roughly counted).
  Constraints: With items 12 and 14, about 5 KB from 14.
  Done when: `bun run check:docs` passes.
  Commit: Shorten the comment guide
  Depends on: none

- [x] 14. Trim the layout guide
  Goal: `agents/LAYOUT.md` keeps what the code cannot tell.
  Constraints: Under 1 KB; leave it alone if nothing goes.
  Done when: `bun run check:docs` passes.
  Commit: Trim the layout guide
  Depends on: none

- [x] 15. Shorten the CSS guide
  Goal: `agents/CSS.md` keeps §Adding a new token with its bridge table, §Behavioral utilities, and `tv` with `class`
  and `extend`. About 5 KB, from 11.
  Constraints: Drop the other examples.
  Done when: `bun run check:docs` passes.
  Commit: Shorten the CSS guide
  Depends on: none

- [x] 16. Cut the obvious index rows
  Goal: `agents/INDEX.md` keeps the rows that lead somewhere unexpected.
  Constraints: Drop rows whose file name already says it. Keep every decision named somewhere in `agents/`.
  Done when: `bun run check:docs` passes.
  Commit: Cut the index to unexpected routes
  Depends on: none

- [x] 17. Shorten the assistant map
  Goal: `agents/ASSISTANT-MAP.md` keeps §Do not reintroduce, §Weighed and not taken, and unexpected routes.
  Constraints: `tools/docs.test.ts:389` relies on §Do not reintroduce.
  Done when: `bun run check:docs` passes.
  Commit: Shorten the assistant map
  Depends on: none

- [x] 18. Shorten the Rust guide
  Goal: `agents/RUST.md` keeps §Non-negotiables and unexpected routes.
  Constraints: With items 16 and 17, about 13 KB from 28.
  Done when: `bun run check:docs` passes.
  Commit: Shorten the Rust guide
  Depends on: none

- [x] 19. Shorten the spec guide
  Goal: `agents/FUNCTIONAL-SPECIFICATIONS.md` keeps what a spec is not, and one home per rule.
  Constraints: Drop what `check:docs` enforces and the checklist.
  Done when: `bun run check:docs` passes.
  Commit: Shorten the spec guide
  Depends on: none

- [x] 20. Shorten the Markdown guide
  Goal: `agents/MARKDOWN.md` keeps one sentence per line and what no check enforces.
  Constraints: Drop what `check:docs` enforces.
  Done when: `bun run check:docs` passes.
  Commit: Shorten the Markdown guide
  Depends on: none

- [x] 21. Shorten the decision guide
  Goal: `agents/DECISIONS.md` keeps what belongs in a decision, and the template.
  Constraints: Drop the checklist. With items 19 and 20, about 6.5 KB from 15.
  Done when: `bun run check:docs` passes.
  Commit: Shorten the decision guide
  Depends on: none

- [x] 22. Rewrite AGENTS.md
  Goal: `AGENTS.md` states what matters in order (question 1), how to find guides, how to work, how to know it works,
  and how to land. Start from §Drafts.
  `agents/BACKWARDS-COMPATIBILITY.md` is deleted, with its index row and pointers; what still holds is here.
  Constraints: Last item. Every rule of both files is kept or named in the commit body as dropped.
  Done when: `bun run check:docs` passes.
  Commit: Lead AGENTS.md with what matters
  Depends on: 1 to 21

## Trial

After the last item and before self-review.
Give the same past work to a fresh agent twice: once with the docs on `main`, once with the branch's.

| Task | Parent commit |
| --- | --- |
| `card-svg-images` | `776f948225de66f42aaf8fd98e2fbffa8a59327b` |
| `sync-data-loss-fixes` | `7e9b8646cf26a9848655553dc56195ab25508200` |
| Add a color theme | `5c59bb599` |

The theme case has no landed answer: the themes were added before the current layout.
Ask both runs for the same new light and dark pair, with the palette given in the prompt.
Compare them by the tests of `libs/app`, `libs/ai`, and `apps/mobile`, and by what no test catches
(§Drafts, `agents/ADD-COLOR-THEME.md`), each item checked against the code first.

- Work where the answer is absent: in an empty folder, `git init`,
  `git fetch --depth 1 <path to the clone> <parent hash>`, and check out `FETCH_HEAD`.
  For the second run, copy the branch's `AGENTS.md` and `agents/` over it.
- The prompt is the archived task's Intent and the problems its Scope lists.
  Leave out decisions, answers, any trial section, and the plan.
- No run lands, pushes, or starts an app.
- Tell every run that approval is given for any change it would otherwise ask about.
- Compare with what landed: behavior missed, layers or specs forgotten, tests that would not catch the bug, tokens,
  and time. The landed tests show the cases to look for; names may differ.
- If the short set misses something the long one caught, put that rule back.

Three cases catch a bad cut, not a small difference.
Put the result in Outcome, and show it to the human before asking to land.

## Drafts

Starting points. Change them where the code or the human disagrees.

`AGENTS.md`:

```markdown
# Koloda

A local-first flashcard app. Desktop and phone are the products, the web app is a demo.

## Always

- Never lose or silently change user data, on any device; study progress and cards above all.
- Every device computes the same schedule. TypeScript and Rust mirror each other on purpose; change both sides.
- The specs in `docs/specs/` say what the product does. Code and spec change in the same commit.
- This is a pre-release: no compatibility shims in code. Change every caller and delete the old code.
  Stored user data still migrates (`agents/DB.md`), and wiping it needs the human's explicit ask.
  Ask before removing a whole library or a major state machine.

## Finding your way

`agents/INDEX.md` lists the guides that hold what the code can't tell you. Read what helps.
Read `docs/decisions/` before changing structure, and search `WHY:` and `INVARIANT:` near the code you touch.
Library behavior: trust the installed version, not memory. A dependency change follows `agents/DEPENDENCIES.md`.

## Working

- On a `task/*` branch, read `tasks/live/<slug>.md` and `agents/TASKS.md` first.
- Small, clear work: do it. Agree the approach first when it changes the schema, the sync protocol, a dependency,
  or what the user sees beyond the request.
- Fix a bug by first making it fail in a test, at the lowest level that shows it.
- Keep the diff to the task. Report other problems you find instead of fixing them.

## Knowing it works

- `bun run check:changed` passes. Ignore a failure in a project you didn't touch, but name it.
- Never start an app, an e2e suite, or an emulator without the human's approval in this session.
- Add each check that needs a running app to `tasks/CHECKS.md`, under its device (`agents/VERIFY.md`).
  The human clears that list in bulk, so a task can land with its checks on it.
- Report what you ran and what is still unchecked.

## Landing

- Commit on your branch as you go. Land only when asked, only with `bun run land`; no pull requests.
  If `land` stops on a failed check, report it and wait.
- Outside a task branch, commit and push only when asked.
- Commit subjects are one short line.
  A commit that fixes a bug already on `main` names its source: `Escapes: <commit>`.
- Lasting rules go in the repository, not in personal memory. `tmp/` is scratch; never cite it.
```

`agents/ADD-COLOR-THEME.md`:

```markdown
# Adding a Color Theme

Ask for the palette source if none was given. Themes usually come as a light and dark pair, each with its own id.

Copy the closest file in `libs/ui/src/lib/styles/themes/` and import it in `global.css`.
Add the id to `LIGHT_THEMES` or `DARK_THEMES` in `libs/app/src/lib/settings-interface.ts`, then run the tests of
`libs/app`, `libs/ai`, and `apps/mobile`. They name each other place that needs it: Rust, `theme-boot.js`, the
assistant's lists, the phone's palette, and the syntax colors.
(`check:changed` alone skips a package you haven't touched yet.)

What no test catches:

- The theme's name in `docs/specs/INTERFACE-SETTINGS.md` (§Light Themes, §Dark Themes); then run `bun run gen:help`.
- The `@import` in `global.css`. Without it the theme falls back to the default.
- Selected switches, checkboxes, and lesson-type fills: set them in the theme with `oklch(from …)`.
  Light themes usually lighten the accent, dark themes darken it.

Traps:

- Shared borders, inputs, and hovers belong in `scheme-*.css`, not in a theme.
- Only the default themes match a bare `:root`; a new theme uses its `data-*-theme` selector.
- Titlebar colors must be hex, because Electron cannot read `oklch` or `color-mix`.
  The symbol color is `--color-mono-1`.
- The phone's `background`, `codeBackground`, and `border` are mixed by hand, as the scheme file mixes them.
- On the phone, a light theme's `danger` is `--color-red-2`; `--color-red` is too pale for small text.

Done when `check:changed` passes and `tasks/CHECKS.md` lists the theme in Settings, a lesson, and a code block.
```

## Outcome

The guides and `AGENTS.md` went from about 203 KB to 84 KB.
Only guides, comments, and tooling changed, and no app, e2e suite, or emulator ran.

- `AGENTS.md` leads with the priorities of question 1, and `agents/BACKWARDS-COMPATIBILITY.md` is folded into it.
- `agents/IMPLEMENTATION-PLAN.md` is gone.
  A task needs no plan, approval commit, or `ready` status, and an agent commits on its own task branch unasked
  (questions 2, 3, and 5).
- The playbooks and area guides keep what no check catches, the traps, and the choices the human makes.
- The cuts went deeper than planned: 84 KB against about 95, and the five playbooks 10 KB against about 20.
- `tools/land.ts` accepts trains made under the old rules; only its messages changed.

Checks: `bun run check:changed` passed on `f2a60dbee`; after it, only files under `tasks/` changed.

### Trial

One run each way; times and tokens are per agent.

| Case | Old docs | New docs | Result |
| --- | --- | --- | --- |
| SVG card images | 275k, 27 min | 256k, 26 min | New kept SVG off the image route, as landed; old did not |
| Sync data loss | 329k, 25 min | 333k, 33 min | Same design in both |
| Color theme | 127k, 16 min | 121k, 11 min | Both reached every required place |

No case showed a rule lost by the cuts, so none was put back.
Both sync runs published repairs after catch-up, which the original task had tried and rejected.

Limits: results are the agents' own reports and a look at their diffs; the landed tests were not run against them.
The old-docs runs read the guides of their parent commit.
Spawned agents could see this session's project instructions, and were told to ignore them.
No theme, hotkey, or provider case had a landed answer to compare with.

### Review before landing

The review compared each guide with its version on `main`. It found four Blocking problems, all fixed on this branch:

- The sync capture rule was gone, and no test catches a new product write that skips it (§Rule for every cut).
  It is back in `agents/RUST.md` and `agents/REVIEW.md`.
- `agents/ADD-AI-PROVIDER.md` said that nothing fails for a provider added only in TypeScript; `tsc -b` does (item 6).
  The playbook now names the Rust pin and the effort tests, which nothing catches.
- `agents/TESTING.md` had lost when a change needs a test and when to delete one, which item 11 did not list.
- Comments, a guide, and a decision still pointed at cut steps, where `check:docs` cannot see it (§Traps).

It also fixed six nits.
The trial could not show the first two, since no case added a product write or a provider.

Spec: none — only agent guides, code comments, and tooling changed
Review: blocking 4 (§Rule for every cut: the sync capture rule was gone; item 6 Constraints: the provider playbook said that nothing fails for a TypeScript-only provider; item 11 Goal: the testing guide had lost when a change needs a test; §Traps: comments, a guide, and a decision pointed at cut steps), nit 6; all fixed
Change rounds: 1
