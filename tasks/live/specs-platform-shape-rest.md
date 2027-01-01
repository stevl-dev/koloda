# Four more specs in shared and per-app sections

Status: draft
Guides: agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, agents/DECISIONS.md, agents/TESTING.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, docs/decisions/APP-ROLES.md
Flow: local

## Intent

`tasks/archive/specs-platform-shape.md` gave six specs one shared part, then `## Desktop and Web` and `## Mobile App`.
Four more state shared rules in desktop words, which the phone's assistant reads as its own help.
Two of them had no room under the 16 KB limit of a help topic.
The limit measured the source file, which no assistant reads whole once it has both app sections.

Done when:

- the limit holds for each topic as each app's assistant reads it;
- `SYNC.md`, `AI-PROVIDERS.md`, `ASSISTANT-CONVERSATION-LIST.md`, and `ASSISTANT-MESSAGES.md` have the shape that
  `agents/FUNCTIONAL-SPECIFICATIONS.md` (§Shape) describes, and no app behaves differently;
- every rule of the old text is still stated, and each one whose reach changed was checked against the code;
- `bun run check:changed` passes.

## Scope

In:

- The size check in `tools/docs.test.ts`, and its line in `docs/decisions/SPECS-AS-ASSISTANT-HELP.md`.
- The four specs, and the pointers in other specs, help topics, and code comments that the moves leave wrong.
- The phone's message rules in `ASSISTANT-CONVERSATIONS.md` (§Mobile App), which move to `ASSISTANT-MESSAGES.md`.

Out:

- Any change to an app. Where an app does not do what its spec says, the difference is recorded here.
- Every other spec: each takes the shape when its shared text next changes.

## Open questions

- [x] Is the limit lifted? — no: it bounds what one help read costs a run.
  It stays at 16 KB and measures each app's topic instead of the source file.

