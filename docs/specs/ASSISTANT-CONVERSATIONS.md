# Assistant Conversations

## Scope

Covers runs, conversation history, persistence, restore, error handling, retry, and revert.
Does not cover creating a conversation, the list, naming, working and unread indicators, clone, or delete.
Those are covered by ASSISTANT-CONVERSATION-LIST.md.
Which profile, model, and parameters a conversation uses, and the model picker,
are covered by ASSISTANT-AI-PROFILE-STATE.md.
Does not cover deck management, AI provider configuration, or assistant settings (prompt templates and temperature).
Those prompt and temperature preferences are covered by ASSISTANT-SETTINGS.md.
Does not cover the streaming transport layer.
Card proposal display, selection, and add are covered by ASSISTANT-CARD-GENERATION.md.
How the model reads decks is covered by ASSISTANT-DATA-ACCESS.md.
Message display is covered by ASSISTANT-MESSAGES.md.

## What it is

A conversation is a single threaded interaction between the user and the AI.
Each conversation has a history of messages and AI runs, and its own unsent prompt.
Creating, naming, listing, cloning, and deleting a conversation is covered by ASSISTANT-CONVERSATION-LIST.md.

Every new run is chat.
The model may propose cards during that run.

## Core model

- **Conversation** — one thread with its messages, runs, AI profile state, and unsent prompt
- **Message** — one half of an exchange; every user message is paired with an assistant message
- **Run** — one AI request with a lifecycle: streaming, then success, failed, canceled, or interrupted
- **AI profile state** — the profile, model, and model parameters; see ASSISTANT-AI-PROFILE-STATE.md
- **Write target** — the deck and template an accepted proposal targeted; kept per run
- **Prompt input** — the unsent composer text and attached files for this conversation
- **Revert state** — hides messages from a past user message onward; see §Revert State

### Relationships

- A user message, its assistant message, and their run form one turn.
- Only one run can be active per conversation at a time.
- A conversation is saved once it has an identity, including when it has no messages and no active run.
  When an identity is assigned is covered by ASSISTANT-CONVERSATION-LIST.md (§Creating a Conversation).
- Revert filters what the UI and the next request see; deletion of hidden turns happens only on the next submit.
  See ASSISTANT-MESSAGES.md (§Reverting the Conversation).
- Write targets belong to runs, not conversations; see ASSISTANT-CARD-GENERATION.md (§How Cards Are Proposed).
- What the model sees of decks is through tools; see ASSISTANT-DATA-ACCESS.md.

## Messages

Every user message is paired with an assistant message.
The user types a prompt, the AI responds — that's one exchange, tied to a single run.
How a turn displays is covered by ASSISTANT-MESSAGES.md.

### Conversation History

When sending a new message, the full conversation history is sent to the AI provider.
The history follows what the user sees in the conversation, with the exceptions below.
This includes:

- All user messages that have text or files; files are sent on every turn, not only the one that attached them
- All assistant text (if they have text content), including partial text from failed, canceled, or interrupted runs
- All successfully generated card outputs (serialized as markdown blocks), including cards from interrupted runs

A chat response that proposed cards is sent as those serialized cards, then any leftover assistant text from that run.
Failed or canceled card outputs are not included in the history, even when the table stayed on screen.
Interrupted cards are included: the interruption is environmental (shutdown/crash),
not a model failure or user rejection, and the proposal completed before the stream stopped.
See ASSISTANT-CARD-GENERATION.md (§Conversation History) for the markdown serialization.
Tool activity is not included in the history.
See ASSISTANT-TOOL-ACTIVITY.md.

## Runs

A run represents a single AI request.
Every new run is a chat request.
The model may call tools and propose cards during that run.
Each run goes through a lifecycle:

**streaming** → **success** | **failed** | **canceled** | **interrupted**

Only the user's cancel produces canceled.
Interrupted means the app stopped the run; see §Interruption.

### Starting a Run

When the user sends a message, a run starts immediately:

1. The user message is added to the conversation
2. A run is created in streaming status
3. An empty assistant message placeholder is added
4. The AI stream begins

### During Streaming

