# Lesson answer timer

Grading records how long the card was on screen, capped at one hour (`docs/specs/LESSON-SESSION.md` §Grading).
The clock starts when the card appears and stops at the grade
(`libs/srs-react/src/lib/lessons/lesson-reducer.ts`).
Nothing shows it during the lesson.
Anki shows an optional timer on the card, and stops counting at a maximum answer time, 60 seconds by default.

## Shape

- A timer on the lesson card, counting from when the card appears.
- It shows the same time the review records, so the two never disagree.
- It can be turned off.
- No schema change: the setting is a new key in settings JSON.

## Open questions

- Interface settings (per device) or learning settings (synced).
  Showing a timer is a display preference, which points to interface settings.
- Whether it stops at submit or keeps going until the grade, as the recorded time does.
- A maximum answer time: a lower cap than one hour, as a learning setting, so a card left on screen
  does not skew the time statistics.
  The timer would stop at the cap.
- Whether time spent with the app in the background or the phone locked counts.
- Motion: a ticking number under reduced motion, and on the phone.
