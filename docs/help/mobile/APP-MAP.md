# App Map

Where each screen of the mobile app is, what it is for, and which topic covers it.
Each screen names its link target, the text after `koloda:` in a link to it.
A tap on a link opens its screen over the chat, and Back returns to the chat.

## Navigation

The tab bar lists Lessons, Decks, Assistant, Settings, and More.
More holds Presets and Templates.
The phone has no Statistics page and no hotkeys, so they have no link.

## Lessons

The Lessons tab shows each deck's cards ready to study, and what has been studied today.
Link: `koloda:dashboard`.
A count starts a lesson; see LESSONS.md (§Mobile App).

## Decks

The Decks tab lists the decks; tapping one opens its cards, and Details on them opens the deck's settings.
Link: `koloda:decks`; one deck's cards are `koloda:deck/<id>`.
See DECKS.md (§Mobile App) and CARDS.md (§Mobile App).

## Presets

Presets, under More, lists the algorithm presets, the scheduling settings decks use.
Link: `koloda:algorithms`; one preset is `koloda:algorithm/<id>`.
See ALGORITHMS.md (§Mobile App), and the Concepts topic for what each setting means.

## Templates

Templates, under More, lists the card templates: their fields and layouts.
Link: `koloda:templates`; one template is `koloda:template/<id>`.
See TEMPLATES.md (§Mobile App).

## Assistant

The Assistant tab lists the conversations; each opens as a chat, from which the model picker opens.
Link: `koloda:assistant`.
See ASSISTANT-CONVERSATION-LIST.md (§Mobile App) and ASSISTANT-CONVERSATIONS.md (§Mobile App).

## Settings

The Settings tab has these pages:

- **Interface** (`koloda:settings/interface`) — language, color scheme, themes, motion, and date and time formats;
  see INTERFACE-SETTINGS.md (§Mobile App).
- **Learning** (`koloda:settings/learning`) — default preset and template, daily limits, day start, learn-ahead;
  see LEARNING-SETTINGS.md (§Mobile App).
- **AI** (`koloda:settings/ai`) — the phone's own AI provider profiles and their models;
  see AI-PROVIDERS.md (§Mobile App).
  Its Assistant row, above the profiles, opens the assistant's system prompt and temperature;
  see ASSISTANT-SETTINGS.md (§Mobile App).
- **Sync** (`koloda:settings/sync`) — joining a space, its status, and its devices;
  see SYNC.md (§Platform Availability).
