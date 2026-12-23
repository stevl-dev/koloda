# Assistant Tool Activity

## Scope

Covers how the assistant's tool calls show on a reply: their rows, labels, summaries, and states,
and how they are saved and restored.
Which tools exist, what they read, and what they send are covered by ASSISTANT-DATA-ACCESS.md.
Reasoning rows and the rest of a reply's content are covered by ASSISTANT-MESSAGES.md.
Undo on a settings change is covered by ASSISTANT-SETTINGS-CHANGES.md.

## What it is

Tool activity is the visible record of the tool calls the model made during a run.
Each call shows as a compact row on that run's assistant message, so the user can see what the assistant read or
changed.
It is a record for the user, not for the model: later turns do not send it.

## Core model

- **Tool activity** — the list of tool rows on a run; reasoning rows share that list
  (ASSISTANT-MESSAGES.md (§Message Content))
- **Tool row** — one tool call: its label, state, summary, and detail
- **Summary** — short text next to the label of a successful call
- **Detail** — the protocol id, input, and output or error, shown when the row is expanded

### Relationships

- Tool activity lives on the run, not in the history; see ASSISTANT-CONVERSATIONS.md (§Conversation History).
- A retried run records its tool activity again; see ASSISTANT-DATA-ACCESS.md (§Retry).
- Tool rows sit on the same message as text and cards; see ASSISTANT-MESSAGES.md (§Message Content).

## Visibility

Tool traffic is visible in the chat feed as compact rows on that assistant message.

- Each tool in ASSISTANT-DATA-ACCESS.md (§Tools) shows a translated label.
- Any other tool shows the protocol id.
- A running call is marked as running.
- A failed call is marked failed.
- A call still running when the user cancels the run is marked canceled, not failed.
  It may still have finished: a deck that `add_deck` was writing can exist.
- A call still running when the run fails or is interrupted is marked failed.
- Expanding a row shows the protocol id, the input, and the output or error.
- Tool and reasoning rows start collapsed, including while a call or thinking is in progress.
- The user can expand or collapse the row.
- Elapsed time follows the same rules as reasoning; see ASSISTANT-MESSAGES.md (§Message Content).

### Summaries

A successful call also shows a short summary next to its label:

- `list_decks`, `list_templates`, `list_algorithms` — how many came back
- `get_deck`, `add_deck` — the deck title
- `get_template` — the template title
- `get_settings` — the part of the settings asked for, or nothing when all were read
- `change_settings` — how many settings changed; the row also offers Undo (ASSISTANT-SETTINGS-CHANGES.md (§Undo))
- `get_lessons_today` — the deck title when one deck was asked for, or nothing for all decks
- `get_statistics` — the deck title when one deck was asked for, or nothing for all decks
- `read_help_topic` — the topic title
- `get_deck_cards` — how many entries came back
- `propose_cards` — how many entries were accepted, and how many were skipped when any were dropped

`get_app_info` shows its label alone.

### Long Inputs and Outputs

An input or output longer than 2,000 characters is kept shortened on its row.
Expanding the row shows its first 400 characters, labeled as a truncated input or output.
The summary next to the label still shows the count or title.
The output of a settings change is kept whole, since Undo needs it; see ASSISTANT-SETTINGS-CHANGES.md (§Undo).

## Persistence

Tool activity and the elapsed time of each tool and reasoning row are saved with the run.
A row without a saved elapsed time shows none.
Activity that cannot be read blocks restore as corrupt, not as an empty conversation.
See ASSISTANT-CONVERSATIONS.md (§Restore).
When a crash interrupts a run, a tool call that was still running restores as failed.
A reasoning row that was still running restores as finished.
Neither keeps showing as running.
