# ChatGPT plan sign-in

Let an OpenAI profile on desktop sign in with the user's ChatGPT plan, alongside the API key,
so chat runs draw on the plan instead of API billing.

Today the `openai` provider (`libs/ai/src/lib/providers/openai.ts`) takes only an API key.

## What OpenAI offers

Researched on 2026-12-08 from OpenAI's "Sign in with ChatGPT" developer docs (`developers.openai.com/siwc`).

- A track for "open-source and locally hosted apps" lets an app use the user's plan for Responses API requests.
  Koloda is MIT-licensed and local-first, so it fits that track.
  Paid or remotely hosted apps go through an interest form instead.
  The "Request a client ID" page says commercial access is for "a select group of commercial partners".
- No client secret or partner key is needed.
  The first sign-in registers the app (`client_id=dynamic_agent_client`), and the callback returns the issued client ID.
- Using the plan needs its own consent and the `chatgpt.tokens.use.direct` scope; signing in alone does not grant it.
- Eligible plans: Go, Plus, Pro, and Business.
  Usage comes from the plan's included ChatGPT Work and Codex allowance, and users can cap it per app.
- Requests go to `https://api.openai.com/v1/responses` with the user's access token as the bearer token.
  The model list comes from `https://api.openai.com/v1/models` with the same token.
- Sign-in uses a loopback callback on `127.0.0.1` (not `localhost`) with PKCE S256.
  Browser and mobile clients are not documented for plan usage, so this is desktop only.
- The docs call it a preview. Requests must set `store: false` and `stream: true`.
  Not supported: image generation, file search, Code Interpreter, computer use, hosted MCP and connectors,
  audio and video input, the Files upload API, and transcription.

## Open questions

- Can any open-source app register, or does OpenAI review it? The docs give no criteria.
- Do the preview limits break assistant attachments (images, files) or any assistant tool?
- How `@ai-sdk/openai` takes a bearer token in place of an API key, and how the token is refreshed.
- Where the OAuth tokens are stored, and whether they sync between devices (they should not).
- What the profile shows in the browser build and on the phone, where sign-in is unavailable.
