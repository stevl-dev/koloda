# AI providers fixes

Status: done
Guides: agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md, docs/specs/AI-PROVIDERS.md, docs/specs/AI-MODEL-INPUT.md, docs/specs/ASSISTANT-MESSAGES.md, agents/ADD-AI-PROVIDER.md, agents/FUNCTIONAL-SPECIFICATIONS.md, docs/decisions/SPECS-AS-ASSISTANT-HELP.md, docs/decisions/MEDIA-STORAGE.md, docs/decisions/TS-RUST-DOMAIN-MIRRORING.md, apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, agents/RUST.md, agents/I18N.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/VERIFY.md, agents/MARKDOWN.md
Flow: local

## Intent

Settle the open findings about AI providers from the audit round of 15-21 Dec 2026.

- AIP-1 to AIP-4, GCE-2, and AIM-2 come from `tmp/audits/koloda-audit-2026-12-15-combined.md`, area 10.
  GCE-2 was audited at `51e2765a`, the others at `5137e7bb`. AIP-4 repeats GCE-2.
- Triage read the cited code again at `488f8939`, where this task branches.
  AIP-1 does not hold; the others do.
- FOUND-1 and FOUND-2 were found during triage, beside AIP-1.
- No app ran, and no provider was called.
- Line numbers below are at `488f8939`.

This file restates every finding and its evidence, so neither the next session nor the archive reader needs the report.

Done when:

- an edited profile on the phone lists its models anew, as on desktop and web;
- the assistant takes no image format that the hosted providers do not document, and the spec says what happens when a
  provider refuses one;
- a new profile field type cannot be dropped on the phone without a type error, and the playbook names the phone;
- OpenRouter's model list holds only what the app reads.

## Scope

In: every finding below.
Out:

- the other areas of the audit round;
- new providers, and the provider items in `tasks/BACKLOG.md`;
- a list of image formats per provider, and converting images (question 1);
- the provider checks by hand that earlier tasks left in `tasks/DEFERRED.md`.

### Should-fix

- AIP-1. Spec violation, Should-fix: the phone's Models screen shows a cached model list instead of fetching when it
  opens.
  Decision: does not hold; item 1 adds the missing test.
  - The report read the screen alone (`apps/mobile/src/components/ai-profile-models.tsx:44`).
    The row that opens it drops the cached list first (`edit-ai-profile.tsx:109-113`), and has since `3e1be8cc`.
    Nothing else opens the screen.
  - No test holds that row to it.
- FOUND-1. Spec violation, Should-fix: a profile edited on the phone keeps the model list of its old settings.
  Decision: fixed by item 1.
  - A save refreshes only the profiles (`edit-ai-profile.tsx:30`, `refreshAIProfiles` in `ai-profile-fields.tsx:21-24`).
    The model query does not refetch on mount (`libs/ai-react/src/lib/use-ai-profiles-models.ts:28`), so while the old
    list is cached, a chat offers it after a new base URL, key, or list of model IDs.
  - AI-PROVIDERS.md (§Fetching): "Removing every model ID on edit makes the profile ask the server again."
  - Desktop and web reset the list on save (`libs/settings-react/src/lib/settings-ai-edit-profile.tsx:31`).
- GCE-2. Risk, Should-fix: `ADD-AI-PROVIDER.md` is half-finished for the phone.
  Decision: fixed by item 3.
  - `agents/ADD-AI-PROVIDER.md:292-293` sends a new field type to `AIProfileFormFields` alone, and §8 (`:304`) names the
    provider lists of desktop and web alone. The guide never mentions the phone.
  - The phone draws the same configs with its own `AIProfileFields`, which names the five current types one by one
    (`apps/mobile/src/components/ai-profile-fields.tsx:64-68`, `:99-100`). A sixth would show nothing, with no error.
  - The phone's provider picker lists `AI_PROVIDERS` itself (`add-ai-profile.tsx:90`), so a new provider shows there
    without a change.

### Later

