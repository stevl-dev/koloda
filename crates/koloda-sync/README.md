# koloda-sync

The sync engine on native devices: it calls `koloda-server` and drives `koloda`'s sync tables.
A library crate with no product surface of its own: the native hosts run it through `koloda_host::sync`,
so `docs/decisions/APP-ROLES.md` has no row for it.
It links `koloda` and `koloda-sync-proto`; the web host never syncs.

## Where it sits

A native host starts one `Engine` per database file.
The contract is `crates/koloda-sync-proto/PROTOCOL.md`; endpoint bodies come from that crate's `transport.rs`.
`koloda` owns every sync table and SQL statement; the engine only calls its sync functions.
The engine owns a tokio runtime, so host calls block until done; database work runs on its blocking threads.
The host passes in the transport, and the reader of free disk space, `SystemDisk` outside tests.
The host starts the background runner with an event sink and tells it about local commits, nudges, the network, and
the download policies.
It reads `status`, and on mobile runs bounded `tick`s instead.
A device's bearer token lives in the host's secret store under `sync.token.<device id>`.
A fork's, a claim's, or a space creation's token waits under `sync.pending_token.<nonce>` until the file records the
new device, and nowhere else.
A pending claim or creation keeps its nonce in `koloda`'s `sync_enrolling`, written after the token.
Once the file records an enrollment, a device switch, or a detach, it deletes the tokens that no longer apply.
A fork keeps the old device's token: another copy of the file on the machine may share the secret store and use it.
A delete that fails then emits `Event::Error` and the call succeeds; a re-attach also removes the old device's token.

## Architectural Map

- `src/lib.rs` — crate root.
- `src/engine.rs` — `Engine`: the runtime, host calls, space creation, the claim or creation kept pending until the
  file records it, the session a cycle uses, and running the cycle again on a restored epoch.
  The host hears of the rows a cycle changed before its image transfers start, so a slow download holds back no card.
- `src/cycle.rs` — the cycle: the Add an untouched seed's join left unfinished, the device record (with the
  schemas the space writes, noted before any push) and the behind check, re-bootstrap when the server left the file behind, held writes and waiting uploads released once the space
  has room, push, `hot` to head, `cold` to the recorded head, a lane held at an envelope this app cannot read, the
  skew pause, a push refused as ahead (re-stamped once, then waiting for server time), and repair after catch-up.
  A push refused whole for another reason ends the cycle only after the round's pulls, and the transfers still run.
- `src/push.rs` — pushing the outbox in batches and handing each reply, loss, or refusal to `koloda`; heal and
  backfill top the outbox up before each batch while the space has room, and a reply that moves skew past the
  tolerance stops the push once it is settled.
- `src/restore.rs` — a server restore the server reported: heal starts the re-push scan; an authoritative restore is
  held until the host calls `accept_restore`, which discards local data so the next cycle bootstraps.
  The device list, a revoke, a new pairing code, a detach, a re-attach, a join's or an Add's probe, and a Replace's
  device check apply a restore they meet and repeat on its epoch, at most three times.
  Only a re-attach's and a detach's calls repeat across an authoritative restore; the others fail.
  Any other host call applies the restore and fails once.
- `src/fork.rs` — a file behind its own record forks to a new device id: the pending token and nonce, stored before
  the call, receipts, and the switch.
  A file that leaves its space meanwhile does not switch, and the device the fork made is revoked.
- `src/pairing.rs` — pairing codes, preview, and joining a space: blank, seed-only, a used file through Add or
  Replace, or a detached file re-attaching under a new device id, after applying a restore the space had since.
  A file attached to another space is refused before its code is claimed; it detaches first.
  A claim the file has not recorded skips the preview on the next join with its code and claims again with the same
  nonce and token; only `pairing_failed` drops it.
- `src/runner.rs` — the background runner: triggers, coalescing, the poll and how long it waits while the events
  socket is open, backoff, events, and tick budgets.
  A file in no space, holding an authoritative restore, unknown to the server, or meeting a newer server waits for a
  trigger: no poll, no backoff, and no `Error` event.
  A push waiting on server time cuts the idle sleep short: the runner wakes when the wait ends, not at the next poll.
  So does a transfer that waits, unless a metered pause or a paused bootstrap holds transfers back.
- `src/events.rs` — the events socket while the runner runs: the session it listens with, reconnects, and nudges
  that start a cycle, held back while one runs.
  A change in a nudge's upload count releases the fetches that wait, also held back while a cycle runs.
- `src/status.rs` — the state the host shows, why the last cycle stopped (an authoritative restore waiting for the
  host among the reasons), the lane held at an envelope this app cannot read, whether the space is over its quota,
  whether bulk transfers wait on a metered network, when a push waiting for server time resumes, and how far behind
  each lane is.
- `src/devices.rs` — the device list, revoking another device, and detaching this file, also when its token is gone,
  the server no longer knows it, or an authoritative restore waits for the host.
