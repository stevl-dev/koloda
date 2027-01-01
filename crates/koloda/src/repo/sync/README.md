# Sync modules (`src/repo/sync/`)

How each sync path in `koloda` captures, applies, pushes, and recovers.
The module map is the `mod.rs` rustdoc.
The wire rules, field-group merge, and clocks are in `crates/koloda-sync-proto/PROTOCOL.md`.
Cite its sections from here.

**Sync capture** — every product write path opens `Capture::begin` inside its transaction.

- Record only the field groups whose values changed; a save that changes nothing records nothing.
- Call `Capture::delete` before deleting product rows; it reads descendants to forget their registers.
- A capture refuses a write that takes its cohort past one push's caps (PROTOCOL.md §Cohorts).
  A write path that may pass them opens a new `Capture` per chunk in its transaction; `delete_entries` opens one per
  1,000 entries, and `apply_algorithm_optimization` and `reschedule_algorithm_cards` one per 1,000 cards.
  `reset_cards_progress`, `set_cards_due_date`, and `set_cards_suspended` open one per 2,000 envelopes,
  since a card brings up to five while backfill runs.
- Capture is a no-op until the database is enrolled, so web parity and non-sync tests are unaffected.
- Capture seals each kind at the schema the space writes it at (`WriteSchemas`, from `sync_state.write_schemas`).
  A group the space does not write yet goes to `sync_held` as `space_schema` instead of the outbox
  (PROTOCOL.md §Schema versions); heal skips such a group the same way.
- While backfill runs, `Capture::write` first backfills any unstamped row its envelope names (`backfill::touch`).
  Backfill itself writes through `write_envelope`, which skips that check.

**Remote apply** — `apply_page` writes product rows with its own SQL, never through repo write paths that capture.
`apply_snapshot_page` applies a bootstrap page by the same rule and leaves the cursors alone; `finish_bootstrap`
removes what only an earlier lease of that bootstrap delivered, sets `cold`'s cursor, and clears the flag.

- A page stops at the first entry this app cannot read: what precedes it applies, the cursor stays just below it,
  and the `Hold` says whether the bytes are corrupt or need an app update.
  A payload that decodes but breaks a domain rule apply checks is corrupt; `breaks_domain_rule` in `decode` checks it.
  A delete or reset whose payload alone does not decode applies from its header.
- A remote write that went through one would re-enter the outbox.
- Repairs of pointers to a dead referent are the exception.
  `repair.rs` publishes them through `Capture::write_after`, at the stamp right after the write each one replaces, so
  that a choice this device has not pulled yet still wins.
  A repaired algorithm pointer also replays its deck's card memory and publishes the cards after the pointer.
  Only a row that has no register, or whose create never left, is captured as a local write.
- Two-replica tests exchange outboxes through `FakeSpace` in `tests/common/sync.rs`.

**Push settlement** — `push_batch` marks whole cohorts in flight; the engine sends them and reports back.

- `settle_push` applies every outcome in one transaction; `fenced` and `drop_entity` delete through apply's
  `delete_entity` and `drop_entity`, so a settled delete matches an applied one.
  A `fenced` algorithm or template stays until its tombstone is pulled, since only that names the successor; its write
  waits in `sync_held` as `fenced`, and `repair_after_catch_up` deletes what no tombstone removed.
- `push_lost` fixes the batch's cohorts; `push_refused` returns first-time cohorts to `local`.
- After `stamp_ahead`, `unfix_unconsumed` returns a `fixed` cohort above the server's limit to `local` when the device
  record shows no member consumed; `highest_pending_hlc` tells the engine how long a push that stays refused waits.
- `release_held` puts `quota` and `dependency` holds back at the tail with their stamps, in `fixed` cohorts, renumbers
  their registers, origins, or tombstones, and moves pending rows behind them.
  `at_current_schema` seals a row again when a restore took the space to another schema since, and leaves one of a
  group the space does not write waiting as `space_schema`; every release goes through it.
  A held update whose register moved on is dropped.
  With no `quota` hold left, it still releases a `dependency` row whose create no longer waits.
- `note_write_schemas` takes each device record's `write_schema`; on a change it seals unsent rows again.
  On every record it releases what the schemas clear, through the same requeue as `release_held`.
  A `space_schema` row goes right after the last pending row of its commit, so no cohort is split.
