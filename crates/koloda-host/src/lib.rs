//! The data commands of the native hosts, defined once: the desktop addon and the phone's façade both run them
//! through [`dispatch`] (`docs/decisions/HOST-COMMANDS.md`).
//!
//! Each command is a repo call with a JSON argument and a JSON result, and two flags the host acts on:
//! whether it tells the sync engine of a local change, and whether the desktop renderer may call it.
//! The host picks the thread [`dispatch`] runs on, and it alone knows how to reach the sync engine.
//!
//! [`sync`] is the sync host both run on a thread of their own; it is not a data command.
//! [`optimizer`] runs FSRS weight optimization, and [`worker`] is the thread each host queues its calls on.

mod commands;
pub mod optimizer;
pub mod sync;
mod wire;
pub mod worker;

pub use commands::{dispatch, HostCommand, HOST_COMMANDS};
#[cfg(feature = "ts")]
pub use commands::{host_command_list_ts, HostCommandTypes, HostCommandsTs};
pub use wire::{
    AddAttachmentArgs, AttachmentFile, ConversationAttachment, ConversationAttachmentContent, IdArgs, IdsArgs,
    PathArgs, SettingsNameArgs, SettingsWriteArgs,
};

/// Who may call a command.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Exposure {
    /// Any caller, the desktop renderer included.
    Renderer,
    // INVARIANT: the desktop registers no renderer channel for a main-only command: one returns usable secrets,
    // another reads any file it is given by path, another names where a stored file is, and another stores the bytes
    // main fetched for a link, since the renderer adds card files by path.
    /// The host's own code only: Electron main, or the phone's JS (`docs/decisions/MOBILE-HOST.md`).
    MainOnly,
}

impl Exposure {
    pub fn as_str(self) -> &'static str {
        match self {
            Exposure::Renderer => "renderer",
            Exposure::MainOnly => "main-only",
        }
    }
}

/// Finds a command by name.
pub fn command(name: &str) -> Option<&'static HostCommand> {
    HOST_COMMANDS.iter().find(|command| command.name == name)
}
