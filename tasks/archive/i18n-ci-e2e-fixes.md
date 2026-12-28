# i18n, CI, and e2e coverage fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/I18N.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md, agents/MARKDOWN.md, apps/web-e2e/README.md, apps/electron-e2e/README.md, libs/e2e/README.md, docs/specs/ENTRIES.md, docs/specs/CARDS.md, docs/specs/ONBOARDING.md, docs/specs/STATISTICS.md, docs/specs/MEDIA.md
Flow: local

## Intent

Settle the open findings about translations, CI, and e2e coverage from the audit round of 15-21 Dec 2026.

- The findings come from `tmp/audits/koloda-audit-2026-12-15-combined.md`, area 13, audited at `51e2765a`.
- Triage read the cited code again at `6198c332`, where this task branches.
  All twelve still apply; GCE-11 is a missing guard, not a wrong result, and the evidence of I18N-1 changed.
- FOUND-1 was found during triage, by comparing the Russian of phone and desktop messages with the same English text.
- Triage ran read-only probes of the catalogs and guides, and `nx show projects`. No app, test, or type check ran.
- Line numbers below are at `6198c332`.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

Done when:

- desktop and phone use one Russian word for each concept under I18N-1 and FOUND-1;
- `check:i18n` fails on a lost placeholder, a missing Russian plural form, an unknown design system id, and an
  `info-plist.json` key that only one language has;
- `land` ends by naming the jobs it had to rerun;
- both e2e suites have cases for tags, an entry with two layouts, the intro lesson, and the statistics filters,
  and the desktop suite has one for card audio.

## Scope

In: every finding below.
Out:

- the other areas of the audit round;
- a lint rule for hard-coded strings, which the audit left as a separate decision (I18N-4);
- the English texts, except the two labels of I18N-5;
- adding an e2e suite to `checks` (`agents/VERIFY.md`).

### Should-fix

- I18N-1. Improvement, Should-fix: the same terms read differently in Russian on desktop and on the phone.
  Decision: fixed by item 1, with the words of question 1.
  - Conversation: desktop says "диалог" in 14 messages (`libs/assistant-react/locales/ru/messages.po:74`,
    `libs/app/locales/ru/messages.po:270`), but "В разговоре" at `libs/assistant-react/locales/ru/messages.po:38` and
    `:86`. The phone says "разговор" in 10 (`apps/mobile/locales/ru/messages.po:100`, `:108`, `:117`, `:121`, `:137`,
    `:190`, `:211`, `:223`, `:231`, `:235`).
  - Lapses: desktop "Ошибки" (`libs/srs-react/locales/ru/messages.po:240`, `:461`), phone "Забывания" (`:370`).
  - Join a space: desktop "Подключиться" (`libs/settings-react/locales/ru/messages.po:594`, `:610`, `:614`, and in
    sentences there, in `libs/app`, and in `apps/electron-react`).
    The phone says "Присоединиться" on one button (`:1610`) and "присоединитесь" in one sentence (`:785`), but
    "подключитесь", "подключиться", and "Код подключения" elsewhere (`:1452`, `:1572`, `:1580`, `:1601`, `:1623`).
    The audit missed that the phone itself mostly uses the desktop's word.
  - Clone a preset or a template: desktop "Создать копию" (`libs/srs-react/locales/ru/messages.po:523`, `:543`), phone
    "Клонировать" (`:810`, `:1722`, and the button at `:1879`).
    Cloning a conversation is "Клонировать" on both (`libs/assistant-react/locales/ru/messages.po:111`, phone `:79`).
- GCE-7. Risk, Should-fix: no e2e flow covers tags or an entry with more than one layout.
  Decision: fixed by item 7.
  - ENTRIES.md (§Cards of an Entry, §Tags) and CARDS.md (§Table View) define one card per layout, the Tags and Layout
    columns, their filters, and bulk tag changes.
  - In `apps/web-e2e/src` and `apps/electron-e2e/src`, only `assistant-chat.spec.ts` mentions a tag, and every
    template spec works on layout 1.

### Later

