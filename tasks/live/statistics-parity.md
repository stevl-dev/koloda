# Statistics parity with Anki

Status: draft
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/CSS.md, agents/I18N.md, agents/RUST.md, agents/VERIFY.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, docs/specs/STATISTICS.md, docs/specs/ASSISTANT-DATA-ACCESS.md, crates/koloda-host/README.md, libs/native-host/README.md
Flow: local

## Intent

The Statistics page shows the figures Anki users judge their progress by and the page lacks today.
Today it has activity, retention, forecast, collection, and time sections (`docs/specs/STATISTICS.md`).

Everything comes from columns already stored on `cards` and `reviews`: no schema change, no new synced kind,
no new setting.

Done when, on desktop and in the web demo, the page also shows:

- distributions over the cards in review: interval, stability, difficulty, and retrievability;
- true retention split into young and mature;
- the grade counts split by the card's state before the grade;
- reviews and retention by hour of the day;
- cards added per learning day;
- a forecast longer than 30 days, and the overdue backlog;

and `docs/specs/STATISTICS.md` describes them.

Provenance: the backlog brief `tasks/backlog/statistics-parity.md`, read at `main` `3fd598cb`.

## Scope

In:

- **Distributions** over the cards in review: interval (`cards.scheduled_days`), stability, difficulty,
  and retrievability.
  Retrievability is computed per card from its memory state and `last_reviewed_at`, with its preset's FSRS weights.
- **Young and mature retention**: true retention split by the card's maturity, as the collection section splits counts.
- **Answer buttons by state**: the grade counts split by the card's state before the grade.
  The retention section shows the grade counts overall today.
- **Hourly breakdown**: reviews and retention by hour of the day.
- **Cards added**: new cards per learning day over the period, from `cards.created_at`.
- **Longer forecast**: today the forecast covers the next 30 learning days.
  Longer spans, and the overdue backlog.
- Both read paths: `crates/koloda/src/repo/statistics.rs` (desktop, and the phone's assistant through the façade)
  and `libs/db-sqlite/src/lib/statistics.ts` (web), with the domain twins `crates/koloda/src/domain/statistics.rs`
  and `libs/srs/src/lib/statistics.ts`.
- The page: `libs/srs-react/src/lib/statistics/`.
- `docs/specs/STATISTICS.md`.

Out:

- A Statistics page on the phone; that is the backlog item `mobile-statistics`.
- Any schema change or new stored column.

## Open questions

- [ ] 1. Which figures follow the deck filter and the period, and which do not, as the forecast and the collection do not? — open
- [ ] 2. Retrievability uses each card's own deck preset; with All decks, that mixes presets in one chart. Which weights apply? — open
- [ ] 3. Where are the distributions computed: in TS from per-card rows, or binned on both hosts? — open
- [ ] 4. Does the assistant read the new figures too (`docs/specs/ASSISTANT-DATA-ACCESS.md` §Resources)? — open

## Plan

To be written.

## Outcome

