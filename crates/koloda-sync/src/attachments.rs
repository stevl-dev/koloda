//! Attachment transfers after the cycle's rounds: uploads the server asked for and fetches of images remote cards link
//! (`crates/koloda-sync-proto/PROTOCOL.md` §Attachments, §Media routes, §Cycle). Audio and video go up in chunks.

use std::num::NonZeroU32;
use std::sync::Arc;
use std::time::Duration;

use koloda::app::utility::get_current_timestamp;
use koloda::domain::attachments::AddAttachmentData;
use koloda::domain::attachments::Attachment;
use koloda::repo::sync::attachments::{
    defer_for_room, defer_transfer, due_transfers, finish_attachment_check, finish_transfer, next_transfer_due,
    queue_missing_uploads, release_waiting_fetches, store_fetched, upload_chunk, upload_source, Direction, Fetches,
    Transfer, UploadSource,
};
use koloda::repo::sync::sync_state;
use koloda_sync_proto::transport::{
    AttachmentBody, Empty, ErrorCode, MediaChunk, MediaInfo, MediaUpload, MissingAttachments, MAX_MEDIA_CHUNK_BYTES,
    MAX_MISSING_IDS,
};

use crate::client::local_error;
use crate::engine::{Session, Shared};
use crate::error::SyncError;
use crate::runner::Event;
use crate::transport::Method;

const DUE_BATCH: usize = 16;
// WHY: transfers share the cycle with row sync; past this a cycle ends and the runner starts the next one at once.
const CYCLE_BYTES: usize = 64 * 1024 * 1024;

impl Shared {
    /// After a restore, asks the server once which linked images it lacks and queues an upload of each one this file
    /// holds: a backup can hold a card whose image went up after it was taken, and no push reports those bytes
    /// (`PROTOCOL.md` §Server restore). A check that stops part way runs again from the start.
    pub(crate) async fn check_missing_attachments(self: &Arc<Self>, session: &Session) -> Result<(), SyncError> {
        let is_due = self
            .blocking(|shared| sync_state(&shared.db))
            .await?
            .is_some_and(|state| state.is_checking_attachments);
        if !is_due {
            return Ok(());
        }
        let mut after = String::new();
        loop {
            let from = if after.is_empty() {
                String::new()
            } else {
                format!("&after={after}")
            };
            let page: MissingAttachments = self
                .cycle_client(session)
                .call::<(), _>(
                    Method::Get,
                    &format!(
                        "/v1/spaces/{}/attachments/missing?limit={MAX_MISSING_IDS}{from}",
                        session.space
                    ),
                    Some(&session.token),
                    None,
                )
                .await?
                .ok;
            let is_last = page.ids.len() < MAX_MISSING_IDS;
            after = page.ids.last().cloned().unwrap_or_default();
            self.blocking(move |shared| queue_missing_uploads(&shared.db, &page.ids))
                .await?;
            if is_last {
                return self.blocking(|shared| finish_attachment_check(&shared.db)).await;
            }
        }
    }

    /// Runs due transfers one at a time and returns whether any are still due. It stops early once a trigger arrives,
    /// so the rows a local change wrote go out before more images move.
    pub(crate) async fn transfer(self: &Arc<Self>, session: &Session) -> Result<bool, SyncError> {
        let generation = self.triggers.generation();
        let mut fetched = Vec::new();
        let result = self.transfer_due(session, generation, &mut fetched).await;
        if !fetched.is_empty() {
            self.forget_requested(&fetched)?;
            self.emit(Event::AttachmentsFetched { ids: fetched });
        }
        result
    }

    async fn transfer_due(
        self: &Arc<Self>,
        session: &Session,
        generation: u64,
        fetched: &mut Vec<String>,
    ) -> Result<bool, SyncError> {
        let mut moved = 0;
        loop {
            let now = get_current_timestamp()?;
            let allowed = self.allowed_fetches()?;
            let due = self
                .blocking(move |shared| due_transfers(&shared.db, now, DUE_BATCH, fetches(allowed.as_deref())))
                .await?;
            if due.is_empty() {
                return Ok(false);
            }
            for transfer in due {
                if moved >= CYCLE_BYTES || self.triggers.generation() != generation {
                    return Ok(true);
                }
                // INVARIANT: transfers are bulk on a metered network; once its allowance is spent they wait for the
                // host, not for the next cycle, so none is reported as still due (PROTOCOL.md, Metered networks).
                if !self.has_bulk_room()? {
                    self.hold_bulk()?;
                    return Ok(false);
                }
                self.check_time()?;
                let left = Left {
                    bytes: CYCLE_BYTES - moved,
                    generation,
                };
                moved += match transfer.direction {
                    Direction::Upload => self.upload(session, transfer, left).await?,
                    Direction::Fetch => self.fetch(session, transfer, fetched).await?,
                };
            }
        }
    }

