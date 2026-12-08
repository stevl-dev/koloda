# Young and mature retention

The Statistics retention section shows one true retention for all reviews of cards in review state.
Anki also shows it split into young and mature.
`statistics-parity` left the split out, to come with a configurable maturity option.

## Today

- Mature is fixed at 21 days: `MATURE_INTERVAL_DAYS` in `libs/srs/src/lib/statistics.ts`
  and `crates/koloda/src/domain/statistics.rs`.
- The collection section already splits review cards into young and mature by `cards.scheduled_days`.
- `docs/specs/STATISTICS.md` (§Core model) defines young and mature for cards, not for reviews.

## Proposed maturity of a review

A review counts as mature when the interval the card was on at the grade was at least the threshold.
That interval is the `scheduled_days` of the card's previous review, ignored reviews included,
since they set the card's schedule too.
A card's first review is young.
This follows Anki, which splits by the interval before the answer.
Both reads can take it with `LAG(scheduled_days)` over the card's reviews, ordered by `created_at, id`,
before ignored reviews are dropped.
No schema change is needed.

## Open questions

- Where the threshold lives: a learning setting, a preset field, or a control on the Statistics page.
- Whether the collection section's young and mature counts follow the same threshold.
- Whether the assistant's statistics summary reads the split.
