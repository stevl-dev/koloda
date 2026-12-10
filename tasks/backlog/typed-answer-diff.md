# Typed-answer diff and matching options

After submit, a typed answer shows all green or all red, with the correct value below it when wrong
(`docs/specs/LESSONS.md` §Field Operations).
The match ignores surrounding whitespace and letter case (`isTypedAnswerCorrect` in `libs/srs/src/lib/lessons.ts`).
Desktop renders it in `libs/srs-react/src/lib/lessons/lesson-card-field-text-diff.tsx`,
the phone in `apps/mobile/src/lesson/typed-answer.tsx`.
Anki shows a character-level diff of the typed and the correct answer.

## Shape

New options in learning settings, one global set that syncs (`docs/decisions/STORAGE-BUCKETS.md`):

- **Diff style**: off (today's view), by character, or by word.
- **Case**: whether letter case counts as a mismatch.
- **Accents and punctuation**: whether diacritics (é and e) and punctuation count as a mismatch.
- **Inner whitespace**: whether extra or missing spaces inside the answer count.

The matching options decide both the correct/incorrect verdict and what the diff marks.
A difference the options ignore is not highlighted.
The defaults keep today's verdict: case and surrounding whitespace ignored.

New keys in `settings.learning` JSON, mirrored in `libs/app/src/lib/settings-learning.ts` and
`crates/koloda/src/domain/settings_learning.rs`.
No schema change and no new sync field group.
Learning settings are not part of templates, so card variants do not reshape them.

## Open questions

- How the diff reads: missing, extra, and wrong characters marked separately, as Anki does, or one mismatch mark.
- Whether the diff replaces the correct value below the answer, or sits next to it.
- Accents and punctuation as one option or two.
- Colors that read in every theme, and a mark that does not rely on color alone.
- Whether the assistant's settings changes (`libs/ai/src/lib/settings-changes.ts`) cover the new options.
- Per-template overrides, such as strict matching for a spelling deck, wait for card variants.
- How the result shows an empty correct value.
  A type item on an empty optional text field is still asked (task `lesson-skip-empty-fields`), and a blank answer
  matches it, but the result shows an empty green line, or red text over an empty correct value.
  Both need a visible marker, such as "(empty)".
