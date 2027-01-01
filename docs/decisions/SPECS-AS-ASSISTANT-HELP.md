# Specs as Assistant Help

## Ruling

- The specs in `docs/specs/` and the topics in `docs/help/` are the assistant's help corpus.
  Every file in either directory is a topic; there is no allow-list.
- Each app's assistant reads a corpus of its own, so it names its own screens without asking which app it is in.
  - The desktop corpus, which the web demo shares, leaves out each spec's `## Mobile App` section.
  - The mobile corpus leaves out each spec's `## Desktop and Web` section.
    A topic in `docs/help/mobile/` replaces the shared topic of the same id, and only there.
  - A corpus must not point at a section it leaves out, subsections included; the generator refuses one that does.
- Each corpus ships inside its app as a generated module, `libs/ai/src/lib/help-corpus-desktop.generated.ts`
  or `libs/ai/src/lib/help-corpus-mobile.generated.ts`.
  So its text reaches the user and the AI provider.
  Each is a package entry of its own (`@koloda/ai/help/desktop`, `@koloda/ai/help/mobile`), and the root entry
  exports neither, so an app bundles only its own.
  The host passes its corpus to the assistant's tools.
- A change to a spec or a help topic regenerates both modules with `bun run gen:help` in the same commit.
  `bun run check:docs` fails when either is stale.
- A topic stays within 16 KB in each app's corpus; `bun run check:docs` fails past it.
  The source file may be larger, since no assistant reads the other app's section.
  Split a spec that outgrows it, as `agents/FUNCTIONAL-SPECIFICATIONS.md` (§Adding, updating, splitting) says.
- Specs are still written for developers.
  Do not reword a spec for the assistant.
  What a learner needs that a spec does not hold goes in `docs/help/`.
- A help topic follows the spec rules for pointers and one home per rule: it points at a spec rather than restating it.
  It has no Scope, What it is, or Core model; it opens with a title and one summary sentence.
- `libs/ai` stays I/O-free: `tools/generate-help-corpus.ts` reads the files, not the app.

## Why

The specs already describe every behavior the user can ask about, and they stay true because code changes with them.
A second, user-facing help set would drift from them.
Generating a checked-in module keeps the text available on every host,
since the packaged desktop app ships no repository files.
A corpus per app lets the help say where things are in that app; one shared corpus made the phone's assistant
answer with desktop places.

## Applies when

- A change adds, renames, splits, or edits a file in `docs/specs/` or `docs/help/`.
- A change touches the generator, the generated modules, or the `read_help_topic` tool.

## Rejected designs

- No separate user-facing help set — it would restate the specs and drift from them.
- No guide baked into the system prompt — it costs tokens on every run, and a custom prompt replaces it.
- No search tool, keyword or embeddings — the corpus is small and its topics are clearly split.
- No help prose generated from the specs — it would be a second text to review and keep true.
- No app kind sent to the model to pick between two maps — every answer about a place would cost a tool call or
  depend on the prompt, which a custom prompt replaces.
