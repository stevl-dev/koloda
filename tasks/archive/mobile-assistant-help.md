# Mobile assistant help

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/I18N.md, agents/TASKS.md, agents/ASSISTANT-MAP.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, agents/DECISIONS.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, docs/specs/ASSISTANT-DATA-ACCESS.md, docs/specs/ASSISTANT-MESSAGES.md, docs/specs/ASSISTANT-CONVERSATIONS.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, libs/ai/README.md, libs/assistant-react/README.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md
Flow: local

## Intent

Give each app's assistant help that describes that app's screens, and let the phone open `koloda:` links.
This takes the `tasks/DEFERRED.md` handoff "teach the assistant the phone's screens", and the app links part of
"bring the rest of the assistant to the phone", both read at `f0930258`.

Done when the app does the following.
The device checks that confirm it run outside this task.

- Asked where a screen or setting is, the assistant on the phone names the phone's places, such as the Lessons tab or
  More → Presets, and links to them.
  It does so without first calling `get_app_info`, because the phone's help describes only the phone.
- On desktop and in the web demo, the assistant's help no longer contains the specs' `## Mobile App` sections,
  so it does not name phone screens there.
- A `koloda:` link in a reply on the phone opens its screen; Back returns to the conversation.
  A target the phone has no screen for, such as `settings/hotkeys`, shows as plain text.

What the code holds at `f0930258`:

- `tools/generate-help-corpus.ts` reads every `.md` in `docs/specs/` and `docs/help/` into one module,
  `libs/ai/src/lib/help-corpus.generated.ts` (`HELP_TOPIC_IDS`, `HELP_TOPICS`).
  A topic's id is its file name, lowercased, without `.md`; two sources with one id fail the generator.
  `tools/docs.test.ts` checks the module is fresh and each topic is within 16 KB.
- `libs/ai/src/lib/help-corpus.ts` imports that module statically: `HELP_TOPIC_INDEX` and `readHelpTopic`.
  `assistant-tools.ts` bakes `HELP_TOPIC_INDEX` into the `read_help_topic` description and `z.enum(HELP_TOPIC_IDS)`
  into its input; `SETTINGS_SECTION_HELP_TOPICS` is typed against `HELP_TOPIC_IDS`.
  `assistant-tool-executor.ts` calls `readHelpTopic`.
- Tools are bound in `chat-stream.ts` through `bindAssistantTools({ names, execute })`, from the request's `tools`
  and `executeTool`.
  Each host builds its executor: web `apps/web/src/app/ai-runtime.ts`, desktop `apps/electron/src/ai-ipc.ts`
  (`createChatToolExecutor`), mobile `apps/mobile/src/host/ai-runtime.ts` (`createMobileToolExecutor`).
- `@koloda/ai` has two package entries, `.` and `./app-error`; Metro does not tree-shake, so the phone bundles
  whatever `.` exports.
- `docs/help/APP-MAP.md` (2 KB) describes the desktop screens and their link targets, and says Sync is desktop only,
  which is no longer true.
  The specs' `## Mobile App` sections already say what the phone does differently.
  `docs/specs/INTERFACE-SETTINGS.md:67`, outside its Mobile App section, points at §Mobile App.
- Link targets are host-independent (`libs/ai/src/lib/app-links.ts`, `parseAppLinkTarget`): ten screens plus
  `deck/<id>`, `template/<id>`, and `algorithm/<id>`.
  Desktop and web map them to routes in `libs/app-react/src/lib/hooks/use-assistant-app-links.ts`.
- The phone strips links: `apps/mobile/src/components/assistant-chat.tsx` renders a reply through
  `replaceAppLinksWithText` and `CardMarkdown` (`apps/mobile/src/cards/card-markdown.tsx`), whose links open only
  web addresses.
- `docs/specs/ASSISTANT-DATA-ACCESS.md` (16370 bytes) and `docs/specs/ASSISTANT-CONVERSATIONS.md` (16276 bytes)
  are at the 16 KB help topic limit.

## Scope

In:

- Two help corpora, desktop (shared by the web demo) and mobile, each in its own generated module and package entry,
  so a host bundles only its own.
- The desktop corpus leaves out each spec's `## Mobile App` section; the mobile corpus keeps it.
- Phone variants of help topics in `docs/help/mobile/`, replacing the shared topic with the same id in the mobile
  corpus; the first is the phone's app map.
- Each host passing its corpus to the tool executor and to the `read_help_topic` definition.
- Opening `koloda:` links in the phone's replies.
- Updating `docs/decisions/SPECS-AS-ASSISTANT-HELP.md`, `docs/specs/ASSISTANT-DATA-ACCESS.md`,
  `docs/specs/ASSISTANT-CONVERSATIONS.md` (§Mobile App), `libs/ai/README.md`, `agents/ASSISTANT-MAP.md`,
  `agents/INDEX.md` (the help topic row), and `apps/mobile/README.md` (§Device checks) with each change.
