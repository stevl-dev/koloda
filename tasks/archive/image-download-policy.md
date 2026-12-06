# Image download policy

Status: done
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

In:

- A device-local image policy in the engine (`crates/koloda-sync`): which queued fetches run, and a call that asks
  for some images now.
- The calls that set it through `crates/koloda-host` and the phone's façade (`apps/mobile/src-rust`).
- The phone's setting under Settings → Sync, the network report from `@react-native-community/netinfo`, and card
  images that ask for their bytes when the policy is "When shown".
- `PROTOCOL.md` §Download and §Metered networks, `docs/specs/SYNC.md` §Platform Availability, and the help corpus.

Out:

- Desktop: it keeps downloading every image, and never sets the policy (question 1).
- The engine's metered pauses for bootstraps, large pushes, backfill, heal, and `cold` pulls (question 3).
  The phone never calls `set_network`, so they stay off.
- Uploads: the policy decides only fetches.
- The iOS port (`tasks/DEFERRED.md`, §apps/mobile).
- Device checks: the human runs them with the rest (`tasks/DEFERRED.md`, §apps/mobile).

## Open questions

- [x] 1. Which hosts get the setting: the phone only, or desktop too? — the phone only.
  Electron has no API that says a network is metered.
- [x] 2. Which choices does the setting offer, and which is the default? — three: Always, Not on mobile data
  (unmetered networks only), and When shown.
  Always is the default, so nothing changes until the user picks another.
- [x] 3. Does reporting a metered network also turn on the engine's other metered pauses on the phone? — no.
  The policy decides image fetches only; everything else syncs on any network as today.
- [x] 4. How does the phone learn the network is metered? — `@react-native-community/netinfo`, whose Android
  `isConnectionExpensive` is the system's metered flag.
  It also serves the iOS port later.

## Plan

- [x] 1. Let an image policy decide which queued fetches run
  Goal: The engine takes a device-local image policy and runs only the fetches it allows.
  Add to `crates/koloda-sync` a type the host passes, with the policy (`Always`, `Unmetered`, `WhenShown`) and
  whether the network is metered; the default is `Always` on an unmetered network, today's behavior.
  `Engine` gains a call that sets it and a call that asks for a list of image ids now.
  A fetch may run when the policy is `Always`, when it is `Unmetered` on an unmetered network, or when it is
  `WhenShown` and its id was asked for.
  Asked-for ids live in memory until their fetch stores them, and fire a trigger so a cycle runs.
  Setting the policy fires a trigger too when it lets more fetches run.
  Uploads always run.
  `due_transfers` and `next_transfer_due` in `crates/koloda/src/repo/sync/attachments.rs` take which fetches may
  run (all, none, or these ids), filtering in SQL so a page of held fetches never starves uploads.
  `transfer_wait_left` uses the same filter, so the runner never wakes for a fetch that may not run.
  A held fetch keeps its place and backoff; the status still counts it among the downloads that wait.
  Update `PROTOCOL.md` §Download ("Until device policy exists...") and the last sentence of §Metered networks: the
  policy decides image fetches, and image transfers stay bulk only once a host reports a metered network.
  Constraints: no schema change; desktop and the CLI never set the policy.
  Done when: tests pass for the repo filter (`crates/koloda/tests/integration/sync_attachments_integration_tests.rs`)
  and for the engine (`crates/koloda-sync/tests/engine/`): under `Unmetered` on a metered network a queued fetch
  does not run and the runner does not wake for it, an asked-for id runs under `WhenShown`, an upload runs under
  every policy, and switching back to `Always` runs the held fetch.
  `cargo test -p koloda -p koloda-sync` and clippy are clean.
  Commit: Let an image policy decide which queued fetches run
  Depends on: none

