# Backlog

Ideas and artifacts for work that will not be addressed right away.
Each entry names one item: the work in a sentence, its area, and why it is wanted.
An item may have a brief, the material that describes it before it is triaged into a task.

Work does not have to pass through here.
Work that starts now is scheduled directly, or done as a small fix.

This is one flat list in the human's order, sooner at the top.
No position is a promise.
An entry leaves when a task is scheduled from it, or when the human drops it.

`agents/TASKS.md` (§Backlog) holds the rules for the entry shape, briefs, and for adding, reading, and removing entries.

## Items

- `card-variants`: Let one note make several cards, one per template layout, starting with reverse cards.
  Area: `libs/srs`, `libs/srs-react`, `libs/db-sqlite`, `crates/koloda`, `crates/koloda-sync-proto`, `apps/mobile`
  Why: Reverse cards and cloze need one record to make several studied items, and Anki import maps notes onto it.
  Brief: `tasks/backlog/card-variants.md`

- `cloze-cards`: Add cloze deletions as a variant kind, one card per cloze number.
  Area: `libs/srs`, `libs/srs-react`, `crates/koloda`, `apps/mobile`
  Why: Cloze is the most common note type in large shared Anki decks.
  Brief: `tasks/backlog/cloze-cards.md`

- `nested-decks`: Let decks nest under a parent deck, and study, browse, and count a subtree.
  Area: `libs/srs`, `libs/srs-react`, `libs/db-sqlite`, `crates/koloda`, `crates/koloda-sync-proto`, `apps/mobile`
  Why: Anki users and shared decks organize by deck trees, and import keeps an Anki deck's place in its tree.
  Brief: `tasks/backlog/nested-decks.md`

- `deck-description`: Give decks a description field, separate from the user's deck notes.
  Area: `libs/srs`, `libs/srs-react`, `libs/db-sqlite`, `crates/koloda`, `crates/koloda-sync-proto`, `apps/mobile`
  Why: Shared decks carry a description from their author, and import has nowhere to put it.
  Brief: `tasks/backlog/deck-description.md`

- `card-suspend`: Suspend and unsuspend cards, keeping them out of lessons without losing their history.
  Area: `libs/srs`, `libs/srs-react`, `libs/db-sqlite`, `crates/koloda`, `crates/koloda-sync-proto`, `apps/mobile`
  Why: Deleting or resetting is the only way to drop a card from reviews, and Anki decks arrive with suspended cards.
  Brief: `tasks/backlog/card-suspend.md`

- `card-tags`: Add tags to notes, with table filters and tag-scoped lessons.
  Area: `libs/srs`, `libs/srs-react`, `libs/db-sqlite`, `crates/koloda`, `crates/koloda-sync-proto`, `apps/mobile`
  Why: Anki users organize and study by tag, and import needs a place for tags, flags, and its own problem markers.
  Brief: `tasks/backlog/card-tags.md`

- `card-math`: Render math in card markdown with KaTeX, offline, on every platform.
  Area: `libs/srs`, `libs/srs-react`, `apps/mobile`
  Why: Math-heavy decks are unreadable without it, and Anki decks use MathJax.
  Brief: `tasks/backlog/card-math.md`

- `card-svg-images`: Accept SVG as a card image format.
  Area: `crates/koloda`, `crates/koloda-sync-proto`, `crates/koloda-server`, `libs/srs`, `apps/electron`, `apps/mobile`
  Why: Chemistry and diagram decks use SVG, and both platforms already draw it safely as an image.
  Brief: `tasks/backlog/card-svg-images.md`

- `card-images-in-files`: Store every card image in the media folder, and raise the image and audio caps to 100 MiB.
  Area: `crates/koloda`, `crates/koloda-sync`, `crates/koloda-sync-proto`, `crates/koloda-server`, `libs/srs-react`, `apps/mobile`
  Why: Anki syncs media up to 100 MiB, and a 5 MiB image cap would drop images from imported decks.
  Brief: `tasks/backlog/card-images-in-files.md`

- `card-audio-formats`: Accept FLAC, raw AAC, and audio-only WebM as card audio.
  Area: `crates/koloda`, `crates/koloda-sync-proto`, `libs/srs`, `apps/mobile`
  Why: Anki decks carry these formats, and both platforms can play them without conversion.
  Brief: `tasks/backlog/card-audio-formats.md`

- `mobile-inline-tags`: Render `ruby`, `sub`, `sup`, and `u` in card markdown on the phone.
  Area: `apps/mobile`
  Why: Desktop renders them and the phone strips them, so furigana and chemical formulas read wrong on the phone.
  Brief: `tasks/backlog/mobile-inline-tags.md`