- FOUND-1. Improvement, Later: three more labels differ in Russian between desktop and phone.
  Decision: fixed by item 1, with the words of question 2.
  - Due: phone "К повторению" (`apps/mobile/locales/ru/messages.po:354`), but "Срок" on desktop
    (`libs/srs-react/locales/ru/messages.po:236`, `:453`) and in the phone's own sort (`:603`).
  - Updated: desktop "Обновлена" (`libs/srs-react/locales/ru/messages.po:489`), phone "Изменена" or "Изменён"
    (`:445`, `:611`, `:1020`, `:1869`).
  - Try again: desktop "Попробовать снова" (`libs/srs-react/locales/ru/messages.po:881`,
    `libs/app-react/locales/ru/messages.po:74`), phone "Повторить" (`:304`, `:1163`, `:1492`), but "Попробовать снова"
    at `:939`.
- I18N-3. Improvement, Later: `check:i18n` does not look at the design system's ids.
  Decision: fixed by item 2.
  - `tools/check-i18n.ts:15` lists web, desktop, and mobile. `apps/design-system/src` renders 17 lib ids by hand, such
    as those in `components/shell.tsx:28-36`. All exist today; a renamed one would show as a raw id.
- I18N-4. Improvement, Later: `check:i18n` misses lost placeholders, missing plural forms, and `info-plist.json`.
  Decision: fixed by item 2, except the lint rule for hard-coded strings, which is skipped.
  - `compile --strict` accepts a Russian text that drops a placeholder. A probe found none today.
  - Four Russian plurals lack `many`: `template.layout.new-cards` and `card.edit.entry-cards` in `libs/srs-react`, and
    `mobile.templates.new-cards` and `mobile.card.edit.entry-cards`.
    They read right only because `other` holds the same form.
  - `apps/mobile/locales/{en,ru}/info-plist.json` have the same key today, and nothing compares them.
  - Skipped part: `.oxlintrc.json` has no Lingui rule, so nothing finds a string outside the catalogs.
- I18N-5. Improvement, Later: separators and list joins sit outside the messages.
  Decision: fixed by item 3, except joining lists with `Intl.ListFormat`, which is skipped.
  - `libs/ai-react/src/lib/ai-chat-missing-secrets.tsx:19` puts a colon and the joined list after its message.
    The phone's twin has the list inside its message (`apps/mobile/src/components/assistant-chat.tsx:241`).
  - `apps/mobile/src/components/prompt-mention-input.tsx:114` builds an accessibility label from a title, a comma, and
    a kind.
  - `mobile.lessons.start {label} {count}` (`apps/mobile/src/components/lessons-list.tsx:83`) is `{label} {count}` in
    both languages, so a screen reader says "Learn 0".
  - Skipped part: both hosts join the field names with a comma, which is right in both languages.
    Nobody has checked that the phone's engine has `Intl.ListFormat`.
- GCE-5. Improvement, Later: a flake that `land` absorbs leaves no trace.
  Decision: fixed by item 4.
  - `tools/land.ts` reruns the failed jobs once, prints one line without their names, and ends with "main is at".
    `agents/TASKS.md:180-181` asks for a report only when the rerun fails too.
- GCE-6. Risk, Later: nothing ties the Docker image's Rust version to the toolchain.
  Decision: fixed by item 5.
  - `crates/koloda-server/Dockerfile:4-5` says that its tag matches `rust-toolchain.toml`; both are 1.98.1 today.
    No test compares them, and `.github/workflows/docker.yml` does not run when only the toolchain file changes.
  - The audit's fix, adding that file to the workflow's paths, would rebuild with the old tag and pass.
    A test that compares the two fails instead, and the edit it forces starts the Docker workflow.
- GCE-8. Risk, Later: onboarding and desktop audio and video are never driven.
  Decision: fixed by item 8, except video, which is skipped.
  - The suites only skip the intro (`libs/e2e/src/ui-flows.ts`, `skipLessonIntro`), and no spec names audio or video.
  - Skipped part: a video case needs an encoded file in the repository, while a WAV can be written in the test.
    Video takes the same insert path and the same player code
    (`libs/srs-react/src/lib/lessons/use-attachment-images.ts`).
