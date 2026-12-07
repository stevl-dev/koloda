# Cards table scheduling columns

The cards table shows content, state, and due time, plus hidden creation and update times
(`docs/specs/CARDS.md` §Table View).
Anki's browser can also sort by interval, ease, lapses, and review count.
This is the way to find problem cards: many lapses, high difficulty, or slow answers.

## Shape

New columns, hidden at first like the time columns, each sortable:

- lapses
- review count
- difficulty
- interval (the days until the due time the last grade set)
- total time spent on the card's reviews, and the average per review

The first four are already on each card row the table loads.
Time spent is summed from the card's reviews, so the deck's cards read needs that aggregate,
or a second read by card, on both repos.
No data change.

## Open questions

- Whether stability and retrievability are worth columns too, or only add noise.
- What an untouched card shows: a dash, and where it sorts.
- Whether filters follow, such as "lapses at least N".
- Whether the phone's card list gets a sort too.
