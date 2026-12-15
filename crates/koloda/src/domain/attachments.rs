//! Attachment metadata, the add payload, and byte validation — mirrors `@koloda/srs` attachments.
//!
//! Format comes from magic bytes only, never a file extension or a declared MIME type.

use std::num::NonZeroU32;

use serde::{Deserialize, Serialize};

use crate::app::error::{error_codes, AppError};
use crate::domain::time::{deserialize_timestamp, serialize_timestamp};

// INVARIANT: the cap of an image held in a database, the web host's card images and the assistant's, and of the sync
// protocol's one-body image route. The desktop and phone hosts store card images in files, under
// `IMAGE_ATTACHMENT_MAX_BYTES`.
pub const ATTACHMENT_MAX_BYTES: usize = 5_242_880;

pub const MIME_PNG: &str = "image/png";
pub const MIME_JPEG: &str = "image/jpeg";
pub const MIME_GIF: &str = "image/gif";
pub const MIME_WEBP: &str = "image/webp";
pub const MIME_AVIF: &str = "image/avif";

// INVARIANT: audio and video are card media too, with caps of their own (docs/specs/MEDIA.md). `sniff_image_mime`
// stays images only.
pub const IMAGE_ATTACHMENT_MAX_BYTES: usize = 104_857_600;
pub const AUDIO_ATTACHMENT_MAX_BYTES: usize = 104_857_600;
pub const VIDEO_ATTACHMENT_MAX_BYTES: usize = 524_288_000;

pub const MIME_MP3: &str = "audio/mpeg";
pub const MIME_M4A: &str = "audio/mp4";
pub const MIME_OGG: &str = "audio/ogg";
pub const MIME_WAV: &str = "audio/wav";
pub const MIME_MP4: &str = "video/mp4";
pub const MIME_WEBM: &str = "video/webm";
pub const MIME_MOV: &str = "video/quicktime";

const AUDIO_MIMES: [&str; 4] = [MIME_MP3, MIME_M4A, MIME_OGG, MIME_WAV];
const VIDEO_MIMES: [&str; 3] = [MIME_MP4, MIME_WEBM, MIME_MOV];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AttachmentKind {
    Image,
    Audio,
    Video,
}

// INVARIANT: the conversation store takes images under the rules of images held in a database (`validate`), plus PDF
// and text files (docs/decisions/MEDIA-STORAGE.md). Card attachments stay images, audio, and video.
pub const CONVERSATION_PDF_MAX_BYTES: usize = 20_971_520;
pub const CONVERSATION_TEXT_MAX_BYTES: usize = 1_048_576;
pub const MIME_PDF: &str = "application/pdf";
pub const MIME_TEXT: &str = "text/plain";

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct Attachment {
    pub id: String,
    // WHY: Rust keeps a `String` and validates it on write; the union is the TS type's, held in step by
    // `libs/native-host/src/lib/generated-types.test.ts`.
    #[cfg_attr(
        feature = "ts",
        ts(
            type = "\"image/png\" | \"image/jpeg\" | \"image/gif\" | \"image/webp\" | \"image/avif\" | \"audio/mpeg\" | \"audio/mp4\" | \"audio/ogg\" | \"audio/wav\" | \"video/mp4\" | \"video/webm\" | \"video/quicktime\""
        )
    )]
    pub mime: String,
    pub size: i64,
    pub width: Option<u32>,
    pub height: Option<u32>,
    #[serde(deserialize_with = "deserialize_timestamp", serialize_with = "serialize_timestamp")]
    #[cfg_attr(feature = "ts", ts(type = "Date"))]
    pub created_at: i64,
}

#[derive(Debug, Clone)]
pub struct AddAttachmentData {
    pub bytes: Vec<u8>,
    // INVARIANT: positive when present — twin of `@koloda/srs` `z.int().positive()`.
    pub width: Option<NonZeroU32>,
    pub height: Option<NonZeroU32>,
}