- FOUND-2. Spec violation, Later: the model picker in a conversation does not fetch each time it opens, though the spec
  says so.
  Decision: fixed by item 4, per question 2.
  - AI-PROVIDERS.md (§Fetching): "The app fetches models when the user opens the model picker in a conversation".
  - Both pickers show the cached list (`use-ai-profiles-models.ts:28`). It is fetched again after an edit, by the models
    dialog, by a retry, or once nothing has used it for five minutes.
- AIP-2. Improvement, Later: OpenRouter copies the whole API row into each model.
  Decision: fixed by item 5.
  - `libs/ai/src/lib/providers/openrouter.ts:37-41` spreads the row, so each of several hundred models keeps its
    description, pricing, and more in the query cache, and on desktop crosses IPC with them.
- AIP-3. Improvement, Later: the `libs/ai` README names only the Android vault for the phone's secrets.
  Decision: fixed by item 3.
  - `libs/ai/README.md:119` says "Android Keystore vault"; the iPhone uses the Keychain.
- AIP-4. Improvement, Later: the playbook sends a new profile field type to the desktop renderer only.
  Decision: fixed by item 3, as part of GCE-2.
- AIM-2. Product decision, Later: a model's image answer covers every image format, though some providers refuse some
  formats.
  Decision: fixed by item 2, per question 1.
  - AI-MODEL-INPUT.md gives a model one answer for all images, and the composer takes PNG, JPEG, GIF, WebP, and AVIF
    (ASSISTANT-MESSAGES.md (§Attaching Files)).
  - No hosted provider that was checked documents AVIF. By their docs on 2026-12-26, OpenAI, Anthropic, and OpenRouter
    take PNG, JPEG, GIF, and WebP. DeepSeek's package takes the same four and throws for AVIF.
  - xAI's guides name JPEG and PNG only, while its models page also names WebP.
  - A refused image is sent again on every later run of the conversation, so each one fails until the user reverts past
    it.
  - No live API was called, so the refusals themselves are unconfirmed.

### Resolved deferred entries

None.

## Open questions

- [x] 1. AIM-2: what happens with image formats that a provider refuses? — The assistant stops taking AVIF, on every
  host, and the spec says that a provider can still refuse another format, which fails the run (human, 2026-12-26).
  AVIF is the one format that no checked provider documents. Card images keep it.
  The cost: a local model that reads AVIF no longer gets it.
  Not chosen: a list of formats per provider. xAI's own pages disagree, and a list that is wrong or out of date
  blocks an image that would work.
- [x] 2. FOUND-2: does the picker fetch each time it opens, or does the spec change? — The spec changes (human,
  2026-12-26).
  A fetch on every open would show a loading picker each time, and sending is disabled
  while the selected profile's list loads. The models dialog stays the way to refresh a list by hand.

## Plan

- [x] 1. Refresh the phone's model list after a profile edit (FOUND-1, AIP-1)
  Goal: saving a profile on the phone resets its model list, as desktop and web do.
  - The reset belongs to the mutation, so it also runs when the save settles after the screen closed.
  - The Models row resets the list too, instead of removing it, so a chat that is still open beneath follows.
  Constraints: a cold open of Models makes one request, not two. Desktop and web do not change.
  Done when: tests in `edit-ai-profile.test.tsx` show that a cached list is gone after a save and after pressing Models;
  `bun run check:changed` passes.
  Manual verify, on the phone: with a chat on an OpenAI-compatible profile, change its model IDs; the chat's model
  picker shows the new ones.
  Commit: Refresh the phone's model list after a profile edit
  Depends on: none

