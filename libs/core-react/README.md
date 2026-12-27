# @koloda/core-react

Shared React infrastructure: the `Queries` contract, TanStack Query key factory,
global Jotai atoms, and hotkey registration hooks.
No feature screens and no concrete DB backends.

## Where it sits

Consumed by `@koloda/app-react`, `@koloda/srs-react`, `@koloda/assistant-react`, `@koloda/settings-react`,
`@koloda/ai-react`, `@koloda/ui` (form/overlay/titlebar hotkeys), and the apps.
Each app sets `queriesAtom` and `aiRuntimeAtom` with its own implementations before the first render.
Depends on `@koloda/app`, `@koloda/srs`, `@koloda/ai`, and `@koloda/settings`, mostly for types.
At runtime it takes `AppError`, the interface and hotkey defaults, the hotkey validation,
and the timestamp and number formatting from `@koloda/app`, and the media sniffing and size caps from `@koloda/srs`.
Web implements `Queries` with `@koloda/db-sqlite`; desktop implements it via Electron `invoke` → `koloda`.
The phone implements the part of it that its screens call, over the UniFFI façade → `koloda`.

## Architectural Map

- Query contract: `queries.ts` — `Queries` (settings, conversations, algorithms, templates, decks,
  cards, lessons, reviews, attachments, AI profiles) and `queriesAtom`.
- Query keys: `query-keys.ts` — centralized key builders, their invalidation prefixes, and `AppStatus`;
  `cache-refresh.ts` — `DataKind`, the table from a changed kind to the query prefixes that read it, and
  `refreshKinds`, which sync, the lesson close, and the assistant call;
  `hooks/use-write-mutation.ts` — `useWriteMutation`, a mutation that refreshes its kinds when it succeeds
  (`docs/decisions/CACHE-REFRESH.md`).
- Atoms: `atoms.ts` — scheme, themes, motion, date and time formats, language, default algorithm and template,
  `aiProvidersAtom`, `appEntryAtom`;
  `ai-runtime.ts` — `aiRuntimeAtom` (host-injected `AIRuntime`; the AIRuntime seam);
  `attachment-from-url.ts` — `addAttachmentFromUrlAtom` (set only by the desktop app);
  `sync.ts` — `syncQueriesAtom`, the sync engine's calls, and `fetchedAttachmentsAtom`, the card media it downloaded
  (both set only by the desktop app);
  `optimizer.ts` — `optimizerQueriesAtom`, FSRS optimization runs and apply (set by the desktop and mobile apps);
  `onboarding.ts` — `onboardingAtom`, the device's onboarding state (the setup screens and the lesson dialog write it).
- Card files: `card-files.ts` — which files a card takes and where each is stored, and `addMediaFileAtom` and
  `cardMediaUrlAtom` (both set only by the desktop app);
  `image-files.ts` — `readImageFile`, the image checks that the card editor and the assistant composer share.
- Hotkeys: `hooks/use-app-hotkey.ts` — registration via TanStack Hotkeys;
  `use-hotkeys-status.ts` — runtime scope holds; `use-hotkeys-settings.ts` — the user's bindings.
- Misc: `hooks/use-timestamp-formatter.ts` (dates and times in the user's formats),
  `hooks/use-number-formatter.ts` (numbers in the interface language),
  `utility.ts` (`dispatchReducerAction`).

### Does NOT own (prevent scope creep)

- Concrete query implementations — each app's `queries.ts`
- UI primitives / layout chrome — `@koloda/ui` (may call these hotkey hooks; that is intentional)
- SRS / assistant / settings feature UI — `@koloda/srs-react`, `@koloda/assistant-react`, `@koloda/settings-react`
- DB repos or schema — `@koloda/db-sqlite`, `koloda`

## Read next

- `docs/decisions/TS-RUST-DOMAIN-MIRRORING.md` (§Persistence owners)
  — why each app injects a different `Queries` backend
- `agents/ADD-HOTKEY.md` — `useAppHotkey` patterns
- `docs/specs/HOTKEYS.md` — hotkey behavior
- `docs/specs/INTERFACE-SETTINGS.md` — the interface settings the atoms carry
