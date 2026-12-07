# Statistics parity with Anki

The Statistics page has activity, retention, forecast, collection, and time sections (`docs/specs/STATISTICS.md`).
Anki shows more.
Everything below comes from columns already stored on `cards` and `reviews`, so there is no data change.

## Missing figures

- **Distributions** over the cards in review: interval (`scheduled_days`), stability, difficulty, and retrievability.
  Retrievability is computed per card from its memory state and `last_reviewed_at`, with its preset's FSRS weights.
- **Young and mature retention**: true retention split by the card's maturity, as the collection section splits counts.
- **Answer buttons by state**: the grade counts split by the card's state before the grade (learning, review,
  relearning).
  The retention section has the grade counts overall.
- **Hourly breakdown**: reviews and retention by hour of the day.
- **Cards added**: new cards per learning day over the period, from `cards.created_at`.
- **Longer forecast**: today the forecast covers the next 30 learning days.
  Longer spans, and the overdue backlog.

## Where the work is

- Both read paths: `crates/koloda/src/repo/statistics.rs` and `libs/db-sqlite/src/lib/statistics.ts`.
- The page: `libs/srs-react/src/lib/statistics/`.
- `docs/specs/STATISTICS.md`.

## Open questions

- Which figures follow the deck filter and the period, and which do not, as the forecast and the collection do not.
- Retrievability uses each card's own deck preset; with All decks, that mixes presets in one chart.
- Whether the assistant reads the new figures too (`docs/specs/ASSISTANT-DATA-ACCESS.md` §Resources).
- Statistics on the phone are a separate item: the mobile app has no Statistics page yet.