impl AddAttachmentData {
    /// The image rules of a store that holds images in its database, twin of `@koloda/srs` `addAttachmentSchema`.
    pub fn validate(&self) -> Result<&'static str, AppError> {
        if self.bytes.len() > ATTACHMENT_MAX_BYTES {
            return Err(AppError::new(error_codes::VALIDATION_ATTACHMENTS_TOO_LARGE, None));
        }
        sniff_image_mime(&self.bytes).ok_or_else(|| AppError::new(error_codes::VALIDATION_ATTACHMENTS_FORMAT, None))
    }

    /// A card image under the desktop and phone hosts' image cap.
    pub fn validate_card_image(&self) -> Result<&'static str, AppError> {
        let mime = sniff_image_mime(&self.bytes)
            .ok_or_else(|| AppError::new(error_codes::VALIDATION_ATTACHMENTS_FORMAT, None))?;
        match card_media_size_error(mime, self.bytes.len() as u64) {
            Some(code) => Err(AppError::new(code, None)),
            None => Ok(mime),
        }
    }

    /// The card media rules of the desktop and phone hosts: an image, or audio or video under its kind's cap.
    pub fn validate_card_media(&self) -> Result<&'static str, AppError> {
        let mime = sniff_card_media_mime(&self.bytes)
            .ok_or_else(|| AppError::new(error_codes::VALIDATION_ATTACHMENTS_FORMAT, None))?;
        match card_media_size_error(mime, self.bytes.len() as u64) {
            Some(code) => Err(AppError::new(code, None)),
            None => Ok(mime),
        }
    }

    pub fn validate_for_conversation(&self) -> Result<&'static str, AppError> {
        let mime = sniff_conversation_attachment_mime(&self.bytes)
            .ok_or_else(|| AppError::new(error_codes::VALIDATION_CONVERSATION_ATTACHMENTS_FORMAT, None))?;
        let (max_bytes, too_large) = match mime {
            MIME_PDF => (
                CONVERSATION_PDF_MAX_BYTES,
                error_codes::VALIDATION_CONVERSATION_ATTACHMENTS_PDF_TOO_LARGE,
            ),
            MIME_TEXT => (
                CONVERSATION_TEXT_MAX_BYTES,
                error_codes::VALIDATION_CONVERSATION_ATTACHMENTS_TEXT_TOO_LARGE,
            ),
            _ => return self.validate(),
        };
        if self.bytes.len() > max_bytes {
            return Err(AppError::new(too_large, None));
        }
        Ok(mime)
    }
}

#[derive(Debug, Clone, Deserialize)]
#[cfg_attr(feature = "ts", derive(ts_rs::TS))]
#[serde(rename_all = "camelCase")]
pub struct SweepAttachmentsData {
    #[serde(deserialize_with = "deserialize_timestamp")]
    #[cfg_attr(feature = "ts", ts(type = "Date"))]
    pub created_before: i64,
}

pub fn sniff_image_mime(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Some(MIME_PNG);
    }
    if bytes.starts_with(b"\xff\xd8\xff") {
        return Some(MIME_JPEG);
    }
    if bytes.starts_with(b"GIF87a") || bytes.starts_with(b"GIF89a") {
        return Some(MIME_GIF);
    }
    if has_at(bytes, 0, b"RIFF") && has_at(bytes, 8, b"WEBP") {
        return Some(MIME_WEBP);
    }
    if is_avif(bytes) {
        return Some(MIME_AVIF);
    }
    None
}

// Twin: `sniffCardMediaMime` in `@koloda/srs`.
pub fn sniff_card_media_mime(bytes: &[u8]) -> Option<&'static str> {
    sniff_image_mime(bytes)
        .or_else(|| sniff_audio_mime(bytes))
        .or_else(|| sniff_video_mime(bytes))
}

pub fn attachment_kind(mime: &str) -> AttachmentKind {
    if AUDIO_MIMES.contains(&mime) {
        AttachmentKind::Audio
    } else if VIDEO_MIMES.contains(&mime) {
        AttachmentKind::Video
    } else {
        AttachmentKind::Image
    }
}