- [x] 2. Stop taking AVIF images in the assistant (AIM-2, per question 1)
  Goal: an AVIF file is refused when it is attached, on every host, with a message that names the accepted formats.
  - The rule is in `@koloda/srs` and in `crates/koloda`, where an assistant file is added, with shared cases in
    `attachments.json`. The composer's file dialog no longer offers AVIF.
  - ASSISTANT-MESSAGES.md (§Attaching Files) lists four formats.
    AI-MODEL-INPUT.md says that a provider may refuse one of them, and that the run then fails.
  - The format error names PNG, JPEG, GIF, and WebP, in English and Russian.
  - The `libs/ai` README keeps the providers' formats, corrected where they changed.
  - `bun run gen:help` runs after the spec change.
  Constraints: card images keep AVIF. An AVIF image that a conversation already holds still loads and shows.
  Done when: the shared cases refuse AVIF for the assistant and accept it for cards, on both sides;
  `bun run check:changed` and `bun run check:docs` pass.
  Manual verify, on desktop: attaching an `.avif` file shows the error, and a `.webp` file attaches.
  Commit: Stop taking AVIF images in the assistant
  Depends on: none

- [x] 3. Cover the phone in the provider playbook (GCE-2, AIP-3, AIP-4)
  Goal: a new provider or field type reaches the phone, or something says why not.
  - `AIProfileFields` treats every type but `headers` and `modelIds` as a line field, so a new type without a label is a
    type error on the phone.
  - `ADD-AI-PROVIDER.md` names the phone's renderer in §6, its provider picker in §8, its files in the table, and a
    phone check.
  - The `libs/ai` README names the Android Keystore and the iOS Keychain.
  Constraints: the phone's forms do not change.
  Done when: adding a sixth type by hand fails the type check in `apps/mobile`; `bun run check:changed` and
  `bun run check:docs` pass.
  Commit: Cover the phone in the provider playbook
  Depends on: none

- [x] 4. Say when a model list is fetched again (FOUND-2, per question 2)
  Goal: AI-PROVIDERS.md (§Fetching) says that a list is fetched when it is first needed and then reused.
  It names what fetches it again: an edit of the profile, the models dialog, a retry, or a while without use.
  - `bun run gen:help` runs after the change.
  Constraints: spec and generated help only.
  Done when: `bun run check:docs` passes.
  Commit: Say when a model list is fetched again
  Depends on: 1

- [x] 5. Keep only the model fields the app reads from OpenRouter (AIP-2)
  Goal: `fetchOpenRouterModels` builds each model from the fields of `AIModel`, as the Vercel provider does.
  Constraints: names, context sizes, reasoning levels, and image and PDF input do not change.
  Done when: a test shows that a row's description and pricing do not reach the model, and that its context size does;
  `bun run check:changed` passes.
  Commit: Keep only the model fields the app reads from OpenRouter
  Depends on: none

Item 1 fixes a bug already on `main`, so its commit carries `Escapes: 3e1be8cc`.

## Outcome

Every finding that holds is fixed; AIP-1 does not hold and gained the missing tests.

- The phone resets a profile's model list when an edit saves and when Models opens, so a chat still open beneath lists
  the models anew.
- The assistant takes PNG, JPEG, GIF, and WebP on every host. An AVIF is refused with a message that names those
  formats, also when it is over the size cap. Card images keep AVIF.
- AI-MODEL-INPUT.md says that a provider can still refuse a format, that later runs then fail too, and how to go on.
- A new profile field type without a label is a type error on the phone, and the provider playbook covers the phone.
- AI-PROVIDERS.md says when a model list is fetched again.
- OpenRouter's models hold only the fields the app reads.

Checks: `bun run check:changed` passed on the content of `6e2b5f19`; after it, only files under `tasks/` changed.
No app and no e2e suite ran, and no provider was called, so the refusals themselves stay unconfirmed.
The checks by hand are in `tasks/DEFERRED.md`.

The review also found that the phone's model picker offers no retry, which is older than this task.
The human put it on the backlog as `mobile-model-picker-retry`.
After the review, a further pass found that the phone checked an image's size before its format, unlike desktop, and a
stale comment in the Rust repo; both are fixed.

Spec: docs/specs/AI-MODEL-INPUT.md, docs/specs/AI-PROVIDERS.md, docs/specs/ASSISTANT-MESSAGES.md
Review: blocking 1 (RUST §Non-negotiables), nit 3 (CODE-DOCUMENTATION §Strict Commenting Rules, FUNCTIONAL-SPECIFICATIONS, MARKDOWN §Line Length); all fixed
Change rounds: 2