- At Archive:
  - Remove the handoff "teach the assistant the phone's screens" from `tasks/DEFERRED.md`.
  - Narrow the handoff "bring the rest of the assistant to the phone" by app links.
  - Widen the handoff "build the mobile app at the tip and run the device checks" to the checks this task adds.

Out:

- Leaving desktop-only topics, such as hotkeys or assistant settings, out of the phone's help.
  The phone's map says which screens it lacks.
- Phone variants of any topic but the app map.
- Mentions, attachments, and the rest of the parity handoff.
- iOS, and any device check.

## Open questions

- [x] 1. How does the assistant know which app's screens to name? — each app ships its own help, decided 2026-11-30.
  The model reads `app-map` as before, and the host serves its own version; no extra tool call or prompt line.
- [x] 2. Does the desktop corpus drop the specs' `## Mobile App` sections? — yes, decided 2026-11-30.
- [x] 3. Does this task open `koloda:` links on the phone? — yes, decided 2026-11-30.
  The phone's map gives the targets, so the links belong with it.

## Plan

Every item's Done when also includes these passing: `bun run typecheck`, `nx run @koloda/ai:test`,
`nx run @koloda/mobile:test`, `npx expo export --platform android` in `apps/mobile`, and `bun run check:push`.
An item that edits a spec or a help topic regenerates the corpora (`bun run gen:help`).
An item that changes user-visible mobile behavior updates `apps/mobile/README.md` (§Device checks) to match.
No item runs a device check.
A single-file Jest run in `apps/mobile` does not exit on its own; pass `--forceExit`.

- [x] 1. Give each app its own assistant help
  Goal: the generator writes a desktop and a mobile corpus, and each host's assistant reads its own.
  `tools/generate-help-corpus.ts` writes two modules in `libs/ai/src/lib/`, one per corpus.
  Both read `docs/specs/` and `docs/help/`.
  The desktop corpus leaves out every `## Mobile App` section with its subsections.
  The mobile corpus adds `docs/help/mobile/`, whose topic replaces the shared topic with the same id; an id two
  sources of one corpus share otherwise still fails.
  The generator fails when desktop text it keeps cites a section it left out; move such a pointer into the spec's
  Mobile App section, as `docs/specs/INTERFACE-SETTINGS.md:67` needs.
  A `HelpCorpus` value carries a corpus's topics, its index, and its ids; `readHelpTopic` takes one.
  The `read_help_topic` description and input enum come from the corpus the host passes, as does the executor's
  read; keep `SETTINGS_SECTION_HELP_TOPICS` checked against the shared ids.
  Each corpus is a package entry of `@koloda/ai` of its own, and `.` exports neither, so the phone bundles only the
  mobile one.
  Web and desktop pass the desktop corpus, mobile the mobile one.
  `tools/docs.test.ts` checks both modules are fresh and keeps the 16 KB check per source file.
  Update `docs/decisions/SPECS-AS-ASSISTANT-HELP.md` (two corpora, what each holds, and why: each app's assistant
  names its own screens without asking which app it is in), `docs/specs/ASSISTANT-DATA-ACCESS.md` (the help each app
  reads), `libs/ai/README.md`, `agents/ASSISTANT-MAP.md`, and `agents/INDEX.md` (the help topic row names
  `docs/help/mobile/`).
  `docs/specs/ASSISTANT-DATA-ACCESS.md` is at the 16 KB limit, so its edit must not grow it past.
  Constraints: `tools/`, `libs/ai`, the three host binders, the docs named; no change to what a tool returns besides
  the help text.
  Done when: generator tests cover dropping a Mobile App section with its subsections, a mobile variant replacing a
  shared topic, a duplicate id in one corpus failing, and a dangling pointer to a dropped section failing.
  `libs/ai` tests cover `readHelpTopic` over a given corpus and the tool description listing that corpus's topics.
  A mobile host test checks a `read_help_topic` call returns the mobile corpus's text.
  Commit: Give each app its own assistant help
  Depends on: none
  Note: a host passes its corpus twice, as the data source's `help` for the executor and as the chat request's
  `helpCorpus` for the tool definition, which `helpTopicSpec` builds.
  `docs/specs/INTERFACE-SETTINGS.md` lost its pointer outright: its Mobile App section already covers the scheme.
  `docs/specs/ASSISTANT-DATA-ACCESS.md` now sits at exactly 16384 bytes, the limit.