- GCE-9. Risk, Later: statistics has one test per suite.
  Decision: fixed by item 9.
  - `statistics.spec.ts` in both suites checks today's activity, a streak, and one deck choice that keeps the figures.
    No case shows a filter leaving something out, and Retention and Forecast are not driven.
- GCE-10. Risk, Later: twelve fixed sleeps stand in for save timers.
  Decision: skipped, per question 3.
  - Web: `assistant-conversations.spec.ts:295`, `:388`, `:427`, `:583`, `assistant-cards.spec.ts:222`,
    `assistant-chat.spec.ts:129`. Desktop: `assistant-conversations.spec.ts:371`, `:467`, `:507`, `:665`,
    `assistant-cards.spec.ts:223`, `assistant-chat.spec.ts:143`.
  - Ten wait 1.5 s for a save that comes at most 1 s after a change (`STREAM_SAVE_THROTTLE_MS` in
    `libs/assistant/src/lib/create-save-scheduler.ts`), or 0.25 s when nothing streams.
    The other two wait 2.5 s for a retry, to show that a hidden error stays hidden.
  - The audit's fix is to poll the stored state. The desktop suite can open the database file from the test, as its
    write failure helper does. The web database is SQLite pages inside IndexedDB, which a test cannot query, and the
    app shows nowhere that a save is done.
- GCE-11. Risk, Later: branch CI trusts Nx to count a target's inputs as touched projects, and nothing pins it.
  Decision: fixed by item 5.
  - `nx show projects --affected --files=crates/koloda/src/lib.rs` gives `koloda`, `koloda-host`, `koloda-sync`,
    `@koloda/electron`, `electron-e2e`, and `@koloda/mobile`, which is right.
    Only `inputs` globs link the crates, so an Nx upgrade that stops reading them would shrink that list silently.
  - Declaring `implicitDependencies` would widen the list for other changes: one in `koloda-server` would also test
    `koloda-host` and the phone. So a test pins it instead.
- GCE-12. Improvement, Later: the identifier gate checks only camelCase names.
  Decision: fixed by item 6.
  - The filter in `tools/docs.test.ts` (`camelCaseSpans`) skips PascalCase, snake_case, and constants.
  - A probe over the same guides found about 180 PascalCase names of two words or more, 96 in snake_case, and 70
    constants. Six are not in source, and all six belong to something outside the repository: `TextDecoderStream`,
    `kvm_amd`, `kvm_intel`, and `ANDROID_HOME` (`apps/mobile/README.md`), `client_max_body_size`
    (`crates/koloda-server/README.md`), and `undocumented_unsafe_blocks` (`agents/CODE-DOCUMENTATION.md`), which is in
    the root `Cargo.toml`, a file the test does not read.

### Resolved deferred entries

None.

## Open questions

- [x] 1. I18N-1: which Russian word does each concept get? — "диалог" for a conversation, "Ошибки" for lapses,
  "Подключиться" for joining a space, and "Создать копию" for cloning a preset or a template (human, 2026-12-28).
  Cloning a conversation stays "Клонировать" on both.
- [x] 2. FOUND-1: does item 1 also align these three labels? — yes (human, 2026-12-28), with "Срок" for Due,
  "Изменена" or "Изменён" for Updated, and "Попробовать снова" for Try again.
- [x] 3. GCE-10: do the fixed sleeps stay? — yes, skipped and deferred (human, 2026-12-28).
  The margin is at least 0.5 s, and triage found no record of a failure, though it did not search past CI runs.
  If one of these tests starts to fail at random, the fix is an attribute on the conversation row that says whether its
  changes are saved.
- [x] 4. May the agent run the new e2e cases, filtered to their specs, once they are written? — yes, in both suites
  (human, 2026-12-28).

## Plan

- [x] 1. Use one Russian word for each concept on desktop and the phone (I18N-1, FOUND-1)
  Goal: the Russian messages listed under I18N-1 and FOUND-1 use the words of questions 1 and 2.
  - The phone's clone messages become "Создать копию алгоритма", "Создать копию шаблона", and "Создать копию".
  Constraints: `msgstr` lines in `ru` catalogs and the compiled catalogs only.
  Read each changed sentence whole, since gender and case may have to follow the new word.
  Done when: a search of the `ru` catalogs finds none of the dropped words in these meanings;
  `bun run check:changed` passes.
  Commit: Use the same Russian terms on desktop and the phone
  Depends on: none

