# Specs in shared and per-app sections

Status: done
Guides: agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, agents/DECISIONS.md, agents/TESTING.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, docs/decisions/APP-ROLES.md
Flow: local

## Intent

Keep one spec per feature, and make clear in it which rules are shared and which belong to one app.
Today a spec states its shared rules in desktop words ("Dashboard", "dialog", "badge"), and `## Mobile App` lists the
phone's exceptions to them.
A reader cannot tell a shared rule from a desktop one without reading both.

In the new shape, a spec first says what holds in every app, in words that fit every app.
Then come `## Desktop and Web` and `## Mobile App`, each with what is true only there.

This lands before the Android redesign, whose tasks edit the same specs.
Mixed together, moved text would hide the rules that really change.

Done when:

- the six specs in scope have the new shape, and no app behaves differently;
- every rule of the old text is still stated, and each one whose reach changed was checked against the code;
- the phone assistant's help leaves out each `## Desktop and Web` section;
- the shape is written down in `agents/FUNCTIONAL-SPECIFICATIONS.md`;
- `bun run check:changed` passes, which includes the docs checks.

## Scope

Line references in this file are to `5524afef`.

In:

- The shape rule in `agents/FUNCTIONAL-SPECIFICATIONS.md` (§Shape).
- The help generator, its tests, and `docs/decisions/SPECS-AS-ASSISTANT-HELP.md` (§Help).
- Six specs, with what moves to Desktop and Web in each:

| Spec | What moves |
| --- | --- |
| `LESSONS.md` | The Dashboard's tree and column sort, badges, the next-card line, narrowing to a tag, §Hotkeys |
| `LESSON-SESSION.md` | The dialog, Escape and "Close popover", Back (:56-58), the tag choice at init (:69-72), focus, Enter and Space, the two progress summaries and the dots |
| `DECKS.md` | The Cards and Details tabs, the parent picker, the sidebar tree with its collapsing and dragging, the link after an add, Discard |
| `CARDS.md` | §Card Views with §Stack View, and the lines that place something in the table or on the details view |
| `TEMPLATES.md`, `ALGORITHMS.md` | The link after an add or a clone, and Discard |

- Pointer fixes in specs that are otherwise out (§Help).

Out:

- Any change to a rule or to an app, any edit of the Android or iPhone redesign, and the style guide.
- `HOTKEYS.md`, `ONBOARDING.md`, `CARDS-TABLE.md`, `STATISTICS.md`: the phone does not have these features, so their
  desktop words are right.
- `AI-PROVIDERS.md` and `SYNC.md`: 7 and 14 bytes below the 16 KB limit for a help topic, so not even a heading fits.
  They keep their shape until they are split.
- Every other spec: each is reshaped when its shared text next changes.
  `ASSISTANT-CONVERSATION-LIST.md` has the most desktop text of these, so it is the next one to do.

## Open questions

- [x] Does the phone's help leave out "Desktop and Web", as the desktop's help leaves out "Mobile App"? — yes
- [x] Should the phone's card view name the card's layout? — not in this task: the spec states the difference, and the
  fix goes to `tasks/DEFERRED.md` as a handoff for `apps/mobile` in the Archive commit.
  `CARDS.md` (§Card Details) said that the view shows the layout's title when the template has more than one layout or
  a cloze one.
  Desktop does (`card-details.tsx`), and so does the phone's card list (`components/deck-cards.tsx`), but the phone's
  card view does not (`components/card-view.tsx`), and no line said so.
- [x] Should a type field on the phone take an answer of several lines? — not in this task: the spec states the one
  line, and the unmatched line break goes to `tasks/DEFERRED.md` as a handoff for `apps/mobile` in the Archive commit.
  `LESSON-SESSION.md` (§Field Operations) said that the user edits in a text area.
  Desktop has one (`lesson-card-field-text.tsx`), but the phone's input holds one line
  (`apps/mobile/src/lesson/typed-answer.tsx` sets no `multiline`), and its return key submits.
  So when spaces inside the answer count, a value with a line break can never be matched there.
