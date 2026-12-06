//! Which queued image fetches run: the device's image policy, the network the host reports with it, and the images a
//! shown card asked for (`crates/koloda-sync-proto/PROTOCOL.md` §Download). Uploads never wait on it.
//!
//! INVARIANT: apart from the engine's metered pauses (`metered.rs`); the policy only holds fetches back.

use std::collections::BTreeSet;

use crate::engine::Shared;
use crate::error::SyncError;

/// When this device downloads the images its cards link.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum ImagePolicy {
    #[default]
    Always,
    /// Only on a network the host does not report as metered.
    Unmetered,
    /// Only the images a shown card asked for (`Engine::request_images`).
    WhenShown,
}

/// The policy and the network the host reports for it.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct ImageDownloads {
    pub policy: ImagePolicy,
    /// A metered network, or one in a low-data mode.
    pub is_metered: bool,
}

#[derive(Default)]
pub(crate) struct Images {
    downloads: ImageDownloads,
    /// Ids a shown card asked for, until their fetch stores them. Kept in memory: a card shown again asks again.
    requested: BTreeSet<String>,
}

impl Images {
    /// `None` when every fetch may run, else the ids that may.
    fn allowed(&self) -> Option<Vec<String>> {
        match self.downloads.policy {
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
        let is_waited_for = images.downloads.policy == ImagePolicy::WhenShown;
        drop(images);
        if is_new && is_waited_for {
            self.triggers.fire(false);
        }
        Ok(())
    }

    /// The fetches the policy lets run now: `None` for all of them.
    pub(crate) fn allowed_fetches(&self) -> Result<Option<Vec<String>>, SyncError> {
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
