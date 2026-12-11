# Typed-answer diff and matching options

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/CSS.md, agents/I18N.md, agents/RUST.md, agents/VERIFY.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, docs/decisions/STORAGE-BUCKETS.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/specs/LESSONS.md, docs/specs/LEARNING-SETTINGS.md, docs/specs/ASSISTANT-SETTINGS-CHANGES.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, crates/koloda-sync-proto/PROTOCOL.md, crates/koloda-sync-proto/README.md, crates/koloda/src/repo/sync/README.md
Flow: local

## Intent

After submit, a typed answer shows where it differs from the correct value, not only all green or all red.
How strictly the answer is matched becomes a learning setting.
Anki shows a character-level diff of the typed and the correct answer; one strict match rule does not suit every deck.

Today, at `main` `8b5480b4`:

- `isTypedAnswerCorrect` (`libs/srs/src/lib/lessons.ts:67`) trims both sides and lowercases them, then compares.
  It is the only comparison; the verdict is display-only and does not set or suggest a grade.
- Desktop and web render the result in `libs/srs-react/src/lib/lessons/lesson-card-field-text-diff.tsx`:
  the typed value in `fg-success` or `fg-error`, and the correct value below it when they differ.
- The phone renders it in `apps/mobile/src/lesson/typed-answer.tsx`, with the same comparison.
- `docs/specs/LESSONS.md` (§Field Operations) states the rule.
- A type item on an empty optional text field is still asked (archived task `lesson-skip-empty-fields`, question 2).
  A blank answer matches it, but the result shows an empty green line, or red text over an empty correct value.

Done when:

- learning settings hold five new options, one global set that syncs:
  - **Diff style**: off (today's view), by character, or by word;
  - **Case**: whether letter case counts as a mismatch;
  - **Accents**: whether diacritics (é and e) count as a mismatch;
  - **Punctuation**: whether punctuation counts as a mismatch (question 3);
  - **Inner whitespace**: whether extra or missing spaces inside the answer count;
- the matching options decide both the verdict and what the diff marks; a difference they ignore is not highlighted;
- the defaults keep today's verdict: case and surrounding whitespace ignored;
- desktop, web, and the phone show the same diff and verdict for the same settings;
- an empty correct value or an empty answer shows a visible marker in the result (question 7);
- `docs/specs/LESSONS.md` (§Field Operations) and `docs/specs/LEARNING-SETTINGS.md` say all of the above.

Provenance: the backlog brief `tasks/backlog/typed-answer-diff.md`, read at `main` `8b5480b4`.

## Scope

In:

- The comparison and diff in `libs/srs`, shared by every host, replacing `isTypedAnswerCorrect`.
- New keys in the `settings.learning` JSON, mirrored in `libs/app/src/lib/settings-learning.ts` and
  `crates/koloda/src/domain/settings_learning.rs`.
  No database schema change.
- One new `settings.learning` sync field group, `typedAnswer`, added in place at schema 1 (question 8).
- The learning settings forms: `libs/settings-react/src/lib/settings-learning.tsx` and
  `apps/mobile/src/components/settings-learning.tsx`, with their translations.
- The result views: `libs/srs-react/src/lib/lessons/lesson-card-field-text-diff.tsx` and
  `apps/mobile/src/lesson/typed-answer.tsx`.
- The specs above, and the regenerated help corpus.

Out:

- Per-template overrides, such as strict matching for a spelling deck; they wait for card variants.
  Learning settings are not part of templates, so card variants do not reshape them.
- Changing grades from the verdict; it stays display-only.
- Markdown fields; a type item on one behaves like reveal and has no typed answer.

## Open questions

- [x] 1. How does the diff read: missing, extra, and wrong characters marked separately, as Anki does,
  or one mismatch mark? — Separately: missing, extra, and wrong each have their own mark.
- [x] 2. Does the diff replace the correct value below the answer, or sit next to it? —
  The marks go on the typed answer, missing parts included at their place in it.
  The correct value stays below it, unmarked, when the verdict is wrong.
- [x] 3. Are accents and punctuation one option or two? — Two: **Accents** and **Punctuation**,
  because they fail different decks. That makes five options in all.
- [x] 4. Which colors read in every theme, and which mark does not rely on color alone? —
  The theme's success and error colors, plus a text decoration (underline or strikethrough) that tells
  the three kinds apart without color.
- [x] 5. Do the assistant's settings changes (`libs/ai/src/lib/settings-changes.ts`) cover the new options?
  They list the `learning.*` keys today. — Yes: `change_settings` covers them
  (`docs/specs/ASSISTANT-SETTINGS-CHANGES.md`).
- [x] 6. Does the TS–Rust mirror need only the setting keys, or also the comparison?
  No Rust code compares typed answers at `8b5480b4`. — Only the setting keys; the comparison stays in TS.
- [x] 7. How does the result show an empty correct value or an empty answer, for example "(empty)"? —
  A muted "empty" label, translated, in place of the empty value.
- [x] 8. How do the new keys sync?
  The brief assumed no new sync field group, but at `8b5480b4` each synced `settings.learning` key is its own group:
  `dailyLimits`, `dayStartsAt`, `learnAheadLimit` (`crates/koloda-sync-proto/PROTOCOL.md` §Groups,
  `crates/koloda-sync-proto/src/registry.rs`, `crates/koloda/src/repo/settings.rs:212`).
  A key with no group is saved locally and never sent.
  Adding a group bumps the kind's schema (`PROTOCOL.md` §Schema versions), and no schema has been bumped yet:
  one global `SCHEMA = 1` (`crates/koloda-sync-proto/src/payload.rs:17`), and decode accepts only that number.
  So syncing the options needs per-kind schemas first, a protocol change of its own.
  — No synced data exists yet (human, 2026-12-11), so the options take one new group, `typedAnswer`,
  added in place at schema 1 with its golden fixture, as archived task `fsrs-7` changed its payloads.
  No schema bump and no compatibility code. One key holding all five options is one group, as `dailyLimits` is.

## Plan

- [x] 1. Add the typed-answer learning setting and its sync group
  Goal: `settings.learning` gains one key, `typedAnswer`, an object of five options:
  `diff` (`"off"`, `"character"`, or `"word"`), and four booleans `matchCase`, `matchAccents`, `matchPunctuation`,
  `matchInnerWhitespace`, each true when that difference counts as a mismatch.
  Defaults: `diff` `"character"`, `matchCase` false, `matchAccents` true, `matchPunctuation` true,
  `matchInnerWhitespace` true; with them the verdict is today's (case and surrounding whitespace ignored).
  TS: `libs/app/src/lib/settings-learning.ts` adds the key to `learningSettingsValidation` with `.default()`s for the
  key and each option, and to `resolvedLearningSettingsValidation`.
  Rust: `crates/koloda/src/domain/settings_learning.rs` mirrors it with serde defaults, a
  `validate_typed_answer(value)` key check beside the others, and the module doc's default list.
  Sync: one new update group `typedAnswer` in `settings.learning`, added in place at schema 1:
  `crates/koloda-sync-proto` registry and payload (`Payload::LearningTypedAnswer(SettingValue)`), a sample and its
  golden fixture (`write_envelope_fixtures`), the registry tests; capture in `crates/koloda/src/repo/settings.rs`,
  refusal and `patch_learning` in `crates/koloda/src/repo/sync/apply.rs`; `PROTOCOL.md` (§Groups) lists it.
  `crates/koloda/tests/cases/editor-sync-groups.json` and `LEARNING_SYNC_GROUPS`
  (`libs/settings-react/src/lib/learning-form.ts`) add `typedAnswer`.
  Constraints: no database migration; no schema bump; no UI yet.
  A missing key, or a missing option inside it, reads as its default on both twins.
  Done when: accepted and refused cases for the key in `crates/koloda/tests/cases/settings-learning.json` pass on
  both twins (`bunx nx test @koloda/app`, `cargo test -p koloda`); a settings save that changes only `typedAnswer`
  captures one `typedAnswer` envelope and a remote one patches only that key
  (`crates/koloda/tests/integration/settings_sync_integration_tests.rs`); `cargo test -p koloda-sync-proto` passes
  with the new fixture; `bun run typecheck`.
  Commit: Add the typed-answer learning setting and its sync group
  Depends on: none

- [x] 2. Compare and diff a typed answer under the matching options
  Goal: `libs/srs/src/lib/lessons.ts` gains `diffTypedAnswer(typed, correct, options)`, where `options` is the
  resolved `typedAnswer` setting from `@koloda/app`.
  It returns `{ isMatch, segments }`: the typed answer as an ordered list of `{ text, kind }`, kind `same`, `wrong`,
  `extra`, or `missing`, with `missing` segments holding the correct value's text at their place.
  Surrounding whitespace is always ignored.
  Alignment is a minimum edit script (Levenshtein with a backtrace) over characters, or over words for `"word"`;
  a substitution is `wrong`, an insertion `extra`, a deletion `missing`.
  Characters the options ignore never produce a mark and show as typed: case folds when `matchCase` is false,
  diacritics fold (NFD, marks removed) when `matchAccents` is false, punctuation (`\p{P}`) is skipped when
  `matchPunctuation` is false, inner whitespace is skipped when `matchInnerWhitespace` is false.
  `isMatch` is true when no segment is marked. `diff` `"off"` still returns the verdict, with one segment.
  Remove `isTypedAnswerCorrect` once its two callers move (item 3); until then it stays.
  Constraints: no new dependency; code points after NFC, not graphemes, since Hermes on the phone may lack
  `Intl.Segmenter`; no UI.
  Done when: `bunx nx test @koloda/srs` covers each kind, each option on and off, word mode, the defaults matching
  `isTypedAnswerCorrect` on its existing cases, and an empty typed answer or correct value.
  Commit: Diff typed answers under the matching options
  Depends on: 1

- [x] 3. Show the typed-answer diff in lessons on every host
  Goal: after submit, the typed answer shows its segments: `wrong` underlined, `extra` struck through, `missing`
  inserted with a tinted background, all in the error color; `same` in the success color when the verdict is a match
  and in the text color otherwise. The correct value stays below, unmarked, when the verdict is wrong.
  `diff` `"off"` keeps today's view: the whole answer green or red.
  An empty typed answer or an empty correct value shows a muted, translated "empty" label in its place (question 7).
  Desktop and web: `libs/srs-react/src/lib/lessons/lesson-card-field-text-diff.tsx`; the phone:
  `apps/mobile/src/lesson/typed-answer.tsx`. Both read the learning settings the lesson already loads
  (`getSettingsQuery("learning")`). Remove `isTypedAnswerCorrect`.
  `docs/specs/LESSONS.md` (§Field Operations) states the options' effect, the marks, and the empty label;
  run `bun run gen:help`.
  Constraints: the marks differ by decoration, not only by color (question 4); on the phone use only styles
  Android renders (no `textDecorationStyle`); theme tokens only (`agents/CSS.md`); card preview follows, since it
  renders as a lesson.
  Done when: `bunx nx test @koloda/srs-react` and `bunx nx test @koloda/mobile` cover a match, each mark, `"off"`,
  and both empty cases; `bun run typecheck`; `bun run check:docs`.
  Device and browser checks listed for the human (`agents/VERIFY.md`).
  Commit: Show the typed-answer diff in lessons
  Depends on: 2

- [x] 4. Add the typed-answer options to the learning settings forms and the assistant
  Goal: a Typed answers section in learning settings, on desktop and web
  (`libs/settings-react/src/lib/settings-learning.tsx`) and on the phone
  (`apps/mobile/src/components/settings-learning.tsx`): Diff (off, by character, by word) and four switches,
  Case, Accents, Punctuation, Inner whitespace, each labelled as "counts as a mistake".
  The assistant's `change_settings` covers the five options (`libs/ai/src/lib/settings-changes.ts`).
  Translations in every locale (`agents/I18N.md`).
  `docs/specs/LEARNING-SETTINGS.md` and `docs/specs/ASSISTANT-SETTINGS-CHANGES.md` describe them;
  run `bun run gen:help`.
  Constraints: the section follows the form's existing pattern, including pristine-field refresh from sync.
  Done when: form tests on both hosts save each option and refresh a pristine one from a synced value;
  `libs/ai` tests accept and apply a change to each option; `bun run typecheck`; `bun run check:docs`.
  Commit: Add the typed-answer options to learning settings
  Depends on: 1

## Outcome

Shipped all four Plan items, plus two fix commits from self-review:
a test for a typed answer too long to align, and keeping an unused exported type private (knip).
After submit, a wrong typed answer marks wrong, extra, and missing text by character (the default) or by word,
each with its own decoration as well as the error color; the correct value stays below, unmarked (questions 1, 2, 4).
A blank answer or a blank correct value shows a muted "empty" label (question 7).
A new learning setting, `typedAnswer`, holds the diff style and whether case, accents, punctuation,
and inner spaces count as a mistake (question 3).
Both settings screens and the assistant's `change_settings` edit it (question 5).
It syncs as its own field group, added in place at schema 1 since no synced data exists yet (question 8);
Rust mirrors only the setting keys (question 6).

`bun run check:push` passed on the tip, its TypeScript track re-run after the knip fix.
No app, e2e suite, or emulator ran; `tasks/DEFERRED.md` records the unrun checks.

Spec: docs/specs/LESSONS.md, docs/specs/LEARNING-SETTINGS.md, docs/specs/ASSISTANT-SETTINGS-CHANGES.md
Review: not run — self-review only, blocking 2 (agents/TESTING.md, untested long-answer fallback; knip unused export)
Change rounds: 0