- [x] 2. Check placeholders, plural forms, and the design system's ids (I18N-3, I18N-4)
  Goal: `tools/check-i18n.ts` also fails, and names the message, when:
  - an argument that the English text uses is missing from the Russian one, or a plain Russian argument from
    the English;
  - a Russian plural lacks `one`, `few`, `many`, or `other`;
  - a `msg` id in `apps/design-system/src` is in no lib's `en` catalog;
  - the two `info-plist.json` files of the phone have different keys.
  The four plurals listed under I18N-4 gain their `many` form.
  Constraints: no new dependency. The compiled catalogs already hold each message in parsed form, so read those for
  arguments and plurals. An argument that only one language uses as a plural is fine:
  `cards-table.selection.label` counts in Russian and not in English.
  Done when: `tools/check-i18n.test.ts` has a failing and a passing case for each rule;
  `agents/I18N.md` (**Check**) names the new rules; `bun run check:changed` passes.
  Commit: Check translations for lost placeholders and plural forms
  Depends on: 1

- [x] 3. Move the separators into the messages (I18N-5)
  Goal: the desktop message about missing profile data takes the field names as `{missingFields}`, as the phone's does.
  The phone's mention label becomes a message with `{title}` and `{kind}`.
  The phone's lesson start label says what the number counts, as in "Learn, 5 cards", with plural forms.
  Constraints: what the desktop message shows does not change. `lessons-list.test.tsx` finds buttons by the old label.
  Done when: both languages have the messages; `bun run check:changed` passes.
  Commit: Keep separators inside the translated messages
  Depends on: 2

- [x] 4. Name the rerun jobs when a landing ends (GCE-5)
  Goal: `tools/land.ts` reads the names of the failed jobs before it reruns them.
  Its last line then says that `main` moved after rerunning those jobs; without a rerun, the line stays as it is.
  `agents/TASKS.md` (§Done) asks the session's report to name them.
  Constraints: if the names cannot be read, the rerun still happens. Names from every attempt are kept when `main`
  moves and the checks run again. `checks` itself is not listed, since it fails with any other job.
  Done when: `tools/land.test.ts` covers the last line with and without a rerun; `bun run check:changed` passes.
  Commit: Say which jobs a landing had to rerun
  Depends on: none

- [x] 5. Pin the Docker toolchain and the crates that a core change reaches (GCE-6, GCE-11)
  Goal: a test in `tools/` compares the `rust:` tag of `crates/koloda-server/Dockerfile` with the channel in
  `rust-toolchain.toml`.
  A case in `tools/check-affected.test.ts` asks Nx which projects a change to `crates/koloda/src/lib.rs` affects, and
  expects at least `koloda-host`, `koloda-sync`, `@koloda/electron`, and `@koloda/mobile`.
  Constraints: `affectedNames` in `tools/check-affected.ts` is exported for the test. The Nx call takes about 1 s.
  Done when: the first test fails with another tag in the Dockerfile, and the second with the `crates/koloda` input
  taken out of `crates/koloda-host/project.json`, both tried by hand and reverted; `bun run check:changed` passes.
  Commit: Test the Docker toolchain and the reach of a core change
  Depends on: none

- [x] 6. Check more kinds of names in the guides (GCE-12)
  Goal: the identifier test in `tools/docs.test.ts` also takes PascalCase names of two words or more, snake_case names,
  and constants.
  The names that belong to something outside the repository get an allow-list of their own.
  Constraints: `absentOnPurpose` keeps its meaning. One capitalized word, such as `Flow`, stays unchecked.
  Done when: the test fails for a made-up name of each kind, tried by hand and reverted; `bun run check:docs` passes.
  Commit: Check type, constant, and Rust names in the guides
  Depends on: none