// Twin: `getCardMediaSizeError` in `@koloda/srs`.
pub fn card_media_size_error(mime: &str, size: u64) -> Option<&'static str> {
    let (max_bytes, too_large) = match attachment_kind(mime) {
        AttachmentKind::Image => (
            IMAGE_ATTACHMENT_MAX_BYTES,
            error_codes::VALIDATION_ATTACHMENTS_IMAGE_TOO_LARGE,
        ),
        AttachmentKind::Audio => (
            AUDIO_ATTACHMENT_MAX_BYTES,
            error_codes::VALIDATION_ATTACHMENTS_AUDIO_TOO_LARGE,
        ),
        AttachmentKind::Video => (
            VIDEO_ATTACHMENT_MAX_BYTES,
            error_codes::VALIDATION_ATTACHMENTS_VIDEO_TOO_LARGE,
        ),
    };
    (size > max_bytes as u64).then_some(too_large)
}

// WHY: M4A, MP4, and MOV share the ISO-BMFF `ftyp` box with AVIF and HEIC. The accepted major brands are listed, not
// inferred, so HEIC, 3GP, and camera raw files stay unaccepted.
const M4A_BRANDS: [&[u8; 4]; 2] = [b"M4A ", b"M4B "];
const MOV_BRANDS: [&[u8; 4]; 1] = [b"qt  "];
const MP4_BRANDS: [&[u8; 4]; 10] = [
    b"isom", b"iso2", b"iso4", b"iso5", b"iso6", b"mp41", b"mp42", b"avc1", b"dash", b"M4V ",
];

fn sniff_audio_mime(bytes: &[u8]) -> Option<&'static str> {
    if is_mp3(bytes) {
        return Some(MIME_MP3);
    }
    if has_major_brand(bytes, &M4A_BRANDS) {
        return Some(MIME_M4A);
    }
    if bytes.starts_with(b"OggS") {
        return Some(MIME_OGG);
    }
    if has_at(bytes, 0, b"RIFF") && has_at(bytes, 8, b"WAVE") {
        return Some(MIME_WAV);
    }
    None
}

fn sniff_video_mime(bytes: &[u8]) -> Option<&'static str> {
    if has_major_brand(bytes, &MOV_BRANDS) {
        return Some(MIME_MOV);
    }
    if has_major_brand(bytes, &MP4_BRANDS) {
        return Some(MIME_MP4);
    }
    if is_webm(bytes) {
        return Some(MIME_WEBM);
    }
    None
}

fn has_major_brand(bytes: &[u8], brands: &[&[u8; 4]]) -> bool {
    has_at(bytes, 4, b"ftyp") && brands.iter().any(|brand| has_at(bytes, 8, *brand))
}

// WHY: an MP3 with no ID3 tag starts at an MPEG frame header. Only Layer III counts, and a reserved version, bitrate,
// or sample rate is no frame, so other bytes that start with 0xFF (AAC ADTS, MPEG Layer II) are not taken for one.
fn is_mp3(bytes: &[u8]) -> bool {
    if bytes.starts_with(b"ID3") {
        return true;
    }
    let [0xff, second, third, ..] = *bytes else {
        return false;
    };
    let version = (second >> 3) & 0b11;
    let layer = (second >> 1) & 0b11;
    let bitrate = third >> 4;
    let sample_rate = (third >> 2) & 0b11;
    second & 0xe0 == 0xe0 && version != 0b01 && layer == 0b01 && bitrate != 0b1111 && sample_rate != 0b11
}

const EBML_ID: u64 = 0x1a45_dfa3;
const EBML_DOC_TYPE_ID: u64 = 0x4282;

// WHY: WebM is Matroska with the DocType `webm`; a Matroska file with another DocType (`.mkv`) is not accepted.
// The DocType is a child of the EBML header element that starts the file, and may be padded with NUL bytes.
fn is_webm(bytes: &[u8]) -> bool {
    let Some(header) = read_ebml_element(bytes, 0).filter(|header| header.id == EBML_ID) else {
        return false;
    };
    let end = header.data_end().min(bytes.len());
    let mut offset = header.data_start;
    while offset < end {
        let Some(child) = read_ebml_element(bytes, offset) else {
            return false;
        };
        if child.id == EBML_DOC_TYPE_ID {
            let padding = bytes
                .get(child.data_start + 4..child.data_end().min(end))
                .unwrap_or_default();
            return child.size.is_none_or(|size| size >= 4)
                && has_at(bytes, child.data_start, b"webm")
                && padding.iter().all(|byte| *byte == 0);
        }
        offset = child.data_end();
    }
    false
}