- [x] Which specs are reshaped now? — the six above; each other spec when its shared text next changes

## Shape

The text for `agents/FUNCTIONAL-SPECIFICATIONS.md` (§Shape), which is its one home once written there:

```markdown
- When apps differ, the spec ends with `## Desktop and Web`, then `## Mobile App`. Both headings are exact:
  each app's help leaves out the other's section (`docs/decisions/SPECS-AS-ASSISTANT-HELP.md`).
- Everything before them holds in every app, and names no screen, control, key, or gesture that only some apps have.
- A rule that differs is stated in each of the two sections, not in one as an exception to the other.
  A section also says what its app leaves out.
- A difference between the web demo and the two products stays beside its rule and names the app.
  So does one between Android and iOS, inside Mobile App.
```

Applying it:

- Neutral words: "the lessons overview" for the Dashboard and the Lessons tab, "the lesson" for its dialog,
  "a count" for a badge, "the deck list" for the sidebar, "the form" for an add dialog.
- `ALGORITHMS.md` says in several places that desktop and the phone do something and the web app does not
  (:22-25, :115-118, :136-137, :207, :225). Those lines fit neither section, so they stay where they are.
- In Mobile App, keep the lines that say what the phone does not have, such as "A lesson cannot be narrowed to a tag."
  They are all the phone's help knows of it, and `docs/decisions/APP-ROLES.md` asks for them.
  Drop a phone line only if the shared text now says the same and it adds no place or step.
- When the phone later gets a desktop feature, its rule moves up into the shared part.
- `DECKS.md`, `TEMPLATES.md`, and `ALGORITHMS.md` repeat the title rule, the notes rule, and the add-dialog link on
  purpose, so they change together.
- These edits are for the people and agents who read the specs; do not choose words for the assistant.

`LESSONS.md` (§Lessons Overview) in the new shape, in part:

```markdown
## Lessons Overview

The lessons overview lists the decks with their available counts for "New", "Learn", "Review", and "Total".
A first row aggregates the same counts across all decks.
[…]
A count above zero starts a lesson of its type for that deck, or for all decks on the first row.
A count of zero starts nothing.

## Desktop and Web

The overview is on the Dashboard, and a lesson runs in a dialog.

- Each count is a badge; a badge with zero is disabled and shows "0".
- The decks show as the deck list's tree and share its collapsed decks (DECKS.md §Listing and Navigation).
  Sorting by a column lists the decks flat until the sort is cleared.

## Mobile App

The overview is the Lessons tab, and a lesson is a screen of its own.

- The rows are flat, by title.
  A row with nothing due says so instead of showing its counts.
  The tab shows no rows, not even the all-decks row, while the library has no decks.
```

## Keeping every rule

The risk is not lost text but a sentence that quietly claims more, or less, than before.
Apps behave the same unless the spec names a difference (`docs/decisions/APP-ROLES.md`).
So a line left in the shared part says that the phone does it, and a line moved out says that it does not.
The words alone do not tell which:

- `LESSONS.md:108`, "Only one lesson dialog can be active", reads as desktop but is shared: `open` in
  `libs/srs-react/src/lib/lessons/lesson-reducer.ts` ignores a second open, and both apps use that reducer.
- `LESSON-SESSION.md:194`, "'Good' is focused by default", reads as shared but is not: the phone's grade buttons take
  no focus (`apps/mobile/src/lesson/lesson-card.tsx:60-76`).

So each spec takes two commits:

1. Move: whole lines go under the new headings, without rewording.
   This then shows only headings, pointer fixes, and blank lines:

   ```bash
   f=docs/specs/LESSONS.md
   norm() { sed 's/^[ -]*//' | sort; }
   diff <(git show HEAD^:$f | norm) <(git show HEAD:$f | norm)
   ```

2. Reword: change desktop words to neutral ones, split mixed sentences, and drop repeats.
   That diff is short enough to review sentence by sentence.

For each line whose reach changes, read the phone's code and the desktop's, and record it in §Reach changes.
If an app does not do what its spec says, leave the line as it is and add it to Open questions.

## Help

- `tools/generate-help-corpus.ts`: `withoutMobileSections` (:102-119) takes the app and the heading to leave out, and
  its error names that app.
  `buildHelpCorpus` also calls it for the phone, after the phone's own topics replace the shared ones.
  Update the comment at :121, and add the phone's cases to `tools/generate-help-corpus.test.ts`.
- `docs/decisions/SPECS-AS-ASSISTANT-HELP.md`: change what the mobile corpus leaves out.
- The generator then refuses phone help that points into a left-out section, subsections included.
  These pointers break when their target moves, so fix each in the same commit as the move:
  - to `LESSONS.md (§Hotkeys)`: `HOTKEYS.md:18`, `MEDIA.md:154`, `LESSON-SESSION.md:203`;
  - to `CARDS.md (§Card Views)`: `CARDS-TABLE.md:21`.

  Point at the file alone, or move the line under Desktop and Web where its spec is in scope.
- The generator compares heading text across all topics, not per file, and matches the start of a name.
  So give a new `###` under either app section a name that no other spec uses.