- A row in flight when `push_batch` runs means an earlier push never settled; its cohort is fixed.
- `settle_push` records the highest seq it saw consumed; `standing` compares it with the device record, and
  `has_foreign_receipt` tells a seq this file dropped from one another copy pushed.

**Attachment transfers** — `settle_push` queues an upload for each `missing_attachments` id the file holds;
remote apply queues a fetch for each linked id the file lacks.

- After a restore, or a device switch that settled a row by its receipt, `queue_missing_uploads` queues what the
  server's missing list names and the file holds, and `finish_attachment_check` ends the one check
  (`sync_state.is_checking_attachments`).
- `due_transfers` drops a fetch whose image arrived, and a retry no entry links any more; only retries pay for the
  entry scan. The queue pins nothing, so the startup sweep is unchanged.
  It reads the due rows a page at a time in index order, reading on past dropped fetches.
- `store_fetched` checks the hash and validates like an add, then writes through `insert_attachment`, the one insert
  that `add_attachment` uses too; bytes are staged to the media folder through `attachment_bytes` only.
- `release_deferred_uploads` makes every upload deferred by `defer_for_room` (a `507`) due at once; the engine calls
  it beside `release_held` when the device record shows room.
  An upload `defer_transfer` deferred after a server fault keeps its backoff (`is_waiting_for_room`).
- `restart_backoff` takes a transfer in chunks back to the first step of its backoff once an attempt moved a chunk.
- `next_transfer_due` gives the engine's runner the time to wake for the earliest wait, leaving out uploads that
  wait for room.
- `release_waiting_fetches` makes every fetch that waits due at once, with its backoff reset, when the events
  socket reports an upload; uploads keep their own waits.

**Re-stamp** — `restamp_local_cohorts` walks the `local` cohorts in one transaction, one new stamp per cohort.

- Its floor is not `last_hlc`: a clock set ahead moved `last_hlc` with the stamps it gave local cohorts.
  It is `stable_hlc`, which apply and push settlement (`mark_consumed`) raise, and every cohort that is not `local`.
- A cycle that stops for skew calls `pause_clock`; `restamp_local_cohorts` clears the pause.
- It moves exactly the registers, origins, and tombstones that still hold a member's old stamp.
- `is_lost_reset` leaves a pending reset where it is once a grade that will not move has beaten it.
- A cohort with no consumed member outlives its outbox rows while a `space_schema` row waits, so that row moves too.

**Re-bootstrap** — `begin_rebase` opens the barrier once; `begin_lease` raises the mark generation before each
lease's pages. `apply_create` marks every create it meets while a join bootstrap or the barrier is open, duplicates
included. `finish_rebase` and `finish_bootstrap` remove what the finishing lease left unmarked.

- Removal goes through apply's `remove_entity`, the path an applied tombstone takes, minus the tombstone.
- `settle_sent` runs before the first lease and settles the rows in flight that have a receipt, so a create still in the
  outbox or in `sync_held` is unsent, not absent.

**Device switch** — `switch_device` settles accepted rows through `settle_item`, the path a push reply takes.

- A receipt matches a row at any schema of its group (`is_same_write`), since a raise seals waiting rows again.
- `settle_push` sets `sync_cohorts.has_consumed`; only such a cohort stays `fixed` across a switch.
- The caller stores the new token before the fork call, under `sync.pending_token.{nonce}`, and copies it to
  `sync.token.{device}` before `switch_device`. The id swap, the pending rows' new sender and stamps, and a
  re-attach's server URL and pending claim are one transaction.
- A detached file switches only for a re-attach: leaving does not wait for a cycle, so it can come during a fork.
- `step_local_cohorts` moves each `local` cohort one step past its own stamp, so an unsent write keeps its time.
- `requeue_consumed` puts the writes the space held for the old sender back in the outbox, ahead of the pending rows.
  The sequence goes on, since the `space_schema` and `fenced` rows that stay in `sync_held` share it.

**Heal** — `begin_heal` stores a restore's cutoffs and restarts the scan; `heal_batch` enqueues the next batch.

