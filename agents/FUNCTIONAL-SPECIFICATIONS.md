# Functional Specifications

A spec in `docs/specs/` is the source of truth for product behavior, and changes with the code.

## What a Spec Is Not

No file paths, type names, or persistence field names; no migration history or debounce timings;
no how-to for changing the code; no UI chrome or layout unless the layout is the behavior.
It says what the user sees, does, and experiences, including what does not happen.

## One Home per Rule

Each rule lives in one spec; others point at it: `TEMPLATES.md (§Locking)`.
One deliberate exception: DECKS.md, TEMPLATES.md, and ALGORITHMS.md each repeat the title rule, the notes rule,
and the add-dialog success link. Change all three together.

## Shape

- **Scope** names what is covered and which sibling owns the rest, so a task can load one spec.
- **Core model** is a glossary and this spec's `### Relationships`, not a recap of later sections.
- Organize by concept, with failure and boundary cases beside the happy path, never in an "Edge Cases" section.
- List concrete values one per item, and state the default separately.
- When apps differ, the spec ends with `## Desktop and Web`, then `## Mobile App`. Both headings are exact:
  each app's help leaves out the other's section (`docs/decisions/SPECS-AS-ASSISTANT-HELP.md`).
- Everything before them holds in every app, and names no screen, control, key, or gesture that only some apps have.
- A rule that differs is stated in each of the two sections, not in one as an exception to the other.
  A section also says what its app leaves out.
- A difference between the web demo and the two products stays beside its rule and names the app.
  So does one between Android and iOS, inside Mobile App.
- A spec not yet in this shape takes it when its shared text next changes.
  One whose feature the phone lacks keeps its desktop words instead, and says that the phone lacks it.
- Title Case headings lowercase only a, an, the, and, or, but, on, to, of, in, for, at, by. Do not invent anchors.

## Adding, updating, splitting

Update the spec that owns the concept.
Add one when a concept has its own lifecycle, model, and boundary, and point its siblings at it.
Split one that is home to two unrelated models.
Then replace restated copies of any moved rule with pointers.
