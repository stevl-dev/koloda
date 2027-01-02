# AI Providers

## Scope

Covers AI providers, profiles, secrets, and model listings.
Does not cover the conversation list, run orchestration, message rendering, card generation UX, or the transport layer.
The conversation list is covered by ASSISTANT-CONVERSATION-LIST.md.
Runs are covered by ASSISTANT-CONVERSATIONS.md.
Which models accept images and PDF files is covered by AI-MODEL-INPUT.md.

## What it is

An AI provider is an external service or self-hosted server that hosts language models the app can talk to.
The app ships with a fixed set of built-in providers.
Each provider has a display name, an endpoint shape, and a fixed set of secrets it requires.
Users create a profile for a provider, supply credentials,
pick a model, and the app sends requests through that profile.

Providers differ in how they authenticate and which models they expose.
The app presents one consistent interface regardless of provider.

## Core model

- **Provider** — a built-in identifier for an external AI service
- **Profile** — a user-named configuration that pairs a provider with secrets
- **Secrets** — the credentials stored inside a profile
- **Model** — a model available from a provider, identified by a model ID and a display name
- **Model allowlist** — the per-profile restriction on which models are available

### Relationships

- A profile belongs to one provider.
- Secrets belong to one profile and are not shared across profiles.
- A run uses one profile at a time.
- The model allowlist narrows which models the picker offers for that profile.
- The model and model parameters for a run are chosen per conversation.
  The request itself goes through the profile's secrets.

## Platform Availability

Not every built-in provider works in the browser.
The desktop and mobile apps support every built-in provider.

Available in the browser:

- OpenRouter
- Ollama
- LM Studio
- Anthropic
- xAI
- Vercel AI Gateway
- OpenAI-compatible

The browser can reach an OpenAI-compatible server only when that server allows requests from the app's web page.

Not available in the browser:

- DeepSeek
- OpenAI
- OpenCode Go
- OpenCode Zen
- Ollama Cloud

In the browser, these providers are disabled when adding a profile.
Profiles for them remain visible but cannot be used.
AI settings shows a platform-limitations note and a per-profile warning for those profiles.

## Profiles

A profile is the unit of AI configuration the user manages.

### Adding a Profile

The user adds a profile in AI settings.
They pick a provider, and the form shows the secret fields that provider requires.

On success, the profile is added and the profile list refreshes.
The submit button is disabled while the request is in flight.
A form-level error is shown if the request fails.

### Editing a Profile

The user edits a profile in AI settings.
The form is pre-filled with the current title and secrets.

For API-key fields, the stored value is masked behind a replace action.
The user chooses it to overwrite the key.
The new value is shown as a password field and focused automatically.
The user cannot see the stored key without choosing to replace it.

For base-URL fields, the value is editable as a normal URL input.
An optional API key, once stored, cannot be cleared by leaving its field empty; deleting the profile removes it.

On success, the profile is updated and the profile list refreshes.
Editing does not change which profile it is, or when it was created.
The provider cannot be changed through edit — to use a different provider, the user creates a new profile.
An edit that names another provider fails with an error and changes nothing.

### Deleting a Profile

Deleting permanently removes the profile and its secrets.
Removing the last profile for a provider does not affect that provider's availability.
Deleting asks first.
If deleting fails, the error shows and the profile is kept.

### Profile List

In AI settings, each profile is a row with its title (or placeholder) and provider display name.
If there are no profiles, AI settings shows an empty-state message.

## Secrets

Secrets are the per-provider credentials stored inside a profile.

### Fields

- **API key** — authenticates with the provider.
- **Base URL** — address of a self-hosted or OpenAI-compatible provider endpoint.
- **Custom headers** — extra HTTP headers, each a name and a value, sent with every request to the provider.
  Only OpenAI-compatible profiles have them.
  They serve servers that do not authenticate with the API key, such as a gateway's own header.
- **Model IDs** — the profile's own list of models, written one per line.
  Only OpenAI-compatible profiles have them.
  They serve servers that do not list their models; see §Fetching.

A profile must have all required fields filled in before it can be used for a run.
Optional API keys are stored only when provided.
Custom headers and model IDs are optional.

### Storage

The desktop and mobile apps keep API keys and custom header values in the system's secure storage.
The rest of the profile, including the base URL, the header names, and the model IDs, is kept in the app's database.
A stored key survives restarts.

In the browser, API keys and header values are kept in the app's local database in that browser,
with the rest of the profile.
They are not encrypted.
Anyone with access to that browser profile can read them.

