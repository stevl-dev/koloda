# @koloda/app-react

Application shell: TanStack Router tree, primary nav layout, global sync, and global hotkey wiring.
Composes feature screens from `@koloda/srs-react`, `@koloda/assistant-react`,
and `@koloda/settings-react`; does not own SRS domain, assistant conversation state, or settings forms.

## Where it sits

Consumed by `apps/web` and `apps/electron-react` (import `routeTree`).
Depends on `@koloda/app`, `@koloda/settings`, `@koloda/srs-react`, `@koloda/assistant-react`,
`@koloda/settings-react`, `@koloda/core-react`, and `@koloda/ui`.
Each app must set `appEntryAtom` before routes render and inject its `Queries` implementation.

## Architectural Map

- Shell: `components/app.tsx` — primary/secondary nav; mounts `useGlobalSync`, `useAppHotkeys`,
  `useAttachmentSweep` (the only trigger of card and conversation file cleanup), `useConversationSaveHost`,
  and `useAssistantEngineHost`.
- Providers: `app-providers.tsx` — root provider composition (Jotai, TanStack Query, Lingui, router)
  and i18n activation.
- Routes: `routes/` — file-based TanStack routes (dashboard, statistics, decks, algorithms, templates,
  AI, settings); `routeTree.gen.ts` is generated.
  Settings → Sync and its link exist only when the host sets `syncQueriesAtom`.
- Global sync: `hooks/use-global-sync.ts` — settings rows → Jotai atoms (scheme, themes, motion, date and time
  formats, default algorithm and template) and `<html lang>`.
  It does not take the language from the saved row: the device language wins.
- Global hotkeys: `hooks/use-app-hotkeys.ts` — the navigation scope and the app-wide ui hotkeys;
  feature scopes live in feature components.
- Deck move: `hooks/use-move-deck.ts` — the decks route's drag to another parent; it reads the deck fresh first.
- Page title: `hooks/use-title.ts` — joins the matched routes' loader titles; the root route calls it.
- Assistant app links: `hooks/use-assistant-app-links.ts` — maps a `koloda:` link target to its route for the AI route.
- Assistant settings changes: `components/app.tsx` passes `showSavedSettings` from `@koloda/settings-react` to
  `useSettingsChangeHandler` from `@koloda/assistant-react`, so the open app shows a setting the assistant saved.
- Locales: `locales/` — Lingui `.po` catalogs for the shell.

### Does NOT own (prevent scope creep)

- SRS domain logic — `@koloda/srs`
- Assistant conversation store / run orchestration — `@koloda/assistant-react`
- Global settings screens / setup pickers — `@koloda/settings-react`
- UI preference wiring (scheme, themes, motion) and its `localStorage` cache — `@koloda/settings-react`
- DB repos or schema — `@koloda/db-sqlite`, `koloda`
- Provider HTTP — `@koloda/ai`
- Layout primitives — `@koloda/ui`

## Read next

- `agents/LAYOUT.md` — route layout patterns
- `agents/I18N.md` — extract/compile workflow
- `agents/ADD-HOTKEY.md` — adding a hotkey (what no test catches, traps)
- `agents/ADD-AI-PROVIDER.md` — provider form files in settings-react
- `agents/ADD-COLOR-THEME.md`