struct EbmlElement {
    id: u64,
    /// `None` for an unknown size, which runs to the end.
    size: Option<u64>,
    data_start: usize,
}

impl EbmlElement {
    fn data_end(&self) -> usize {
        self.size
            .and_then(|size| usize::try_from(size).ok())
            .and_then(|size| self.data_start.checked_add(size))
            .unwrap_or(usize::MAX)
    }
}

// WHY: an EBML element is an id and a size, each a variable-length integer whose leading zero bits give its length.
// The id keeps its length marker bit and the size drops it. A size of all ones is unknown and runs to the end.
fn read_ebml_element(bytes: &[u8], offset: usize) -> Option<EbmlElement> {
    let id = read_ebml_vint(bytes, offset, 4)?;
    let size = read_ebml_vint(bytes, offset + id.length, 8)?;
    Some(EbmlElement {
        id: id.raw,
        size: (!size.is_unknown).then_some(size.value),
        data_start: offset + id.length + size.length,
    })
}

struct EbmlVint {
    raw: u64,
    value: u64,
    length: usize,
    is_unknown: bool,
}

fn read_ebml_vint(bytes: &[u8], offset: usize, max_length: usize) -> Option<EbmlVint> {
    let first = *bytes.get(offset)?;
    let length = first.leading_zeros() as usize + 1;
    if length > max_length {
        return None;
    }
    let rest = bytes.get(offset + 1..offset + length)?;
    // WHY: an eight-byte vint has no data bits in its first byte, and shifting a `u8` by 8 overflows.
    let data_mask = (0xffu16 >> length) as u8;
    let mut vint = EbmlVint {
        raw: u64::from(first),
        value: u64::from(first & data_mask),
        length,
        is_unknown: first & data_mask == data_mask,
    };
    for byte in rest {
        vint.raw = (vint.raw << 8) | u64::from(*byte);
        vint.value = (vint.value << 8) | u64::from(*byte);
        vint.is_unknown &= *byte == 0xff;
    }
    Some(vint)
}

// WHY: text has no magic bytes. Any bytes that are not an image or a PDF count as text when they decode as UTF-8 and
// hold no NUL byte, which no text file has and most binary files do. An empty file is no file of any kind.
// Twin: `sniffConversationAttachmentMime` in `@koloda/srs`.
pub fn sniff_conversation_attachment_mime(bytes: &[u8]) -> Option<&'static str> {
    if let Some(mime) = sniff_image_mime(bytes) {
        return Some(mime);
    }
    if bytes.starts_with(b"%PDF-") {
        return Some(MIME_PDF);
    }
    if bytes.is_empty() || bytes.contains(&0) || std::str::from_utf8(bytes).is_err() {
        return None;
    }
    Some(MIME_TEXT)
}

// WHY: AVIF shares the ISO-BMFF `ftyp` box with HEIC and other formats; only an
// `avif` or `avis` brand (major or compatible) marks it as AVIF.
fn is_avif(bytes: &[u8]) -> bool {
    let Some(size) = bytes.first_chunk::<4>().map(|size| u32::from_be_bytes(*size) as usize) else {
        return false;
    };
    if size < 16 || !has_at(bytes, 4, b"ftyp") {
        return false;
    }
    let Some(compatible) = bytes.get(16..size) else {
        return false;
    };
    let is_avif_brand = |brand: &[u8; 4]| brand == b"avif" || brand == b"avis";
    has_at(bytes, 8, b"avif") || has_at(bytes, 8, b"avis") || compatible.as_chunks::<4>().0.iter().any(is_avif_brand)
}

fn has_at(bytes: &[u8], offset: usize, magic: &[u8]) -> bool {
    bytes.get(offset..offset + magic.len()) == Some(magic)
}