- [x] 2. Pass the image policy through the host and the phone's façade
  Goal: `SyncHost` in `crates/koloda-host/src/sync.rs` keeps the last policy it was given and passes it to the engine
  at start, so the first cycle already follows it; once started it forwards each change.
  It also forwards asked-for image ids, and ignores them while no engine runs.
  The phone's façade (`apps/mobile/src-rust`) exposes both as JSON-in calls beside its other `sync_*` calls, and the
  generated bindings and the `KolodaFacade` type in `apps/mobile/src/host/facade.ts` follow.
  Constraints: desktop's addon stays unchanged.
  Done when: a `crates/koloda-host` test covers the policy's wire names, and the policy set before start reaches the
  engine under the lock that puts the engine in place (an INVARIANT in `sync.rs`; starting an engine needs a server,
  which the host's tests do not run); `cargo test -p koloda-mobile` and `cargo test -p koloda-host` pass; the façade's
  TS type checks.
  Commit: Pass the image policy through the host and the phone's façade
  Depends on: 1

- [x] 3. Add the phone's image download setting
  Goal: Settings → Sync offers "Download images" with Always, Not on mobile data, and When shown, Always by default.
  The choice is device-local in the phone's preferences file (`apps/mobile/src/host/preferences.ts`,
  `docs/decisions/STORAGE-BUCKETS.md`).
  Add `@react-native-community/netinfo` as `agents/DEPENDENCIES.md` says.
  The phone reports the choice and whether the network is metered (`details.isConnectionExpensive`) before sync
  starts, on every network change, and before a background run.
  A card image whose bytes are missing asks the engine for them (`apps/mobile/src/cards/card-image.tsx`); its alt
  text shows until they arrive, as it does today, and the image replaces it once fetched.
  Update `docs/specs/SYNC.md` §Platform Availability, replacing "Images always download when their cards arrive",
  and `docs/specs/MEDIA.md` §Where Images Show if its loading rule changes; run `bun run gen:help`.
  Add the device checks to `apps/mobile/README.md` (§Device checks).
  Constraints: phone only; English and Russian strings; the native module needs a fresh native build, which the
  human runs with the device checks.
  Done when: Jest tests cover the setting's choices and default, the report on a network change, and a missing
  image asking for its bytes; `check:i18n`, `check:docs`, lint, and the mobile typecheck pass, and a Metro bundle
  (`nx run @koloda/mobile:bundle`) builds.
  Commit: Add the phone's image download setting
  Depends on: 2

## Outcome

- The engine takes a device-local image policy (`crates/koloda-sync/src/images.rs`): Always, Unmetered, or WhenShown,
  with whether the network is metered.
  `due_transfers` and `next_transfer_due` take which fetches may run (`Fetches`) and filter in SQL, so held fetches
  never starve uploads and the runner never wakes for them.
  Held fetches keep their place and still count in the status.
  Asked-for ids live in memory until their fetch stores them.
- `SyncHost` keeps the policy a host set before start and hands it to the engine under the lock that installs it; the
  engine itself starts outside that lock, since the phone sets the policy from its UI thread.
  The phone's façade gained `sync_set_image_downloads` and `sync_request_images`.
- The phone has "Download images" under Settings → Sync (Always by default), saved in `preferences.json` as
  `koloda:image-policy`; all preferences now share one storage per process (`appPreferences`).
  It reports the policy and `@react-native-community/netinfo`'s `isConnectionExpensive` before sync starts, on every
  network change, and before a background run; a network the system has not costed counts as metered.
  A card image whose bytes are missing asks the engine for them.
- Desktop and the CLI never set the policy; the engine's other metered pauses stay off on the phone (question 3).
- Docs: `PROTOCOL.md` §Download and §Metered networks, the sync and media specs, `STORAGE-BUCKETS.md`, the help
  corpus, and four device checks in `apps/mobile/README.md`.
- Manual verify: not run; the device checks need a fresh native build and join the deferred mobile device checks.

Spec: docs/specs/MEDIA.md, docs/specs/SYNC.md
Review: blocking 1 (REVIEW §Blocking, correctness: the host held the policy lock across the engine start)
Change rounds: 0