- [x] 2. Open app links in the phone's assistant replies
  Goal: a `koloda:` link in a reply on the phone opens its screen, as `docs/specs/ASSISTANT-MESSAGES.md`
  (§Message Content) says for desktop.
  The phone pushes the screen onto the stack, so Back returns to the conversation.
  Targets map to the phone's routes: `dashboard` → the Lessons tab, `decks` → the Decks tab, `algorithms` and
  `templates` → More → Presets and More → Templates, `assistant` → the Assistant tab, `settings/interface`,
  `settings/learning`, `settings/ai`, and `settings/sync` → those Settings pages, `deck/<id>` → that deck's cards,
  `template/<id>` and `algorithm/<id>` → the template and preset editors.
  `settings/hotkeys` and any target `parseAppLinkTarget` rejects show as plain text.
  A link to a deleted deck, template, or preset opens a screen that says it was not found; make the phone's screens
  say so if one does not.
  `CardMarkdown` gains an optional app link handler for `koloda:` links; without it, lessons and cards behave as
  before.
  Drop `replaceAppLinksWithText` from `assistant-chat.tsx` and its WHY comment.
  Update `docs/specs/ASSISTANT-CONVERSATIONS.md` (§Mobile App): links open, and the leave-out bullet goes.
  It is at the 16 KB limit, so the edit must not grow it past.
  Add the device checks.
  Constraints: `apps/mobile` and the spec; desktop and web unchanged.
  Done when: component tests cover a screen link and an entity link navigating with a mocked router, a
  `settings/hotkeys` link and a malformed target showing as text, and `CardMarkdown` without the handler leaving a
  `koloda:` link inert.
  Commit: Open app links in the phone's assistant replies
  Depends on: none
  Note: targets map to routes in `apps/mobile/src/components/app-links.ts`; the conversation route pushes them, as it
  already pushes Settings → AI.
  Only the deck screen lacked a deleted notice; it reuses `mobile.decks.missing`, so no new strings.
  The phone's link rule went into `docs/specs/ASSISTANT-CONVERSATIONS.md` (§Mobile App), not
  `docs/specs/ASSISTANT-MESSAGES.md`, so the desktop help stays free of it; that spec now sits 1 byte under the
  16 KB limit.

- [x] 3. Describe the phone's screens in its assistant help
  Goal: `docs/help/mobile/APP-MAP.md` replaces `app-map` in the mobile corpus.
  It follows `docs/help/APP-MAP.md`'s shape: navigation (the Lessons, Decks, Assistant, More, and Settings tabs; More
  holds Presets and Templates), then each screen, its link target, and the spec that covers it, pointing at the
  specs' Mobile App sections.
  It says what the phone lacks: hotkeys and assistant settings, with no link for either.
  Fix `docs/help/APP-MAP.md`'s Sync line: sync is in the desktop and mobile apps, and the web demo shows its link as
  text.
  Add the device check: asked where a setting is, the assistant on the phone names and links the phone's place.
  Constraints: docs, the regenerated corpora, `apps/mobile/README.md`.
  Done when: a `libs/ai` test checks the mobile corpus's `app-map` is the phone's and the desktop corpus's is not.
  Commit: Describe the phone's screens in its assistant help
  Depends on: 1, 2
  Note: `apps/mobile/src/components/app-links.test.ts` also checks that every target the phone's map names opens on
  the phone, and that every screen the phone opens is named.

## Outcome

Each app's assistant reads help about its own screens.
On the phone it names and links the phone's places, and a `koloda:` link in a reply opens its screen.

What shipped:

- Two help corpora from one generator: desktop, shared by the web demo, without the specs' Mobile App sections,
  and mobile, with them and with `docs/help/mobile/` topics in place of the shared ones.
  Each is its own `@koloda/ai` entry, and each host passes its own to the executor and the chat request.
- The phone's app map, `docs/help/mobile/APP-MAP.md`, and a fixed Sync line in the desktop map.
- App links in the phone's replies, mapped to its routes in `apps/mobile/src/components/app-links.ts`;
  Hotkeys and unknown targets show as text.
- The deck screen says a deleted deck no longer exists.
- `docs/decisions/SPECS-AS-ASSISTANT-HELP.md` rules on the two corpora.

Deviations from the plan:

- Item 1 dropped the pointer in `docs/specs/INTERFACE-SETTINGS.md` instead of moving it; its Mobile App section
  already covers the scheme.
- Item 2 put the phone's link rule in `docs/specs/ASSISTANT-CONVERSATIONS.md` (§Mobile App) only, so the desktop help
  stays free of it, and reused the existing deck missing message.
- Item 3 added a mobile test that the phone's map and its routes agree.
- One self-review commit fixed `agents/ADD-ASSISTANT-TOOL.md` and dropped a dead guard in the generator.

`bun run check:push` passed at `b77ec359`; `npx expo export --platform android` passed after each item.
Not verified on a device: whether Back returns to the conversation after a link opens a tab screen.
`docs/specs/ASSISTANT-DATA-ACCESS.md` and `docs/specs/ASSISTANT-CONVERSATIONS.md` now sit at the 16 KB help limit.

Spec: docs/specs/ASSISTANT-CONVERSATIONS.md, docs/specs/ASSISTANT-DATA-ACCESS.md, docs/specs/INTERFACE-SETTINGS.md
Review: blocking 1 (CODE-STYLE §Change Discipline), nit 1 (CODE-STYLE §Change Discipline)
Change rounds: 0
