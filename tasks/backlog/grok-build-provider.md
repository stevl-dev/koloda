# Grok Build provider

Add a desktop provider that runs the user's installed `grok` CLI (Grok Build) over the Agent Client Protocol,
so chat runs draw on the user's SuperGrok or X Premium plan, alongside the xAI API key profile.

Today the `xai` provider (`libs/ai/src/lib/providers/xai.ts`) takes only an API key.

## What xAI offers

Researched on 2026-12-08 from xAI's Grok Build docs (`docs.grok.com/build`) and terms (`spacexsi.com/legal`).

- xAI documents the CLI for use from other apps:
  "Headless mode is ideal for scripts, automations, or integration into other apps",
  and `grok agent stdio` runs it "as an ACP agent over JSON-RPC on stdin/stdout".
- The user signs in with `grok login`; Koloda never handles credentials.
  The ACP example works with a local sign-in or with `XAI_API_KEY`.
- xAI says the plan's allowance "is shared across everything on your subscription",
  and the Grok API is billed separately.
  The docs do not say outright that headless and ACP runs draw on the plan.
- Install: `curl -fsSL https://x.ai/cli/unified/install.sh | bash` on macOS and Linux (glibc 2.28 or later),
  PowerShell or WSL on Windows.
  No license for the binary is published, so Koloda should not bundle it; the user installs it.
- Grok Build is a coding agent. Koloda would supply its own tools and prompt over ACP,
  the way OpenCode's Claude Agent provider does with Claude Code.

## Terms

- Users may connect third-party apps to the service and take responsibility for doing so (X subscription terms §4).
- Accounts may not be shared.
- The acceptable use policy bans access "through unauthorized automated or non-human means",
  without saying what counts as authorized.
- Nothing limits the CLI to coding.
- Nothing addresses distributing an app that launches `grok`.

Before shipping, ask xAI to confirm that a flashcard assistant counts as "integration into other apps".

## Not this route

- xAI's OAuth sign-in in OpenCode and other tools is announced one partner at a time,
  with no public developer program, so Koloda cannot copy it.
- Calling a running OpenCode server to reach the user's Grok sign-in is undocumented and depends on OpenCode.

## Open questions

- Can ACP run with Grok Build's own tools off, so only Koloda's tools reach the model?
- Does the model list or the reasoning effort come over ACP?
- How a run maps onto the assistant's stream, tool calls, and attachments.
- What the profile shows in the browser build and on the phone, where the CLI is unavailable.