- Keep the names of headings: code comments and e2e specs point at them.
  A moved section becomes a `###` under Desktop and Web; `check:docs` accepts any level, so `LESSONS.md (§Hotkeys)`
  still resolves in code.
- Run `bun run gen:help` in every commit that touches a spec.
- A topic stays within 16 KB: `ALGORITHMS.md` has 1.5 KB left, `CARDS.md` 2.0, and `LESSON-SESSION.md` 2.6.

## Order

1. The shape in the guide, with the generator, its tests, and the decision.
   No spec changes yet, and neither help module does.
2. `LESSONS.md`. Show it to the human before going on.
3. `LESSON-SESSION.md`.
4. `DECKS.md`, `TEMPLATES.md`, and `ALGORITHMS.md` together.
5. `CARDS.md`.

`Spec:` in Outcome names every spec a commit touched, those with only a pointer fix included, or `land` refuses.
No app check is planned, since no screen changes; the phone assistant's help does,
and the generator's tests cover that.

## Reach changes

Each line whose reach changed: where it went, and the code that shows it.

### `LESSONS.md`

Lines are those of `5524afef`.
Desktop code is in `libs/srs-react/src/lib/lessons/`, the phone's in `apps/mobile/src/`.

To Desktop and Web:

- :20, a lesson runs in a dialog: `lesson.tsx`; the phone pushes a screen (`app/(tabs)/index.tsx`, `app/lesson.tsx`).
- :65-66, the tree, its collapsed decks, and the column sort: `lessons-table.tsx`; the phone's rows are a flat list
  with no sort (`components/lessons-list.tsx`).
- :68 and :70, a badge, and "0" on a disabled one: `lesson-badge.tsx`; a phone row with nothing due hides its counts.
- :74-77, the next-card line, and its mention in :39: `lessons.tsx` (`LessonsNextDue`); the phone's list never reads `nextDueAt`.
- :99-101, narrowing to a tag, now §Narrowing to a Tag: `lesson-init-tag.tsx`; the phone's `lesson/lesson-init.tsx`
  offers no tag.
- :103-106 and §Hotkeys: the phone has no hotkeys.

Shared, though worded for desktop or stated twice:

- :21 and :104, closing clears the session and refreshes counts and totals: both apps close through
  `closeLessonStateAtom` and `refreshAfterLesson` (`use-lesson-close.ts`, `lesson/lesson-screen.tsx`).
- :69, a count starts a lesson of its type, and a zero starts nothing: `lesson-badge.tsx`;
  `components/lessons-list.tsx` disables a zero.
- :72 and :88, the refresh every minute: `lessons.tsx` and `libs/srs-react/src/lib/components/learned-today.tsx`;
  `components/lessons-list.tsx` uses the same interval for both.
- :81-82, today's progress for all four types: the same `learned-today.tsx`; `components/learned-today.tsx`.
- :108-109, one active lesson: `open` in `lesson-reducer.ts`.

Phone line made exact:

