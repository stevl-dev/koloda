use koloda::domain::attachments::{
    card_media_size_error, AddAttachmentData, ATTACHMENT_MAX_BYTES, AUDIO_ATTACHMENT_MAX_BYTES,
    IMAGE_ATTACHMENT_MAX_BYTES, MIME_AAC, MIME_AVIF, MIME_FLAC, MIME_GIF, MIME_JPEG, MIME_M4A, MIME_MOV, MIME_MP3,
    MIME_MP4, MIME_OGG, MIME_PNG, MIME_SVG, MIME_WAV, MIME_WEBM, MIME_WEBM_AUDIO, MIME_WEBP,
    VIDEO_ATTACHMENT_MAX_BYTES,
};
use koloda_sync_proto::transport::{
    media_max_bytes, ATTACHMENT_MIMES, AUDIO_MIMES, MAX_ATTACHMENT_BYTES, MAX_AUDIO_BYTES, MAX_IMAGE_BYTES,
    MAX_VIDEO_BYTES, MEDIA_ROUTE_IMAGE_MIMES, VIDEO_MIMES,
};
use serde_json::Value;

use crate::common::cases::{rule_cases, Outcome, RuleCase};

const PNG_SIGNATURE: &[u8] = b"\x89PNG\r\n\x1a\n";

fn png_of_len(len: usize) -> Vec<u8> {
    let mut bytes = PNG_SIGNATURE.to_vec();
    bytes.resize(len, 0);
    bytes
}

fn add_data(bytes: Vec<u8>) -> AddAttachmentData {
    AddAttachmentData {
        bytes,
        width: None,
        height: None,
    }
}

#[test]
fn test_card_image_rule_takes_images_alone() {
    assert_eq!(
        add_data(png_of_len(16)).validate_card_image().expect("a png passes"),
        "image/png"
    );

    let audio = add_data(b"ID3\x04\x00\x00\x00\x00\x00\x00".to_vec()).validate_card_image();
    assert_eq!(
        audio.expect_err("audio must fail").code,
        "validation.attachments.format"
    );
}

// Twin: "card image svg" in `libs/srs/src/lib/attachments.test.ts`, on the same file.
#[test]
fn test_card_image_svg_cases() {
    for case in rule_cases("attachments.json", "card-image-svg") {
        let text = match case.input.expect("every svg case has an input") {
            Value::String(text) => text,
            Value::Array(parts) => parts.iter().filter_map(Value::as_str).collect(),
            other => panic!("{}: input is text or a list of text, not {other}", case.name),
        };
        let result = add_data(text.into_bytes()).validate_card_media();
        match case.expect {
            Outcome::Accepted { .. } => assert_eq!(result.ok(), Some(MIME_SVG), "{}", case.name),
            Outcome::Rejected { code } => assert_eq!(result.err().map(|error| error.code), Some(code), "{}", case.name),
            other => panic!("{}: an svg case is accepted or a code, not {other:?}", case.name),
        }
    }
}

/// What a store's validator answers for the bytes, as a rule-case outcome.
fn observe(result: Result<&'static str, koloda::app::error::AppError>) -> Outcome {
    match result {
        Ok(mime) => Outcome::Accepted {
            stored: Some(Value::String(mime.to_string())),
        },
        Err(error) => Outcome::Rejected { code: error.code },
    }
}