- `finish_bootstrap` and `finish_rebase` keep the snapshot's hot head as `bootstrap_head_hot`; a restore below it opens
  the re-bootstrap barrier, since the snapshot lacked what was already deleted and a pull leaves out own rows.
- One call scans at most `SCAN_ROWS` rows and resumes from the last id it scanned, so it may enqueue nothing.
- A write is re-encoded from the row with its stored stamp: creates through each repo's `create_payload`, update
  groups from the row and the register's `product_ts`, tombstones from `sync_tombstones` (which keeps an entry's
  deck and a card's entry).
- `begin_heal` lowers `last_observed_server_seq` to the file's own cutoff, so `standing` sees what another copy of the
  file pushed to the restored server first.
- `begin_heal` drops the rows in flight above the restored server's `last_sender_seq` (`leave_flight`): the scan
  encodes their writes again at the schema that server takes. Rows at or below it stay for a replay.
  In a re-attach that seq is the new device's, so the old sender's cutoff counts instead.
- A write of this device still waiting in the outbox is not encoded again; one that went in flight since is.
  `Writer::finish` moves the waiting commits that the batch met, and those captured after them, behind the batch.
  A commit released from a hold that still holds a create is encoded again instead, in the scan's order: a write in
  flight may need that create.
- The row a write lives in takes the re-push's sender and seq; each batch is a `fixed` cohort with `has_consumed`.
- A write whose group the restored space does not write goes to `sync_held` as `space_schema`, once per group.
- `finish_rebase` keeps a create above its sender's cutoff while the scan runs.

**Authoritative restore** — `hold_authoritative` records the restore; `reset_for_authoritative` runs only once the
host accepts it.

- It deletes product rows through join's `delete_product_rows`, the list Replace uses, and empties every table in
  join's `SYNC_TABLES` but `sync_state` and `sync_enrolling`; a pending claim outlives it.
- `next_sender_seq` and `last_observed_server_seq` rise to the server's record, so the reset file is neither a seq
  reuser nor read as behind.

**Detach** — `detach` records when the file left its space, and why; the engine sends nothing for a detached file,
and capture keeps recording for a later re-attach.

- The reason is `revoked` or `pair_again`, and the engine's status shows it; `switch_device` clears it with the time.
- The engine records the detach before it deletes the token, so a failed delete still leaves the file detached.
  That delete emits `Event::Error` and the detach succeeds; a re-attach removes the token it left.

**Backfill** — `enroll_device` reserves one stamp per backfill phase.
`backfill_batch` scans rows written before enrollment into the outbox, capped by envelopes and by bytes.

- Each kind's create payload comes from its stored row (`create_payload` in its repo), shared with the create paths.
- A joiner skips seed rows, the seed algorithm's revisions, and `learning`; only the space's creator backfills them.
- Backfill tests drain into `FakeSpace` and call `assert_referents_first`.

**Join** — `join_mode` tells a file's mode from its rows and sync state.
`begin_import` records a claim with its server URL and epoch: it clears every `sync_*` table and leaves the file
`import_pending`.

- While pending, `Capture` records nothing, and `backfill_batch` and `apply_page` refuse.
- The space id is stored at enrollment; only an `active` file in the same space re-attaches.
  One `active` in another space and not detached is `AttachedElsewhere`, which the engine refuses.
- `add_to_space` keeps, deletes, or remints seed rows, remints known rows with their dependents, then reserves the
  backfill stamps as a joiner.
  Entries move `REMINT_CHUNK` at a time, keyed by rowid, with their cards and the cards' reviews, before their decks
  move; a known card under an entry that stays moves after them.
- A join bootstrap ends with the same absence cleanup as a re-bootstrap. A row with no create origin stays.
- `replace_with_space` deletes product rows only; `join_blank` seeds a blank joiner with `seed_joiner` and enrolls
  it in one transaction, so a stop between them leaves the file blank.
- A claim or a space creation waits in `sync_enrolling` (`store_enrolling`) until the transaction that records it
  clears the row: `enroll_device`, `begin_import` (through `SYNC_TABLES`), or a re-attach's `switch_device`.
  A fork's switch leaves it.
- Join tests probe through `FakeSpace::probe`; `copy_of` stands in for a copied file.