    /// How long until the earliest transfer that waits on time is due: zero once it is, `None` when none waits.
    pub(crate) async fn transfer_wait_left(self: &Arc<Self>) -> Result<Option<Duration>, SyncError> {
        // INVARIANT: once a metered network's allowance is spent, transfers wait for the host; waking for a due one
        // would run cycles that move nothing, one after another (PROTOCOL.md, Metered networks).
        if !self.has_bulk_room()? {
            return Ok(None);
        }
        // WHY: a fetch the image policy holds is not waited for, or the runner would wake to move nothing.
        let allowed = self.allowed_fetches()?;
        let Some(due_at) = self
            .blocking(move |shared| next_transfer_due(&shared.db, fetches(allowed.as_deref())))
            .await?
        else {
            return Ok(None);
        };
        let now = get_current_timestamp()?;
        Ok(Some(Duration::from_millis(u64::try_from(due_at - now).unwrap_or(0))))
    }

    /// Makes every fetch that waits due at once, after a device stored an image, and starts a cycle for them
    /// (`PROTOCOL.md` §Download).
    pub(crate) async fn release_fetches(self: &Arc<Self>) {
        // WHY: with none released, as on the device that uploaded, a cycle would have nothing to fetch. A queue that
        // cannot be written leaves the fetches to their waits, which still wake the runner.
        let released = self.blocking(|shared| release_waiting_fetches(&shared.db)).await;
        if released.is_ok_and(|released| released > 0) {
            self.triggers.fire(false);
        }
    }

    /// Sends one queued attachment, or as much of an audio or video file as `left` allows, and returns the bytes it
    /// moved.
    async fn upload(self: &Arc<Self>, session: &Session, transfer: Transfer, left: Left) -> Result<usize, SyncError> {
        let id = transfer.id.clone();
        match self.blocking(move |shared| upload_source(&shared.db, &id)).await? {
            Some(UploadSource::Image(attachment, bytes)) => {
                self.upload_image(session, transfer, attachment, bytes).await
            }
            Some(UploadSource::Media(attachment)) => self.upload_media(session, transfer, attachment, left).await,
            None => Ok(0),
        }
    }

    async fn upload_image(
        self: &Arc<Self>,
        session: &Session,
        transfer: Transfer,
        attachment: Attachment,
        bytes: Vec<u8>,
    ) -> Result<usize, SyncError> {
        let body = AttachmentBody {
            mime: attachment.mime,
            width: attachment.width.and_then(NonZeroU32::new),
            height: attachment.height.and_then(NonZeroU32::new),
            bytes,
        };
        let size = body.bytes.len();
        let sent = self
            .cycle_client(session)
            .call::<_, Empty>(
                Method::Put,
                &path(session, &transfer.id),
                Some(&session.token),
                Some(&body),
            )
            .await;
        self.spend_transfer(size)?;
        match sent {
            Ok(_) => self.finish(transfer).await?,
            Err(error) => self.settle_upload(transfer, error).await?,
        }
        Ok(size)
    }