/// A case's bytes: hex, a list of hex, or `{ hex, length, fill }` for a hex prefix filled out to a length.
fn case_bytes(case: &RuleCase) -> Vec<u8> {
    let from_hex = |hex: &str| -> Vec<u8> {
        let digits: Vec<u8> = hex.bytes().filter(|byte| !byte.is_ascii_whitespace()).collect();
        digits
            .chunks(2)
            .map(|pair| u8::from_str_radix(std::str::from_utf8(pair).expect("hex is ascii"), 16).expect("hex digits"))
            .collect()
    };
    let input = case.input.as_ref().expect("every bytes case has an input");
    if let Some(fields) = input.as_object() {
        let text = |key: &str| {
            fields
                .get(key)
                .and_then(Value::as_str)
                .expect("a filled prefix has hex and fill")
        };
        let length = fields
            .get("length")
            .and_then(Value::as_u64)
            .expect("a filled prefix has a length");
        let fill = from_hex(text("fill"));
        let mut bytes = from_hex(text("hex"));
        bytes.resize(
            usize::try_from(length).expect("length fits"),
            *fill.first().expect("one fill byte"),
        );
        return bytes;
    }
    let hex = match input {
        Value::String(hex) => Some(hex.clone()),
        Value::Array(parts) => Some(parts.iter().filter_map(Value::as_str).collect()),
        _ => None,
    };
    from_hex(&hex.expect("input is hex, a list of hex, or a filled prefix"))
}

// Twin: "database image" in `libs/srs/src/lib/attachments.test.ts`, on the same file.
#[test]
fn test_database_image_cases() {
    for case in rule_cases("attachments.json", "database-image") {
        let outcome = observe(add_data(case_bytes(&case)).validate());
        assert_eq!(outcome, case.expect, "{}", case.name);
    }
}

// Twin: "card-media" and "card-media-audio" in `libs/srs/src/lib/attachments.test.ts`, on the same file.
#[test]
fn test_card_media_cases() {
    for rule in ["card-media", "card-media-audio"] {
        for case in rule_cases("attachments.json", rule) {
            let outcome = observe(add_data(case_bytes(&case)).validate_card_media());
            assert_eq!(outcome, case.expect, "{rule}: {}", case.name);
        }
    }
}

// Twin: "card media size" in `libs/srs/src/lib/attachments.test.ts`, on the same file.
#[test]
fn test_card_media_size_cases() {
    for case in rule_cases("attachments.json", "card-media-size") {
        let input = case.input.as_ref().expect("every size case has an input");
        let mime = input["mime"].as_str().expect("mime is text");
        let size = input["size"].as_u64().expect("size is a count");
        let outcome = match card_media_size_error(mime, size) {
            Some(code) => Outcome::Rejected { code: code.to_string() },
            None => Outcome::Accepted { stored: None },
        };
        assert_eq!(outcome, case.expect, "{}", case.name);
    }
}

// Twin: "conversation attachment" in `libs/srs/src/lib/attachments.test.ts`, on the same file.
#[test]
fn test_conversation_attachment_cases() {
    for case in rule_cases("attachments.json", "conversation-attachment") {
        let outcome = observe(add_data(case_bytes(&case)).validate_for_conversation());
        assert_eq!(outcome, case.expect, "{}", case.name);
    }
}

// WHY: the sync server links only the protocol crate, so it holds its own copy of these limits; a device must never
// store an image the server would refuse.
#[test]
fn test_sync_server_accepts_every_attachment_a_device_stores() {
    assert_eq!(MAX_ATTACHMENT_BYTES, ATTACHMENT_MAX_BYTES);
    assert_eq!(MAX_IMAGE_BYTES, IMAGE_ATTACHMENT_MAX_BYTES);
    assert_eq!(ATTACHMENT_MIMES, [MIME_PNG, MIME_JPEG, MIME_GIF, MIME_WEBP, MIME_AVIF]);
    assert_eq!(MEDIA_ROUTE_IMAGE_MIMES, [MIME_SVG]);
    assert_eq!(media_max_bytes(MIME_SVG), Some(IMAGE_ATTACHMENT_MAX_BYTES));
    assert_eq!(MAX_AUDIO_BYTES, AUDIO_ATTACHMENT_MAX_BYTES);
    assert_eq!(MAX_VIDEO_BYTES, VIDEO_ATTACHMENT_MAX_BYTES);
    assert_eq!(
        AUDIO_MIMES,
        [
            MIME_MP3,
            MIME_M4A,
            MIME_OGG,
            MIME_WAV,
            MIME_FLAC,
            MIME_AAC,
            MIME_WEBM_AUDIO
        ]
    );
    assert_eq!(VIDEO_MIMES, [MIME_MP4, MIME_WEBM, MIME_MOV]);
}