Stored keys and header values are never shown back in the interface; see §Editing a Profile.
Header names are shown.
Deleting a profile removes its key and header values from wherever they were stored.

### Validation

Validation runs on the add and edit forms and again when the profile is saved.

The form rejects:

- Empty required fields.
- Required fields that contain only whitespace.
- Invalid URLs for the base URL field.
- A custom header name that is empty, has a space or other character not allowed in a header name,
  or repeats another name in the profile, ignoring case.
- A custom header value that is empty, contains only whitespace, or spans more than one line.
- A model ID that repeats another, comparing letter case exactly.

Each model ID line is trimmed, and blank lines are dropped.
A field with no IDs left means the profile has no list.

Failed validation shows an error per field and prevents the request from being sent.

On save, the app also rejects:

- Titles longer than 128 characters.
- Required secret fields that are empty or whitespace-only on create.

Optional profile titles are trimmed.
A title that is empty or contains only whitespace is stored as absent (no title).

Whitespace-only secret values are treated as absent, so they never overwrite a stored key.
If form validation passes but save rejects, the error is shown in the form.

### Plain HTTP

A base URL may use plain `http`, so a key sent to it travels unencrypted.
Ollama, LM Studio, and similar servers on the local network are reached that way.
What the app does with such a URL to any other host is in the section for that app.

These hosts count as this machine or a private network:

- `localhost`, and names ending in `.localhost`
- names ending in `.local`
- `127.0.0.0/8`, and the IPv6 loopback address
- `10.0.0.0/8`, `172.16.0.0/12`, and `192.168.0.0/16`
- `169.254.0.0/16`, and IPv6 unique local and link-local addresses

## Models

Each provider exposes a list of models fetched at runtime.

### Fetching

The app fetches a profile's models when the list is first needed, such as in the model picker, and then reuses it.
It fetches again after a profile edit, when the allowlist opens, on a retry,
and when it is needed after some minutes without use.
The list is sorted alphabetically by display name.
For a provider with a base URL, the list comes from that URL, path included, just as runs do.
A base URL that runs cannot use fails the model list too.

An OpenAI-compatible profile with model IDs uses them as its list, and the app does not ask the server.
Each model is named by its ID, and its context size is unknown.
Removing every model ID on edit makes the profile ask the server again.

If the fetch fails or the response is malformed,
the model picker shows an error for that profile, with a retry action.
A conversation adds no separate banner;
sending is disabled while the profile's model list has not loaded successfully.

### Allowlist

A profile can restrict which of its models are available.
By default there is no restriction, and every catalog model is available.
Once a restriction is set, only the models on its list are available.
An empty list allows no models.

The user edits the allowlist in AI settings.
It has two modes: all and selected.
In "all" mode every catalog model is available.
In "selected" mode the user checks the models to allow.
Checkboxes are disabled in "all" mode.

The allowlist fetches the profile's models when it opens.
Loading and error states are shown, with a retry action on error.
The list can be searched by model name or ID.
An empty result shows an empty state.

Switching from "all" to "selected" restores the previously checked selection.
It does not copy the catalog into the selection.
IDs that were allowed but no longer appear in the catalog stay in the list and stay checked.
The user can deselect them.

Saving in "all" mode removes the restriction.
Saving in "selected" mode saves the checked models as the list.
An empty selection saves an empty list, which allows no models.

The model picker shows only allowlisted models.
If the currently selected model is not in the filtered list,
it stays visible so a catalog change cannot strand the selection.
A selected model that is not in the catalog at all is shown as a placeholder.

The allowlist is per profile.
Changing one profile's allowlist does not affect other profiles.
The allowlist decides what the picker offers; it does not change how a run is sent.

### Reasoning Effort

Some models support a reasoning-effort parameter.
The app learns the supported levels and the default for a model by a fixed rule per provider:

- OpenRouter reports the levels and the default in its model list.
- Anthropic reports the levels in its model list, without a default.
- xAI reports the levels and the default in its model list.
- Vercel AI Gateway reports the levels in its model list, without a default.
  The app offers only the levels it can send: none, minimal, low, medium, high, and xhigh.
- An OpenAI-compatible server reports the levels and the default in its model list, when it reports them at all.
  A model it lists without levels gets no picker, and neither does a model from the profile's own model IDs.
- LM Studio reports the levels and the default in the model's capabilities.
  A model without a valid reported default has no default level.
- Ollama and Ollama Cloud report only whether a model can think.
  - Thinking GPT-OSS models accept:
    - low
    - medium
    - high
  The default is medium.
  - Other thinking models accept:
    - on
    - off
  The default is on.
