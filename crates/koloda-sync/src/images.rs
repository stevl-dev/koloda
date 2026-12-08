//! Which queued fetches run: the device's policy for images and its policy for audio and video, the network the host
//! reports with them, and the attachments a shown card asked for (`crates/koloda-sync-proto/PROTOCOL.md` §Download).
//! Uploads never wait on them.
//!
//! INVARIANT: apart from the engine's metered pauses (`metered.rs`); the policy only holds fetches back.

use std::collections::BTreeSet;

use crate::engine::Shared;
use crate::error::SyncError;

/// When this device downloads the attachments of one kind its cards link.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum ImagePolicy {
    #[default]
    Always,
    /// Only on a network the host does not report as metered.
    Unmetered,
    /// Only the attachments a shown card asked for (`Engine::request_images`).
    WhenShown,
}

/// The policies and the network the host reports for them. A host that sets none downloads everything.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct ImageDownloads {
    pub policy: ImagePolicy,
    /// The policy for audio and video.
    pub media_policy: ImagePolicy,
    /// A metered network, or one in a low-data mode.
    pub is_metered: bool,
}

/// Which fetches each policy lets run now: `None` for all of them, else the ids that may.
#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub(crate) struct Allowed {
    pub(crate) images: Option<Vec<String>>,
    pub(crate) media: Option<Vec<String>>,
}

impl Allowed {
    pub(crate) fn is_image_allowed(&self, id: &str) -> bool {
        is_in(self.images.as_deref(), id)
    }

    pub(crate) fn is_media_allowed(&self, id: &str) -> bool {
        is_in(self.media.as_deref(), id)
    }
}

fn is_in(allowed: Option<&[String]>, id: &str) -> bool {
    allowed.is_none_or(|ids| ids.iter().any(|allowed| allowed == id))
}

#[derive(Default)]
pub(crate) struct Images {
    downloads: ImageDownloads,
    /// Ids a shown card asked for, until their fetch stores them. Kept in memory: a card shown again asks again.
    requested: BTreeSet<String>,
}

impl Images {
    fn allowed(&self) -> Allowed {
        Allowed {
            images: self.allowed_under(self.downloads.policy),
            media: self.allowed_under(self.downloads.media_policy),
        }
    }

    /// `None` when every fetch `policy` covers may run, else the ids that may.
    fn allowed_under(&self, policy: ImagePolicy) -> Option<Vec<String>> {
        match policy {
            ImagePolicy::Always => None,
            ImagePolicy::Unmetered if !self.downloads.is_metered => None,
            ImagePolicy::Unmetered => Some(Vec::new()),
            ImagePolicy::WhenShown => Some(self.requested.iter().cloned().collect()),
        }
    }
}

impl Shared {
    pub(crate) fn set_image_downloads(&self, downloads: ImageDownloads) -> Result<(), SyncError> {
        let mut images = self.lock(&self.images)?;
        if images.downloads == downloads {
            return Ok(());
        }
        images.downloads = downloads;
        drop(images);
        self.triggers.fire(false);
        Ok(())
    }

    pub(crate) fn request_images(&self, ids: Vec<String>) -> Result<(), SyncError> {
        let mut images = self.lock(&self.images)?;
        let mut is_new = false;
        for id in ids {
            is_new |= images.requested.insert(id);
        }
        let is_waited_for = [images.downloads.policy, images.downloads.media_policy].contains(&ImagePolicy::WhenShown);
        drop(images);
        if is_new && is_waited_for {
            self.triggers.fire(false);
        }
        Ok(())
    }

    /// The fetches each policy lets run now.
    pub(crate) fn allowed_fetches(&self) -> Result<Allowed, SyncError> {
        Ok(self.lock(&self.images)?.allowed())
    }

    pub(crate) fn forget_requested(&self, fetched: &[String]) -> Result<(), SyncError> {
        let mut images = self.lock(&self.images)?;
        for id in fetched {
            images.requested.remove(id);
        }
        Ok(())
    }
}
