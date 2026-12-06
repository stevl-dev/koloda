# Image download policy

Status: draft
Guides: apps/mobile/README.md, docs/decisions/MOBILE-HOST.md, agents/VERIFY.md, crates/koloda-sync/README.md, crates/koloda-sync-proto/PROTOCOL.md, crates/koloda-host/README.md, docs/specs/SYNC.md, docs/decisions/STORAGE-BUCKETS.md, agents/DEPENDENCIES.md, agents/RUST.md, agents/CODE-STYLE.md, agents/CODE-DOCUMENTATION.md, agents/TESTING.md, agents/I18N.md, agents/FUNCTIONAL-SPECIFICATIONS.md, agents/MARKDOWN.md, agents/IMPLEMENTATION-PLAN.md, agents/TASKS.md
Flow: local

## Intent

A phone user chooses when images download: always, only on unmetered networks, or only when a card that shows one
opens.
Today every image downloads as soon as its card arrives, on any network.

Done when the phone has the setting, a sync run follows it in the foreground and in the background,
and the sync status counts waiting images without calling them a problem.

Source: `tasks/DEFERRED.md` (§crates/koloda-sync-proto), the handoff for a per-device download policy, from
`tasks/archive/media-audit.md`.
Its evidence: `crates/koloda-sync-proto/PROTOCOL.md` §Download says "Until device policy exists, every queued fetch
runs", and `docs/specs/SYNC.md` §Platform Availability says the phone has no download setting.

What exists already:

- The engine has a metered-network mode (`crates/koloda-sync/src/metered.rs`, `PROTOCOL.md` §Metered networks).
  On a metered network, bulk transfers share a 20 MB allowance and then wait until the host allows them.
  Every image transfer counts as bulk.
- No host reports the network to the engine (`crates/koloda-host/src/sync.rs:444`), so that mode never turns on.
- The phone has no package that tells whether the network is metered.

## Scope

In: to be settled by the open questions.
Out: the iOS port (`tasks/DEFERRED.md`, §apps/mobile).

## Open questions

- [ ] 1. Which hosts get the setting: the phone only, or desktop too? — open
- [ ] 2. Which choices does the setting offer, and which is the default? — open
- [ ] 3. Does reporting a metered network also turn on the engine's other metered pauses on the phone (a large
  bootstrap or push waits until the user allows it), with the status and the Allow action they need? — open
- [ ] 4. How does the phone learn the network is metered: `@react-native-community/netinfo`, or a small Android
  module of the app's own? — open

## Plan

To be written once the open questions are answered.

## Outcome
