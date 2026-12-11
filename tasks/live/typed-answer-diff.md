# Typed-answer diff and matching options

Status: draft
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/CSS.md, agents/I18N.md, agents/RUST.md, agents/VERIFY.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, docs/decisions/STORAGE-BUCKETS.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, docs/specs/LESSONS.md, docs/specs/LEARNING-SETTINGS.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md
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

- learning settings hold four new options, one global set that syncs:
  - **Diff style**: off (today's view), by character, or by word;
  - **Case**: whether letter case counts as a mismatch;
  - **Accents and punctuation**: whether diacritics (é and e) and punctuation count as a mismatch (question 3);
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
  No schema change and no new sync field group (`docs/decisions/STORAGE-BUCKETS.md`).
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

- [ ] 1. How does the diff read: missing, extra, and wrong characters marked separately, as Anki does,
  or one mismatch mark? — open
- [ ] 2. Does the diff replace the correct value below the answer, or sit next to it? — open
- [ ] 3. Are accents and punctuation one option or two? — open
- [ ] 4. Which colors read in every theme, and which mark does not rely on color alone? — open
- [ ] 5. Do the assistant's settings changes (`libs/ai/src/lib/settings-changes.ts`) cover the new options?
  They list the `learning.*` keys today. — open
- [ ] 6. Does the TS–Rust mirror need only the setting keys, or also the comparison?
  No Rust code compares typed answers at `8b5480b4`. — open
- [ ] 7. How does the result show an empty correct value or an empty answer, for example "(empty)"? — open

## Plan

To be written once the open questions are answered (`agents/IMPLEMENTATION-PLAN.md`).

## Outcome
