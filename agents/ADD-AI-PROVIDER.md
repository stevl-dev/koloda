# Adding a New AI Provider

Ask for the provider key (camelCase), display name, and secret fields if they were not given.

Add the label in `libs/ai/src/lib/provider-catalog.ts`, the secrets schemas in `provider-secrets.ts`
(form, wire, and input), and the `AISecrets` variant in `crates/koloda/src/domain/ai.rs`.
Run `bun run gen:host-types`, then copy the closest provider.
Types, exhaustive matches, and the pinned lists name most other places.
Do not add a Rust provider list; the catalog is TypeScript.
Run `bun run check:changed`, `cargo nextest run -p koloda`, and the tests of `libs/ai` and `libs/settings-react`.

## What nothing catches

- **The Rust pin.**
  `ai_secrets_provider_tags_match_ts_registry` in `crates/koloda/tests/domain/ai_tests.rs` lists the variants by hand
  and passes without the new one; add it to both lists there.
- **The effort helper's tests.**
  `libs/ai/src/lib/chat-stream.test.ts` lists the option helpers by hand too.
  Add the provider's helper to the tables for a non-empty and an empty effort.
- **Secrets schemas.**
  The wire schema normalizes, so the input schema must reject what it normalizes.
  Add rows to `provider-secrets.test.ts`.
- **`worksInBrowser`.**
  It is `true` only if the API answers a browser origin (CORS); `false` still works in Electron.
- **Spec.**
  List the provider in `docs/specs/AI-PROVIDERS.md` (§Platform Availability), then run `bun run gen:help`.
- **Phone.**
  Chat and the model list run in the phone's own process under Hermes, so they need an app check there.

## Model capabilities

- Set reasoning levels, image input, and PDF input only from what the provider reports,
  or from the `models.dev` join by exact model ID (`providers/models-dev.ts`).
  Check the provider's capability source and SDK docs before concluding that it reports nothing.
- Do not guess from model-name prefixes unless that is a documented fallback.
- Unset means unknown, not unsupported.
  Set `has_pdf_input` to `false` when the provider's package drops or refuses a PDF sent as bytes.
- Test a model with each capability, without it, and unknown, and the behavior when the catalog is unavailable.
- Product rules: `docs/specs/AI-PROVIDERS.md` (§Reasoning Effort) and `docs/specs/AI-MODEL-INPUT.md`.

## Traps

- Map `reasoningEffort` per SDK in `chat-stream.ts`, and omit it when empty.
  The `providerOptions` key must match the SDK provider's name; verify it in the package's types.
  There is no shared shape: OpenRouter needs `reasoning.effort`.
- Do not add per-provider form components: add one `AI_PROVIDER_FORM_CONFIG` entry.
  A new field type needs a renderer on desktop and another on the phone.