    /// Starts or resumes a chunked upload and sends chunks from the offset the server holds until the file is stored
    /// or `left` is spent. An upload that stops early stays due, and the next cycle resumes it from the server's
    /// offset.
    async fn upload_media(
        self: &Arc<Self>,
        session: &Session,
        transfer: Transfer,
        attachment: Attachment,
        left: Left,
    ) -> Result<usize, SyncError> {
        let size = u64::try_from(attachment.size).map_err(local_error)?;
        let info = MediaInfo {
            mime: attachment.mime,
            size,
            width: attachment.width.and_then(NonZeroU32::new),
            height: attachment.height.and_then(NonZeroU32::new),
        };
        let upload = format!("{}/upload", media_path(session, &transfer.id));
        let client = self.cycle_client(session);
        let mut moved = 0;
        let mut is_restarted = false;
        'start: loop {
            let started = client
                .call::<_, MediaUpload>(Method::Post, &upload, Some(&session.token), Some(&info))
                .await;
            let mut offset = match started {
                Ok(answer) => answer.ok.offset,
                // WHY: a server from before the media routes answers every route it lacks with `not_found`; the
                // upload waits for its update and holds back no other transfer.
                Err(SyncError::Server {
                    code: ErrorCode::NotFound,
                    ..
                }) => {
                    self.defer_waiting(transfer, "the server does not take audio and video yet")
                        .await?;
                    return Ok(moved);
                }
                Err(error) => {
                    self.settle_upload(transfer, error).await?;
                    return Ok(moved);
                }
            };
            while offset < size {
                if moved >= left.bytes || self.triggers.generation() != left.generation || !self.has_bulk_room()? {
                    return Ok(moved);
                }
                self.check_time()?;
                let id = transfer.id.clone();
                let length = usize::try_from(size - offset)
                    .map_or(MAX_MEDIA_CHUNK_BYTES, |rest| rest.min(MAX_MEDIA_CHUNK_BYTES));
                let chunk = self
                    .blocking(move |shared| upload_chunk(&shared.db, &id, offset, length))
                    .await?;
                let Some(bytes) = chunk.filter(|bytes| !bytes.is_empty()) else {
                    // WHY: a file that is gone or shorter than its row is not the attachment any more; the server
                    // would refuse what is left of it.
                    self.emit(Event::Error(format!(
                        "attachment {} was dropped: its file changed",
                        transfer.id
                    )));
                    self.finish(transfer).await?;
                    return Ok(moved);
                };
                let sent_bytes = bytes.len();
                let sent = client
                    .call::<_, MediaUpload>(
                        Method::Put,
                        &format!("{upload}?offset={offset}"),
                        Some(&session.token),
                        Some(&MediaChunk { bytes }),
                    )
                    .await;
                self.spend_transfer(sent_bytes)?;
                moved += sent_bytes;
                match sent {
                    // INVARIANT: the server answers the bytes it holds, which differ from a chunk's offset unless
                    // it failed to take the chunk; the next chunk starts there (PROTOCOL.md, Media routes).
                    Ok(answer) if answer.ok.offset != offset && answer.ok.offset <= size => offset = answer.ok.offset,
                    Ok(answer) => {
                        let message = format!("the server answered offset {} to a chunk at {offset}", answer.ok.offset);
                        self.defer_waiting(transfer, &message).await?;
                        return Ok(moved);
                    }
                    // WHY: the upload under way was removed, as after a day with no chunk; one start again begins
                    // it anew.
                    Err(SyncError::Server {
                        code: ErrorCode::NotFound,
                        ..
                    }) if !is_restarted => {
                        is_restarted = true;
                        continue 'start;
                    }
                    Err(error) => {
                        self.settle_upload(transfer, error).await?;
                        return Ok(moved);
                    }
                }
            }
            self.finish(transfer).await?;
            return Ok(moved);
        }
    }

    async fn settle_upload(self: &Arc<Self>, transfer: Transfer, error: SyncError) -> Result<(), SyncError> {
        match error {
            // WHY: a space with no room takes no bytes until it has room again; the upload waits, as a fetch the
            // server cannot serve yet does, and the status shows the space is over its quota.
            SyncError::Server {
                code: ErrorCode::InsufficientStorage,
                ..
            } => {
                let now = get_current_timestamp()?;
                self.blocking(move |shared| defer_for_room(&shared.db, &transfer, now))
                    .await
            }
            error if is_refused_for_good(&error) => self.drop_refused(transfer, &error).await,
            error if is_server_fault(&error) || is_refused_by_proxy(&error) => {
                self.defer_faulted(transfer, &error).await
            }
            error => Err(error),
        }
    }

    /// Counts the body bytes a transfer moved against the tick's budget and a metered network's allowance.
    fn spend_transfer(&self, bytes: usize) -> Result<(), SyncError> {
        self.spend_bytes(bytes)?;
        self.spend_bulk(u64::try_from(bytes).map_err(local_error)?)
    }

    /// Fetches one image and returns the bytes it moved. Until a device uploads it, the fetch waits and tries again.
    async fn fetch(
        self: &Arc<Self>,
        session: &Session,
        transfer: Transfer,
        fetched: &mut Vec<String>,
    ) -> Result<usize, SyncError> {
        let answer = self
            .cycle_client(session)
            .call::<(), AttachmentBody>(Method::Get, &path(session, &transfer.id), Some(&session.token), None)
            .await;
        let answer = match answer {
            Ok(answer) => answer,
            Err(SyncError::Server {
                code: ErrorCode::NotFound,
                ..
            }) => {
                self.defer(transfer).await?;
                return Ok(0);
            }
            Err(error) if is_refused_for_good(&error) => {
                self.drop_refused(transfer, &error).await?;
                return Ok(0);
            }
            Err(error) if is_server_fault(&error) => {
                self.defer_faulted(transfer, &error).await?;
                return Ok(0);
            }
            Err(error) => return Err(error),
        };
        self.spend_transfer(answer.bytes)?;
        let data = AddAttachmentData {
            bytes: answer.ok.bytes,
            width: answer.ok.width,
            height: answer.ok.height,
        };
        let id = transfer.id.clone();
        if self
            .blocking(move |shared| store_fetched(&shared.db, &id, &data))
            .await?
        {
            fetched.push(transfer.id);
        } else {
            self.emit(Event::Error(format!(
                "attachment {} arrived with bytes that do not match it, so it was not stored",
                transfer.id
            )));
        }
        Ok(answer.bytes)
    }

    async fn drop_refused(self: &Arc<Self>, transfer: Transfer, error: &SyncError) -> Result<(), SyncError> {
        self.emit(Event::Error(format!("attachment {} was dropped: {error}", transfer.id)));
        self.finish(transfer).await
    }

    // WHY: one image the server fails on waits out its backoff, so it does not hold back every other image; the host
    // hears of it, since only a fix on the server ends the waits.
    async fn defer_faulted(self: &Arc<Self>, transfer: Transfer, error: &SyncError) -> Result<(), SyncError> {
        self.defer_waiting(transfer, &error.to_string()).await
    }

    async fn defer_waiting(self: &Arc<Self>, transfer: Transfer, why: &str) -> Result<(), SyncError> {
        self.emit(Event::Error(format!(
            "attachment {} waits to retry: {why}",
            transfer.id
        )));
        self.defer(transfer).await
    }

    async fn defer(self: &Arc<Self>, transfer: Transfer) -> Result<(), SyncError> {
        let now = get_current_timestamp()?;
        self.blocking(move |shared| defer_transfer(&shared.db, &transfer, now))
            .await
    }

    async fn finish(self: &Arc<Self>, transfer: Transfer) -> Result<(), SyncError> {
        self.blocking(move |shared| finish_transfer(&shared.db, &transfer))
            .await
    }
}

