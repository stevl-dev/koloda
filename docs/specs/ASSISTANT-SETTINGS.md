# Assistant Settings

## Scope

Covers assistant settings: the system prompt, temperature, and how saved values apply to later runs.
Does not cover AI profiles, secrets, model picking, or the conversation list.
Does not cover runs, card proposal handling, or the streaming transport layer.
The conversation list is covered by ASSISTANT-CONVERSATION-LIST.md.
AI profiles are covered by AI-PROVIDERS.md.
Runs are covered by ASSISTANT-CONVERSATIONS.md.
Message display is covered by ASSISTANT-MESSAGES.md.
Card proposals are covered by ASSISTANT-CARD-GENERATION.md.

## What it is

Assistant settings are the user's global preferences for how the assistant talks to the model.
They are edited in a modal over the assistant chat and apply across conversations.
They do not belong to a single conversation.

The user opens settings from the assistant footer.
The conversation stays visible behind the modal, including its title and header menu.
Closing the modal discards unsaved edits, whichever way it closes: the close control, Escape, or the settings hotkey.
Clicking outside the modal does not close it.
Whether settings are open is not remembered across reloads.

## Core model

- **System prompt** — the instructions sent with every run
- **Prompt source** — Default uses the live built-in prompt; Custom uses the user's saved text
- **Temperature** — sampling temperature sent with every run
- **Built-in defaults** — the product's default prompt text and temperature

### Relationships

- Saved settings are global; every conversation reads the same values.
- Profile, model, and model parameters stay per conversation; see ASSISTANT-AI-PROFILE-STATE.md.
- Deck data is not injected into the prompt; see ASSISTANT-DATA-ACCESS.md.

## Prompt Template

The user chooses a source: Default or Custom.

Default shows the current built-in prompt and is not editable.
The user can still select and copy the text.
Choosing Default does not erase a saved custom prompt.
The assistant uses the live built-in prompt, including later product updates to that text.

Custom shows the saved custom prompt and is editable.
If the user has never saved a custom prompt,
switching to Custom copies the current built-in prompt into the editor as a starting point.
Switching back to Default leaves that custom text in place.

A custom prompt that happens to equal today's built-in text stays Custom.
It does not follow later product updates to the built-in prompt.

There is no preview mode.

Saving persists the source, the custom prompt, and temperature together.
Discard restores the last saved values.

An empty custom prompt is allowed and is sent as empty after trimming.

## How the Prompt Is Sent

There are no placeholders.
Braces in a custom prompt are sent as literal text.

Default sends the current built-in prompt after trimming.
Custom sends the saved custom text after trimming.

The built-in prompt tells the model to invent cards through `propose_cards` and not to ask the user for field titles.
When the user asks to create a deck and fill it, the prompt tells the model to call `list_templates`,
then `add_deck`, then `propose_cards` in the same turn, and to omit the algorithm id unless the user asked for one.
It tells the model to read the app's help through `read_help_topic` before answering how the app works,
to read the user's settings through `get_settings` before stating a value the user has set,
to call `get_lessons_today` when the user asks about today's lesson amounts or why a lesson offers them,
to call `get_statistics` when the user asks how their studying is going over time,
and to call `get_app_info` when the user asks which app they are in or whether sync works.
It also names the delimiters that math takes in replies and in the cards it proposes (MATH.md §Writing a Formula).

Tool descriptions carry their own guidance with either prompt; see ASSISTANT-DATA-ACCESS.md (§Tool Guidance).

## Temperature

Temperature is a single slider from 0 through 2 in steps of 0.1.
The built-in default is 0.2.

Values outside 0–2 cannot be saved; the previous saved settings remain unchanged.

## How Settings Apply to Runs

A run uses the settings that are current when the run starts.
Changing settings does not rewrite past messages or past runs.
Saving does not start a run and does not change the active conversation's messages.
Unsaved Default or Custom does not affect runs.

An unset temperature uses the built-in default.

## Mobile App

The mobile app keeps its own assistant settings; like its AI profiles, they stay on the phone.
They are a screen of their own, opened from the Assistant row at the top of Settings, AI.

- The prompt source, the prompt, and saving follow §Prompt Template.
  Default shows the built-in prompt as text the user can select and copy.
- The temperature is a number field.
  A typed value is rounded to a tenth, and a value outside 0–2 cannot be saved, as §Temperature says.
  The field shows the rounded value once the user leaves it or saves.
- A rejected value shows its error under its field and keeps the edits.
- The screen has no Discard.
  Save is available once something changes, and leaving the screen with unsaved edits asks whether to discard them.