- OpenCode providers join the models.dev catalog by model ID.
  When the catalog has no row for the provider or the ID, known model families fall back to fixed built-in levels.
  A model the catalog lists without effort levels gets no picker.
- OpenAI joins the models.dev catalog by model ID. A matching effort list enables the picker; otherwise it stays hidden.
- DeepSeek joins the models.dev catalog by model ID.
  A matching effort list enables the picker; an exact catalog row without effort levels leaves it hidden.
  When the catalog is unavailable or the ID is missing,
  known DeepSeek model families fall back to fixed built-in levels.

The models.dev catalog gives levels without a default.
A model whose levels come from it has no default level unless its catalog row names one.

The reasoning-effort picker in the conversation UI lists those levels.
If no rule yields levels for the model, the picker is hidden.
The app does not guess levels outside these rules, and it does not guess a default.

When the model has no default level, the picker lists Default first.
Default stays selected until the user picks a level.
Choosing Default again clears the picked level.
While Default is selected, the run sends no level.

Changing the model resets reasoning effort to that model's default, or to Default when it has none.
A stored reasoning-effort value that does not apply to the newly selected model is ignored.

If a stored model ID is no longer in the provider's list, the first model the allowlist allows is used instead.
With an empty allowlist, no model is selected and sending is disabled.

## Sending Requests

Chat runs go through the selected profile's secrets.
Run lifecycle, prompts, streaming UI, cancellation, and errors are covered by ASSISTANT-CONVERSATIONS.md.
Card generation is covered by ASSISTANT-CARD-GENERATION.md.

Provider-facing details that matter here:

- The request carries the chosen model and any applicable model parameters.
- If the model supports reasoning effort and the user set a level,
  the run sends that stored level except where a provider's API uses a different vocabulary (see DeepSeek below).
- If the user did not set a level, the provider's default still applies.
- DeepSeek accepts only low, high, and max on the wire.
  The UI and catalog still use the generic levels low, medium, high, and xhigh (fallback families default to medium).
  When sending a run, the app maps minimal and low to low; medium and high to high; xhigh, max, and ultra to max.
  Any other stored value is passed through unchanged.
- Some Anthropic models send empty reasoning text unless the request asks for a summary of it.
  These are the models that think adaptively but refuse a fixed thinking budget: Opus 4.7 and later.
  For them, the run asks for adaptive thinking with a summary, so the reasoning panel has text.
  Opus 4.7 and 4.8 do not think unless asked, so on them this also turns thinking on.
  The model decides how much to think; reasoning effort, when set, still applies.
  Before each run, the app reads the model's capabilities from Anthropic.
  If that read fails, the run fails with the same error a request would show.
- An OpenAI-compatible profile sends its custom headers with every request, including the model list.
  A custom Authorization header replaces the one the API key would send.
- All providers stream responses.
- An unreachable self-hosted base URL surfaces as a network error on first use.

## Desktop and Web

- Adding, editing, and the allowlist are each a dialog.
  A profile's row in AI settings has a models button, an edit button, and a delete button.
- When there are no profiles, the add dialog can also be opened from assistant chat.
- If deleting fails, the confirmation stays open and shows the error.
- On desktop, the secure storage is the operating system's credential store:
  Windows Credential Manager, the macOS Keychain, or the Secret Service on Linux.

A plain `http` base URL is never refused.
Instead, the add and edit dialogs warn below the base URL while all of these hold:

- The base URL uses `http`.
- Its host is neither this machine nor a private network address (§Plain HTTP).
- The profile sends a secret: an API key, typed or already stored, or any custom header.

The warning never blocks saving.
After saving, the profile's row in AI settings keeps a note while the same conditions hold for the stored profile.

## Mobile App

The mobile app keeps its own profiles under Settings, AI; they do not sync, so a phone starts with none.

- Adding, editing, and the allowlist are each a screen of its own.
  A tap on a profile opens its editor, which holds Models, for the allowlist, and Delete.
- On Android, a list of profiles that could not load offers Try again.
- A rejected field shows its error under the field and keeps the draft.
- A failed delete shows its error in the editor, which stays open.
- Leaving the add, edit, or allowlist screen with unsaved edits asks whether to discard them.
- The secure storage is an Android Keystore key that encrypts the values, or the iOS Keychain.
  A reinstalled app starts without them.
- A plain `http` base URL must be this phone or a private network (§Plain HTTP); the phone refuses any other.
  A stored profile with such a URL says so on its row.
- On iOS, reaching a local network server first asks for local network access.