// WHY: the server refuses these the same way on every retry; a server fault defers the transfer, and any other
// error, such as no reply, ends the cycle's transfers and leaves it queued for the next cycle.
fn is_refused_for_good(error: &SyncError) -> bool {
    matches!(
        error,
        SyncError::Server {
            code: ErrorCode::BadRequest | ErrorCode::TooLarge,
            ..
        }
    )
}

/// What is left of the cycle for a transfer: the bytes it may move, and the trigger generation it ran under.
#[derive(Clone, Copy)]
struct Left {
    bytes: usize,
    generation: u64,
}

fn path(session: &Session, id: &str) -> String {
    format!("/v1/spaces/{}/attachments/{id}", session.space)
}

fn media_path(session: &Session, id: &str) -> String {
    format!("/v1/spaces/{}/media/{id}", session.space)
}

fn is_server_fault(error: &SyncError) -> bool {
    matches!(error, SyncError::Server { status: 500..=599, .. })
}

// WHY: a proxy refuses a body over its own limit with a `4xx` that is not a sync reply, and refuses it again on every
// retry, so the upload waits like one the server failed on and holds back no other image. A `5xx` that is not a sync
// reply is a proxy that cannot reach the server, which is no reply (PROTOCOL.md, Upload).
fn is_refused_by_proxy(error: &SyncError) -> bool {
    matches!(
        error,
        SyncError::Transport {
            status: Some(400..=499),
            ..
        }
    )
}

fn fetches(allowed: Option<&[String]>) -> Fetches<'_> {
    allowed.map_or(Fetches::All, Fetches::Only)
}