- :143-148 said the counts refresh on return to the app, and today's progress "with the counts".
  `components/lessons-list.tsx` refetches both on return and on a pull, so one line now says so.

### `LESSON-SESSION.md`

To Desktop and Web:

- :40, the title while preparing: `lesson-header.tsx`; the phone shows a spinner (`lesson/lesson-screen.tsx`), which
  Mobile App now says.
- :48, Escape, the hotkey, and the dialog's close control: `lesson-studying.tsx`, `lesson-header.tsx`.
  The phone's back controls stay under Mobile App (`lesson/use-leave-confirmation.ts`).
- :56-58, Back and leaving the page: `use-lesson-back-confirmation.ts`, `use-lesson-session.ts`.
- :69-72, the tag choice: `lesson-init-tag.tsx`; `lesson/lesson-init.tsx` has none, which Mobile App now says.
- :121-122, the header and the footer: `lesson-header.tsx`, `lesson-footer.tsx`; the phone has neither.
- :179-181, Enter and Space: `lesson-studying.tsx`, `lesson-card-field-text.tsx`.
- :187, :194, and :258, the focus on "Continue", "Good", and "Close": `lesson-footer.tsx`, `lesson-card-grades.tsx`;
  `lesson/lesson-card.tsx` and `lesson/lesson-screen.tsx` focus no button.
- :203-204 and :256, grade hotkeys, and what a first lesson adds: the phone has no hotkeys and no onboarding.
- :217-230, the per-type summaries and the dots: `lesson-progress-amounts.tsx`, `lesson-progress-dots.tsx`;
  `lesson/lesson-progress.tsx` shows two totals, a bar, and the number of failed saves.

Shared, though worded for desktop:

- :17 and :51-54, closing by phase: the reducer, and `lesson/use-leave-confirmation.ts` guards the same two phases.
- :92 and :96, the defaults by the count chosen: `calculateInitialLessonAmounts`, called by the shared reducer.
- :222, learn-ahead's cards in the progress: `updateProgressAmounts` in the reducer, which both apps show.
- :234 and :239, a failed save shows as failed: a dot on desktop, a number on the phone.

Stated per app, since the words differ:

- :250 and :258, the finished lesson: "Done" and "Close" on desktop, "Lesson done" and "Back to lessons" on the phone
  (`apps/mobile/locales/en/messages.po`).

Phone line made exact:

- :280 said that failed saves show while studying; `lesson/lesson-screen.tsx` shows their number on a finished lesson
  too.

Dropped: :145, the pointer for submitting from a type field; §Keyboard and Focus and Mobile App each say how.

### `DECKS.md`

Desktop code is in `libs/srs-react/src/lib/decks/`.

To Desktop and Web:

- :40-41, :44-45, :53, :72, and :78-82, choosing a parent: `add-deck.tsx`, `deck-details.tsx`,
  `deck-parent-picker.tsx`; the phone's `components/add-deck.tsx` and `components/deck-details.tsx` have no parent
  field and send none, so a new deck is top-level and a save keeps the parent.
- :55-56, the link after an add: `add-deck.tsx`; the phone opens the deck (`app/deck/new.tsx`).
- :63-65, the two tabs, and :84, Discard: `deck-details.tsx`; the phone has a Details screen and no Discard.
- :110, not found for a missing link; the phone says that the deck no longer exists (`app/deck/[id]/index.tsx`), which
  Mobile App now says.
- :143-144 and :148-157, the sidebar tree, its toggles, and dragging: `deck-tree-list.tsx`, `deck-tree-toggle.tsx`.
  The phone's list is flat (`components/decks-list.tsx`).

Shared:

- :144-146, the order by title and the fixed order of equal titles: `sort_decks` in `crates/koloda/src/repo/decks.rs`
  and its TypeScript twin; the phone's list keeps the order it is given.
- :116-118, what the confirmation counts: `delete-deck.tsx`; `components/deck-details.tsx` and its messages.
- :159-162, which decks are top-level: the phone shows no tree, but its counts include subdecks by the same tree.