Text chunks arrive and accumulate on the assistant message in real time.
The user sees the response being built word by word.
Tool activity and accepted cards appear on the same message; see ASSISTANT-CARD-GENERATION.md (§Card Display).

### Completion

When the stream finishes successfully, the run is marked as success.

### Failure

If the stream encounters an error (network issue, API error, etc.), the run is marked as failed with an error message.
The partial content accumulated before the failure is preserved.
The user can see what was generated up to that point.

### Cancellation

The user can cancel an active run at any time.
The text accumulated so far is kept — the message shows the partial response.
Accepted cards stay visible; see ASSISTANT-CARD-GENERATION.md (§Card Display).
The run ends as canceled.

### Interruption

A run ends as interrupted, not canceled, when the app stops it:

- **App close** — closing the app ends every streaming run before the final save.
- **Crash** — if the app stopped without closing, a run still streaming becomes interrupted on restore.
  See §Restore.

Partial chat text and cards received before the interruption remain visible and eligible for retry.

## Write Targets

Conversations do not have a selected deck.
Each run keeps its own write target, so later turns may propose for a different deck.
Add uses that write target.

How a proposal sets the write target, including an accepted list of 0 cards,
is in ASSISTANT-CARD-GENERATION.md (§How Cards Are Proposed).
Field titles reach the model through tools, not the system prompt; see ASSISTANT-DATA-ACCESS.md.

## Persistence

Conversations are saved automatically.
Messages, runs, and AI profile state are saved together.
What happens when saved data cannot be read is in §Restore.

### When Saves Happen

- **During streaming**: periodically, so a crash mid-run keeps most of the partial output
- **While idle**: shortly after the last change
- **On app close**: any pending save is flushed immediately

### What Gets Saved

Everything is saved as-is, including failed runs, their error messages, and whether that stream error was dismissed.

### What Doesn't Get Saved

A conversation that has not yet been given an identity is not saved.
Clearing the composer does not remove a conversation that already has an identity.
Typing in the prompt schedules a save and does not bump the conversation timestamp.
The current composer text and its attached files are stored with the conversation; during a revert, see §Revert State.
An attached file is kept while a saved conversation uses it.
Once per app session, the app removes files no saved conversation uses, if they were attached more than a day earlier.
Which conversation reopens on reload is covered by ASSISTANT-CONVERSATION-LIST.md (§Conversation List).

## Restore

When a conversation is loaded:

- A run that was still streaming becomes interrupted.
  Partial output is kept so the user can retry.
  Elapsed time is the duration last saved while streaming, not the time since the run started.
  If no duration was saved, the indicator is omitted.
- Failed, canceled, and interrupted runs are kept, including partial chat text, cards, and stream error messages.
- Pending card statuses are reset; see ASSISTANT-CARD-GENERATION.md (§Card Status).
- Accepted cards on a turn still show as a review table.
- No run is active after restore.
- Revert state follows §Revert State.
- A dismissed stream error stays dismissed; see §Dismissing Errors.

If the saved conversation is corrupt or was written by a newer version of the app, restore is blocked.
A conversation saved in a shape this version no longer reads is treated as corrupt.
The saved conversation is left untouched and is not opened for editing, so autosave cannot overwrite it.
The chat shows a recovery screen instead of an empty conversation.
Reset and delete are explicit user actions on that screen.
Reset replaces it with a fresh empty conversation under the same identity.
Delete follows ASSISTANT-CONVERSATION-LIST.md (§Delete).

## Error Handling

Each conversation tracks its own errors.
The error panel shows the most recent error for the current conversation.

### Stream Errors

When a stream fails mid-way, the error is displayed in the error panel.
The partial content generated before the failure remains visible.

### Save Errors

If saving fails, a dismissible save error panel appears.
The panel also offers Retry, which saves the conversation again right away.
If the user switches to a different conversation before the save error is displayed, the error is silently discarded.
It belongs to the old conversation.

### Dismissing Errors

Stream errors can be dismissed by the user through the error panel button.
A dismissed error stays hidden until a new failure occurs, at which point the panel reappears with the new error.
After reload, the panel shows the latest failure only if it was never dismissed.

Save errors are dismissed separately and are cleared by a successful save.

## Retry

