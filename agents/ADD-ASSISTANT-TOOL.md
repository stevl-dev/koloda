# Adding a New Assistant Tool

Ask for the tool's name (snake_case wire id), purpose, input, output, and kind if they were not given.
Read `docs/specs/ASSISTANT-DATA-ACCESS.md` and `docs/specs/ASSISTANT-TOOL-ACTIVITY.md` first.

Add a spec entry in `libs/ai/src/lib/assistant-tools.ts` and a branch in `assistant-tool-executor.ts`,
then copy the closest tool.
Request wiring derives the tool names from `ASSISTANT_TOOL_SPECS`.

## Kinds

- **Read** (`list_decks`): returns bounded data; writes no run cards or write targets.
- **`propose_*`** (`propose_cards`): content for the user to review, mapped onto the run; not a write.
- **Direct write** (`add_deck`): writes at once through the product's own host command.
  It needs a product rule with validation and undo in the data-access spec.

## Invariants

- Data access is always on: no consent prompt, access mode, or setting.
- The model discovers data through tool calls; no snapshot goes into the system prompt or the request.
- Card bodies are field-title and text pairs; no card ids unless the product needs them.
- Card content never persists without review.
- `libs/ai` does no I/O: it calls `AssistantToolDataSource`.
  A binder only adapts the host's call shape; logic the hosts would repeat goes in the executor.
  Web, Electron, and phone binders change together.
- A list that is cut off reports the true total; respect the budgets next to the specs.

## What nothing catches

- Both specs above, and `bun run gen:help` after editing them.
- The activity label (`libs/ai-react/src/lib/ai-tool-activity-text.ts`), summary, and icon.
  An unlabeled tool shows its protocol id, and no test fails.
- The prompt in `libs/ai/src/lib/prompts.ts`, when the model must call the tool instead of asking the user.
- The data-access row in `agents/ASSISTANT-MAP.md`, if the main files change.

## Traps

- `propose_*`: drop an invalid item without failing the call, when that is the product rule.
  Parse the full output before truncating what the run stores.
  An empty accept sets no write target, and the first target wins for the run.
- Direct write: validate before writing, so a failure leaves no row.
  Refresh the caches the hand-made mutation refreshes, from the app shell on recorded success
  (`add-deck-query-invalidation.ts`); `libs/ai` and the binders have no `QueryClient`.
- Tool traffic stays out of follow-up model history.