- `src/metered.rs` — bulk transfers on a metered network: the network the host reports, the bootstrap and outbox
  checks, the allowance counted work spends, and the call that lifts the pause.
  The push's top-up records the pause whenever it finds the allowance spent with heal or backfill rows left, so a
  scan that a cold page or an image starved shows it too.
- `src/images.rs` — the device's download policies, one for images and one for audio and video: which queued fetches
  run, by each fetch's kind and the network the host reports with them, and the attachments a shown card asked for.
  The transfers and the runner's wait read it; uploads never wait on it.
- `src/disk.rs` — the free-disk preflight before a bootstrap applies, and the free-space reader the host passes in.
- `src/bootstrap.rs` — a join bootstrap and a re-bootstrap from a snapshot lease: streams, catch-up, heartbeats,
  restarts, a stop that gives the lease back at an envelope this app cannot read, and absence cleanup at the end.
  Each lease raises the mark generation before its pages.
- `src/attachments.rs` — attachment uploads and fetches after the cycle's rounds: the one check after a restore of
  the images the server lacks, chunked uploads of audio, video, SVG, and images over 5 MiB that resume from the
  server's offset, downloads of them by runs that resume from the bytes held, retries and waits, early stops, and the
  event that tells the host which attachments arrived.
  A transfer the server fails on, or an upload a proxy refuses, waits out its backoff while the others go on.
  One that gets no reply waits out its backoff too, and ends the cycle's transfers; the next cycle starts with another.
- `src/client.rs` — CBOR and zstd bodies, the reply envelope and a sync reply this app cannot read, the skew estimate,
  retries, the server URL rule, and the epoch and the schemas this app writes, both of which every device call names.
- `src/transport.rs` — `Transport`, one request and its raw reply, and the events socket; `HttpTransport` sends both
  with reqwest.
- `src/error.rs` — `SyncError`, and `ending`, the one place that classes how a cycle ended: a limit, a pause, a wait,
  or a fault.
  A new variant states its class there and its `Stop` in `Stop::of` in the same change.
  `SyncError` is the error the crate reports: a hand-written enum with `fmt::Display` and `std::error::Error`,
  and `From<AppError>` for local failures; the crate uses neither `thiserror` nor `anyhow`.
  `TransportError` in `src/transport.rs` is the one other error type: the message a `Transport` returns when no
  complete reply arrived, with no `Display`.
  `src/client.rs` retries it, then reports `SyncError::Transport`.
  A new failure is a variant of `SyncError`, not a new error type.

- `tests/engine/` — one test binary; `common.rs` calls `koloda-server`'s router in process through a `Transport`,
  on a server clock offset from system time; its backup and restore swap the router every device calls.
  Events sockets run over an in-memory pipe, and only once a test serves them.
  The tests link the crate with its `test-hooks` feature, which no host enables: seams such as
  `Engine::on_upload_noted` that order a socket's work against a cycle's without sleeps.
- `tests/engine/histories/` — random histories of three devices in one space, two ignored tests.
  `every_fault` compares every device with two that join last.
  `latest_write_wins` leaves out devices that go back to an old copy of their file, and also checks that the space
  holds the latest write of each field group and nothing that a user deleted.
  - Run them with `cargo test -p koloda-sync --test engine histories:: -- --ignored`.
    `HISTORIES_SEED` is the first seed and `HISTORIES_COUNT` how many histories run.
    A seed always takes the same steps, but ids and times are new in each run.
    A failure that hangs on which of two ids is higher shows only in some replays.
    `HISTORIES_TRACE=<0 to 2>` adds that device's sync state to the log after each step.
  - A failure prints the differences, the history, and the command that replays it.
    `agents/TESTING.md` (§Sync crates) says what to do with it, and when the nightly run starts them.
  - They cannot see a sync that stops, since every limit is lifted before the comparison.
    They have no images, no wrong clocks, no metered network, and no restore that replaces every device's data.

### Does NOT own (prevent scope creep)

- Sync tables, capture, apply, backfill, join, and repair — `koloda`
- Envelope encoding and endpoint bodies — `koloda-sync-proto`
- What the server stores and decides — `koloda-server`
- Commands, settings screens, and the join wizard — the native hosts

## Rejected designs

These are prohibitions, not open options; each was weighed in an architecture review and rejected.

- No typed cycle ending in place of the signal variants of `SyncError` (`Behind`, `Restored`, `BudgetSpent`,
  `Held`, `Metered`).
  They unwind through pull, push, and bootstrap with `?`; a typed ending needs a match at each of those calls.
- No `Client` that applies a server restore itself.
  It borrows a transport and holds no database, and a cycle starts again from the top after a restore.
- No move of the `repo/sync` modules that only the engine calls into `koloda-sync`.
  They share private helpers with capture, and migrations stay in `koloda`, so the `sync_*` tables would have two
  owners.

## Read next

- `crates/koloda-sync-proto/PROTOCOL.md` — the contract the engine follows
- `crates/koloda/README.md` — the sync functions the engine calls
- `agents/TESTING.md` — engine behavior is pinned by tests against the real server