The user can retry a failed, canceled, or interrupted run.
Successful runs are not retryable.
Retry re-executes the same prompt, with its files, as a chat request with tools.

- The retry reuses the same run — the existing message pair is overwritten
- Previous response text, cards, and tool rows are cleared and replaced with the new stream
- The conversation history sent to the AI is rebuilt from the current state, including all previously successful runs

Retry is only available on the most recent message pair.
You cannot retry an older run.
How a mixed turn looks after retry is in ASSISTANT-MESSAGES.md (§Retrying a Run).
How cards and tools are cleared is in ASSISTANT-CARD-GENERATION.md (§Retry).
How retry fetches data is in ASSISTANT-DATA-ACCESS.md (§Retry).

### AI Profile State on Retry

Retry uses the conversation's **current** AI profile state — profile, model,
and model parameters — not the values that were in effect when the original request was made.
This lets the user fix a failed run by switching profile, model,
or parameters and then retrying, without having to send a new message.

If the user has not changed anything, retry behaves the same as the original request.

## Revert

Full behavior is specified in ASSISTANT-MESSAGES.md (§Reverting the Conversation).
This section covers only conversation-level effects.

### Revert State

Revert does not persist across sessions.
Reloading the app clears the revert state.
It also returns the prompt input to its pre-revert state, as Restore does; see ASSISTANT-MESSAGES.md (§Restore).

### Conversation-Level Implications

- The conversation history sent to the next run is filtered by the revert state — hidden messages are not included.
- Run write targets and deck contents are not affected by revert.
- A conversation that looks empty because of revert is still saved,
  since the messages are still in the conversation state.
- Cloning while reverted is covered by ASSISTANT-CONVERSATION-LIST.md (§Cloning a Reverted Conversation).

### Deletion on New Prompt

See ASSISTANT-MESSAGES.md (§Re-trigger) for how submit deletes the hidden turns.
If that deletion leaves no messages, the conversation is still saved.
Runs that remain keep their write targets.

## Concurrent Behavior

If the user switches away from a conversation with an active run, the run continues in the background.
Updates still apply to the conversation that started the run, not the one now on screen.
What happens to an in-flight run on delete is covered by ASSISTANT-CONVERSATION-LIST.md (§Delete).

## Mobile App

The mobile app has the assistant on its Assistant tab.
Its conversations stay on the phone, as its AI profiles do.

- A run starts, streams, and ends as §Runs says; Stop cancels it.
- A reply shows its text as rendered markdown and the run's status below it.
- Each user message shows when it was sent, as ASSISTANT-MESSAGES.md (§Message Display) says.
- Copy follows ASSISTANT-MESSAGES.md (§Copying a Message).
- Each user message offers Revert; Restore shows above the prompt while the conversation is reverted.
  Both follow ASSISTANT-MESSAGES.md (§Reverting the Conversation).
- Tool and reasoning rows, then proposed cards, show above the text.
  See ASSISTANT-TOOL-ACTIVITY.md and ASSISTANT-CARD-GENERATION.md (§Mobile App).
- A failed, canceled, or interrupted run on the latest turn offers Retry, as §Retry says.
- A stream error and a save error each show with Dismiss; a save error also offers Try again.
- The model picker and the chat with no AI profile are in ASSISTANT-AI-PROFILE-STATE.md (§Mobile App).
- A link in a reply opens its screen over the chat; see ASSISTANT-MESSAGES.md (§Message Content).
  A link to Statistics or Hotkeys, absent on the phone, shows as text.
- Sending the app to the background interrupts every streaming run and saves it, as closing the app does.
  The assistant takes a new prompt when the app returns.
- A conversation whose restore is blocked shows the recovery screen, as §Restore says; Delete stays in its header.
- Files attach as ASSISTANT-MESSAGES.md (§Attaching Files) says, through the Attach button beside the prompt only.
  It opens the system file picker, which offers every file; a file of no accepted kind shows its error.
- Mentions follow ASSISTANT-MESSAGES.md (§Mentions); a tap picks an item, and the keyboard rules there do not apply.
  A mention shows as `@` and its title in the link color, in the prompt and in a sent message, in place of a chip.
  An edit that reaches into a mention removes it whole.
