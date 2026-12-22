# Assistant AI Profile State

## Scope

Covers which AI profile, model, and model parameters a conversation's runs use, the global record that seeds new
conversations, the model picker, and the empty chat when the user has no AI profiles.
Adding and configuring profiles and their allowed models is covered by AI-PROVIDERS.md.
Which state a retry uses is covered by ASSISTANT-CONVERSATIONS.md (§AI Profile State on Retry).
Saving the state with its conversation is covered by ASSISTANT-CONVERSATIONS.md (§Persistence).
What a clone copies is covered by ASSISTANT-CONVERSATION-LIST.md (§Clone).

## What it is

AI profile state is the setup a run is sent with: which provider credentials, which model, and which parameters.
Each conversation stores its own, so switching between conversations restores the right setup.
A global record, shared across all conversations, initializes new ones.

## Core model

- **AI profile** — which provider credentials to use; see AI-PROVIDERS.md
- **Model** — which model within the chosen profile
- **Model parameters** — values for supported parameters, for example reasoning effort
- **Conversation AI profile state** — the three values stored on one conversation
- **Global AI profile state** — the same three values, shared across all conversations

### Relationships

- All three values are persisted on the conversation.
- The picker sets the profile and model together; a model change resets the parameters to that model's defaults.
- A new conversation takes the global values when it receives an id; from then on the two can diverge.

## Model Picker

The model picker selects a profile and model together.
Changing the selection sets both.
If the model changes, model parameters are reset to that model's defaults.
When the user has no AI profiles, the picker still opens and shows an add-profile button.

## Global AI Profile State

In addition to the per-conversation values,
the app tracks a single **global AI profile state** shared across all conversations.
The global record holds the same three fields: profile, model, and model parameters.
The global record is persisted across sessions.

The global AI profile state is used to initialize a new conversation's own AI profile state.
When the open surface has no conversation id, the composer uses the global record.
Changing the profile, model, or model parameters there updates the global record.
Those values are copied onto the conversation when it receives an id.
From that point on, the conversation's own values take over and can diverge from the global one.

**Loading** — on app load, the global record is restored.
If no value is stored yet, the global is reconciled to defaults: the newest available profile,
no model, and empty parameters.
If a stored value is present but its profile is no longer available, the global is reconciled to defaults the same way.
If a stored value is present and its profile is available, it is used as-is.
When a model is missing or no longer in the provider's list,
the first available model for that profile is used once the list loads.

**When it is updated** — the global record is updated in three cases:

1. When the user starts a run by submitting a prompt in any conversation.
   It takes that conversation's profile, model, and model parameters.
2. When the user changes any of the three AI profile state values
   (profile, model, or model parameters) in any conversation.
3. When the user retries a run in any conversation, as when a run starts.

## Empty Chat With No Profiles

When the conversation has no messages and the user has no AI profiles,
the messages area shows an empty state with a short message and an add-profile button.
The model picker in the footer still opens and shows the same add-profile action in its empty popover.
The button opens the same add-profile dialog as AI settings.
Once a profile exists, these empty states are no longer shown.

## Mobile App

- The model picker is a screen of its own, opened from the chat; it shows the profile and model in use.
  It chooses the profile, then one of its allowed models, then the reasoning effort when the model has levels.
- The global AI profile state follows §Global AI Profile State and is kept on the phone across launches.
- With no AI profile, the chat says so and opens Settings, AI.