- [x] 7. Drive tags and a two-layout entry in both suites (GCE-7)
  Goal: a new spec in each suite adds a second layout to a template and one entry with tags to a deck that uses it.
  - The table shows two cards and their layout titles; the layout filter leaves one, and the tag filter both.
  - A second entry without the tag disappears under the tag filter.
  - Adding a tag to the selected cards, and removing one, shows in the Tags column.
  Constraints: the two specs mirror each other; a step that both need goes to `libs/e2e/src/ui-flows.ts`.
  Done when: both suites type-check, and the new specs pass when run on their own (question 4).
  Commit: Drive tags and two-layout entries in the e2e suites
  Depends on: none

- [x] 8. Drive the intro lesson and card audio (GCE-8)
  Goal: a new spec in each suite runs the intro from the invitation through both passes to the finish screen.
  It grades one card "Again" and sees it return in the first pass; after a reload, the intro is not offered again.
  A desktop spec picks a WAV file, written in the test, into a markdown field.
  It then finds the player in preview and in a lesson, and sees its time move after play.
  Constraints: `setupWeb` and `setupApp` skip the intro, so the intro spec needs a setup that does not.
  Do not simulate a clock; the intro has its own simulated time.
  Done when: both suites type-check, and the new specs pass when run on their own (question 4).
  Commit: Drive the intro lesson and card audio in the e2e suites
  Depends on: none

- [x] 9. Drive the statistics filters (GCE-9)
  Goal: a second case in each `statistics.spec.ts` grades cards in one of two decks.
  - The other deck shows the empty activity text, and the graded deck shows its reviews.
  - Another period keeps today's review; Retention shows the grade counts.
  - Forecast shows a card due in its span.
  Constraints: the existing case stays. No review can be older than today, so the case does not claim that a period
  leaves one out; the unit tests of the window do that.
  Done when: both suites type-check, and the new specs pass when run on their own (question 4).
  Commit: Drive the statistics filters in the e2e suites
  Depends on: none

No item fixes a bug in how the app works, so no commit carries an `Escapes:` line.

## Outcome

Eleven of the twelve audit findings are fixed, three of them in part, and so is the one found during triage.
GCE-10 is skipped.

- Desktop and phone use one Russian word each for a conversation, lapses, joining a space, cloning a preset or a
  template, a due date, the last change, and trying again.
- `check:i18n` also fails on a lost or invented argument, on a Russian plural without all four forms, on a message id
  of the design system that no lib has, and on an `info-plist.json` key or file that one locale lacks.
- The desktop's message about missing profile data and the phone's mention label hold their own separators.
  The phone's lesson buttons say what their number counts.
- `land` ends by naming the jobs it had to rerun, cancelled ones included.
- One test holds the Docker image to the pinned Rust version, and another pins the projects that a change to the core
  crate reaches.
- The names check in the guides also takes PascalCase names, snake_case names, and constants.
- Both e2e suites drive tags, an entry with two layouts, the intro lesson, and the statistics filters.
  The desktop suite also drives card audio.

Checks: `bun run check:changed` passed on `4a9cf3282`; after it, only files under `tasks/` changed.
The new and changed e2e specs passed when run on their own, 4 tests on web and 5 on desktop.
In a scratch copy, `koloda-host` left Nx's list once its `crates/koloda` input was gone, which the new test would catch.
No phone build ran, so the wording and the spoken labels on the phone are still to be checked by hand.

Five things are left for later, in `tasks/DEFERRED.md`:

- a lint rule for strings outside the catalogs (I18N-4);
- joining lists with `Intl.ListFormat` (I18N-5);
- an e2e case for card video (GCE-8);
- the twelve fixed sleeps in the e2e suites (GCE-10);
- the checks by hand of items 1 and 3.

Spec: none — only Russian wording and spoken labels changed for the user, which is below the grain of a spec
Review: blocking 4 (item 6 Goal: the names check skipped names that start with an acronym; MARKDOWN §Checks: it still described camelCase names only; item 1 Done when: the phone's card rows kept the dropped word for Due; CODE-DOCUMENTATION §Strict Commenting Rules: two narrating comments), nit 3 (item 4 Goal: a cancelled job was not named; item 2 Goal: a missing `info-plist.json` passed; CODE-STYLE §Change Discipline: a stray reformat), all fixed
Change rounds: 1