- `anki-import`: Import Anki `.apkg` and `.colpkg` files with their notes, media, and review history.
  Area: `crates/koloda`, `crates/koloda-host`, `libs/srs-react`, `apps/electron`, `apps/mobile`
  Why: Anki users cannot switch without losing their decks and history, and shared decks are out of reach.
  Brief: `tasks/backlog/anki-import.md`

- `card-set-due-date`: Set the due date of one card or a selection of cards by hand.
  Area: `libs/srs`, `libs/srs-react`, `libs/db-sqlite`, `crates/koloda`, `apps/mobile`
  Why: Anki users move cards earlier or later this way, for example before an exam or after a break.
  Brief: `tasks/backlog/card-set-due-date.md`

- `lesson-review-ahead`: Start a lesson on review cards that come due within the next few days.
  Area: `libs/srs-react`, `libs/db-sqlite`, `crates/koloda`, `apps/mobile`
  Why: Users get ahead before a trip or an exam, and a lesson takes only due cards today.
  Brief: `tasks/backlog/lesson-review-ahead.md`

- `lesson-review-forgotten`: Start a lesson on the cards graded "Again" today.
  Area: `libs/srs-react`, `libs/db-sqlite`, `crates/koloda`, `apps/mobile`
  Why: A failed card leaves the queue once relearning ends, and users want one more pass the same day.
  Brief: `tasks/backlog/lesson-review-forgotten.md`

- `mobile-statistics`: Add a Statistics page to the phone app.
  Area: `apps/mobile`
  Why: The phone has no statistics, and Anki shows them on every platform.
  Brief: `tasks/backlog/mobile-statistics.md`

- `preset-history-view`: Show a preset's parameter history in its editor.
  Area: `libs/srs-react`, `libs/db-sqlite`, `crates/koloda`, `crates/koloda-host`, `apps/mobile`
  Why: The app records every parameter change and who made it, and the user cannot see any of it.
  Brief: `tasks/backlog/preset-history-view.md`

- `review-history-details`: Show the interval each review set and the time it took in a card's review history.
  Area: `libs/srs-react`, `apps/mobile`
  Why: A user who doubts a card's schedule cannot see from its history why it is due when it is.
  Brief: `tasks/backlog/review-history-details.md`

- `lesson-answer-timer`: Show how long the current card has been on screen during a lesson.
  Area: `libs/srs-react`, `libs/app`, `apps/mobile`
  Why: The time is recorded on every review but never shown, and Anki users pace themselves by its timer.
  Brief: `tasks/backlog/lesson-answer-timer.md`

- `fsrs-workload-estimate`: Show the expected review workload next to a preset's desired retention.
  Area: `crates/koloda`, `crates/koloda-host`, `libs/srs-react`, `apps/mobile`
  Why: Users pick a high retention without seeing that it can double their daily reviews.
  Brief: `tasks/backlog/fsrs-workload-estimate.md`

- `fsrs-simulator`: Simulate a preset's daily reviews and time over the coming months, for chosen settings.
  Area: `crates/koloda`, `crates/koloda-host`, `libs/srs-react`, `apps/mobile`
  Why: Users can see what a new-card rate or a retention costs before they commit to it.
  Brief: `tasks/backlog/fsrs-simulator.md`

- `leech-detection`: Mark cards with too many lapses as leeches, and point the user at them in lessons and the table.
  Area: `libs/app`, `libs/srs`, `libs/srs-react`, `crates/koloda`, `apps/mobile`
  Why: A few cards failed over and over eat review time, and only rewriting them helps.
  Brief: `tasks/backlog/leech-detection.md`

- `statistics-maturity-retention`: Split true retention into young and mature, with a configurable threshold.
  Area: `libs/srs`, `libs/srs-react`, `libs/db-sqlite`, `crates/koloda`
  Why: Anki users read young and mature retention apart, and one fixed 21-day line does not suit every deck.
  Brief: `tasks/backlog/statistics-maturity-retention.md`

- `chatgpt-plan-sign-in`: Let an OpenAI profile on desktop sign in with the user's ChatGPT plan, alongside the API key.
  Area: `libs/ai`, `libs/ai-react`, `libs/settings-react`, `apps/electron`, `crates/koloda`
  Why: Users who already pay for ChatGPT could use the assistant without paying for the API too.
  Brief: `tasks/backlog/chatgpt-plan-sign-in.md`

- `grok-build-provider`: Add a desktop provider that runs the user's `grok` CLI over ACP, on their Grok plan.
  Area: `libs/ai`, `libs/ai-react`, `libs/settings-react`, `apps/electron`
  Why: Users who already pay for SuperGrok or X Premium could use the assistant without an xAI API key.
  Brief: `tasks/backlog/grok-build-provider.md`
