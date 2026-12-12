# Reschedule due dates on applying optimized weights

Status: draft
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/I18N.md, agents/RUST.md, agents/VERIFY.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/DECISIONS.md, agents/MARKDOWN.md, docs/decisions/FSRS-OPTIMIZER.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/HOST-COMMANDS.md, docs/decisions/CACHE-REFRESH.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, docs/specs/ALGORITHMS.md, crates/koloda-host/README.md, crates/koloda/src/repo/sync/README.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md
Flow: local

## Intent

When the user applies optimized weights, they can choose to reschedule due dates with the new weights.
Today new weights take effect only at each card's next grade, which can be months away for a mature card.
Anki offers "reschedule cards on change" when FSRS parameters change.

Today, at `main` `1e1cb22c`:

- `apply_algorithm_optimization` (`crates/koloda/src/repo/algorithms.rs:276`) writes the weights and a revision,
  then replays each card's reviews (`replay_card_memories`, `crates/koloda/src/domain/optimizer.rs:165`)
  and updates only `stability`, `stability_fast`, and `difficulty` on `cards`.
  Each changed card is captured as a `CardScheduling` sync payload, in the same transaction as the weights.
- `due_at`, `scheduled_days`, and the rest of the schedule stay as the TypeScript scheduler set them.
- `docs/specs/ALGORITHMS.md` (§Optimization) says so:
  "Due times, intervals, and the other scheduling numbers stay as they are, until each card's next grade."
- `docs/decisions/FSRS-OPTIMIZER.md` keeps scheduling in TypeScript (`@koloda/srs` over ts-fsrs).
  Rust writes only card memory, and a test pair pins the replay to what ts-fsrs stores
  (`replayed_memory_matches_what_the_scheduler_stores` and its TS twin).
- The apply UI is `libs/srs-react/src/lib/algorithms/optimize-algorithm.tsx` on desktop
  and `apps/mobile/src/components/optimize-preset.tsx` on the phone; the web app offers no optimization.

Done when (to be settled with the open questions):

- applying new weights offers a choice: keep due dates (today's behavior) or reschedule them;
- rescheduling sets each review-state card's due time from its recomputed memory and the preset's desired retention,
  counted from its last review, capped by the preset's maximum interval and with its fuzz;
- learning and relearning cards keep their steps;
- the new due times reach other devices like a grade's, with no schema change
  (the `CardScheduling` field group already carries them);
- `docs/specs/ALGORITHMS.md` (§Optimization) and `docs/decisions/FSRS-OPTIMIZER.md` say all of the above.

Provenance: the backlog brief `tasks/backlog/reschedule-on-apply.md`, read at `main` `1e1cb22c`.

## Scope

In:

- The reschedule computation, in Rust or TypeScript per question 1, pinned to what ts-fsrs would give.
- The apply flow on desktop and on the phone: the choice, and the write of the new schedule.
- The host command or IPC change the choice needs, with regenerated TS types.
- `docs/specs/ALGORITHMS.md`, `docs/decisions/FSRS-OPTIMIZER.md`, and the regenerated help corpus.

Out:

- New, learning, and relearning cards.
- Changing review rows; rescheduling writes cards only.
- A schema change.
- The web app, which offers no optimization.
- Setting due dates by hand (backlog `card-set-due-date`), and workload estimates (backlog `fsrs-workload-estimate`).

## Open questions

- [ ] 1. Where are the new intervals computed? — open
  - Rust, in the apply transaction, with a test pair pinning them to ts-fsrs as the memory replay is pinned.
    Weights, memory, and due dates publish in one commit.
  - TypeScript, in a second write after the apply.
    Devices may then see new memory beside old due dates between the two writes.
  - Either way `docs/decisions/FSRS-OPTIMIZER.md` changes: today Rust never schedules.
- [ ] 2. Does changing desired retention by hand in the editor offer the same reschedule, as Anki does? — open
- [ ] 3. A card whose new due time is already past becomes due at once.
  A large apply can flood today's reviews: spread the overdue cards over days, or warn with a count first? — open
- [ ] 4. Is the reschedule shown in a card's review history, since no review explains its new due time? — open
- [ ] 5. Thousands of `CardScheduling` writes in one apply: does the sync outbox handle them in one commit,
  or does it need batching? — open
- [ ] 6. Which is the default choice, and is it asked on every apply or remembered? — open
- [ ] 7. A card whose history the app does not hold from its first grade keeps its memory on apply.
  Is it rescheduled from its stored memory, or left as it is? — open