### `TEMPLATES.md` and `ALGORITHMS.md`

To Desktop and Web:

- The link after an add or a clone (`TEMPLATES.md:123-124`, `:133`; `ALGORITHMS.md:79-80`, `:94`):
  `templates/add-template.tsx`, `templates/clone-template.tsx`, and their twins for algorithms.
  The phone opens the editor instead.
- Discard (`TEMPLATES.md:139`, `ALGORITHMS.md:102`): the phone's editors have none.

Shared, though worded per app:

- `ALGORITHMS.md:147`, leaving an optimization cancels it: `algorithms/optimize-algorithm.tsx`,
  `components/optimize-preset.tsx`. Each section names its own dialog or screen.

Stated per app: retention is a slider on desktop (`algorithms/algorithm.tsx`) and a typed number on the phone.

### `CARDS.md`

Desktop code is in `libs/srs-react/src/lib/cards/`.

To Desktop and Web:

- :49, a style per state: `card-state.tsx`; the phone shows the state as plain text (`components/deck-cards.tsx`,
  `components/card-view.tsx`), which Mobile App now says.
- :59, scheduling numbers as table columns: the phone has no table.
  :60, that the remaining fields are not shown, goes with it, since the table also shows the interval.
  The shared part says it of the details view alone.
- :67 and :75, editing in place and tags: `card-details.tsx`; the phone's card view is read-only and has no tags
  (`components/card-view.tsx`, `components/edit-card.tsx`).
- :72-73, the layout's title on the details view: `card-details.tsx`; see Open questions.
- :159, the preview from the table: `cards-table-cell-preview-card.tsx`; the phone's list offers none.
- :165-181, the table and stack views and the choice of subdecks: `decks/deck-cards.tsx`, `cards-stack.tsx`.
  Mobile App already said that the phone has neither view, and that a deck opens its own cards only.

Shared:

- :73, how a layout is named, with the cloze number: `cardLayoutTitle` in `card-rules.ts`, which both apps use.
  §Core model says it once, and each section says where it shows.
- :58, the numbers the view shows, :80-85, the review history, and :109-113, :126-133, :153-154, the actions on a
  selection: `card-details.tsx`, `card-reviews.tsx`, `cards-table-selection-controls.tsx`;
  `components/card-view.tsx`, `components/deck-cards.tsx`.

Dropped: in :140, that the next-card time leaves a suspended card out; `LESSONS.md` (§Desktop and Web) says it.

## Outcome

Six specs now say first what holds in every app, then what only desktop and web do, then what only the phone does:
`LESSONS.md`, `LESSON-SESSION.md`, `DECKS.md`, `CARDS.md`, `TEMPLATES.md`, and `ALGORITHMS.md`.
No app behaves differently.

- `agents/FUNCTIONAL-SPECIFICATIONS.md` (§Shape) holds the shape.
  Another spec takes it when its shared text next changes, unless the phone lacks its feature.
- The phone assistant's help leaves out each `## Desktop and Web` section, and the help generator refuses phone help
  that points into one.
- Left for later, in `tasks/DEFERRED.md`: the phone's card view does not show the layout name, and its type field holds
  one line.

Checks: `bun run check:changed` passed.
Nobody ran an app, and no app check waits, since no screen changed.

Spec: docs/specs/ALGORITHMS.md, docs/specs/CARDS-TABLE.md, docs/specs/CARDS.md, docs/specs/DECKS.md, docs/specs/HOTKEYS.md, docs/specs/LESSON-SESSION.md, docs/specs/LESSONS.md, docs/specs/MEDIA.md, docs/specs/ONBOARDING.md, docs/specs/TEMPLATES.md
Review: blocking 3 (`CARDS.md` said that no app shows the interval, which the desktop table does; `LESSON-SESSION.md` and the phone's app map each pointed at a section that no longer has the rule), nit 5 (a stale pointer in a comment of `libs/srs`; no exception in the guide for a feature the phone lacks; the layout's name stated three times; an "It" that lost its subject; three differences stated only for desktop), all fixed
Change rounds: 0
