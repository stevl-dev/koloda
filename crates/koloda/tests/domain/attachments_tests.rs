use koloda::domain::attachments::{
    card_media_size_error, sniff_card_media_mime, sniff_conversation_attachment_mime, sniff_image_mime,
    AddAttachmentData, ATTACHMENT_MAX_BYTES, AUDIO_ATTACHMENT_MAX_BYTES, IMAGE_ATTACHMENT_MAX_BYTES, MIME_AAC,
    MIME_AVIF, MIME_FLAC, MIME_GIF, MIME_JPEG, MIME_M4A, MIME_MOV, MIME_MP3, MIME_MP4, MIME_OGG, MIME_PNG, MIME_SVG,
    MIME_WAV, MIME_WEBM, MIME_WEBM_AUDIO, MIME_WEBP, VIDEO_ATTACHMENT_MAX_BYTES,
};
use koloda_sync_proto::transport::{
    media_max_bytes, ATTACHMENT_MIMES, AUDIO_MIMES, MAX_ATTACHMENT_BYTES, MAX_AUDIO_BYTES, MAX_IMAGE_BYTES,
    MAX_VIDEO_BYTES, MEDIA_ROUTE_IMAGE_MIMES, VIDEO_MIMES,
};
use serde_json::Value;

use crate::common::cases::{rule_cases, Outcome};

const PNG_SIGNATURE: &[u8] = b"\x89PNG\r\n\x1a\n";
const SVG: &[u8] = b"<svg xmlns=\"http://www.w3.org/2000/svg\"/>";

fn ftyp(major: &[u8; 4], compatible: &[&[u8; 4]]) -> Vec<u8> {
    let size = 16 + 4 * compatible.len();
    let mut bytes = (size as u32).to_be_bytes().to_vec();
    bytes.extend_from_slice(b"ftyp");
    bytes.extend_from_slice(major);
    bytes.extend_from_slice(&[0, 0, 0, 0]);
    for brand in compatible {
        bytes.extend_from_slice(*brand);
    }
    bytes
}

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
fn test_sniff_image_mime_by_magic_bytes() {
    let mut avif_brand_past_box = ftyp(b"mif1", &[b"miaf"]);
    avif_brand_past_box.extend_from_slice(b"avif");
    let mut truncated_box = ftyp(b"avif", &[]);
    truncated_box[3] = 64;

    let cases: Vec<(&str, Vec<u8>, Option<&str>)> = vec![
        ("png", png_of_len(16), Some("image/png")),
        ("jpeg", vec![0xff, 0xd8, 0xff, 0xe0], Some("image/jpeg")),
        ("gif87a", b"GIF87a\x01\x00".to_vec(), Some("image/gif")),
        ("gif89a", b"GIF89a\x01\x00".to_vec(), Some("image/gif")),
        ("webp", b"RIFF\x00\x00\x00\x00WEBPVP8 ".to_vec(), Some("image/webp")),
        (
            "avif major brand",
            ftyp(b"avif", &[b"mif1", b"miaf"]),
            Some("image/avif"),
        ),
        (
            "avis compatible brand",
            ftyp(b"mif1", &[b"miaf", b"avis"]),
            Some("image/avif"),
        ),
        ("heic", ftyp(b"heic", &[b"mif1", b"heic"]), None),
        ("avif brand past the ftyp box", avif_brand_past_box, None),
        ("ftyp box longer than the file", truncated_box, None),
        ("riff wave", b"RIFF\x00\x00\x00\x00WAVEfmt ".to_vec(), None),
        ("svg", SVG.to_vec(), None),
        ("png signature cut short", PNG_SIGNATURE[..7].to_vec(), None),
        ("empty", Vec::new(), None),
    ];

    for (name, bytes, expected) in cases {
        assert_eq!(sniff_image_mime(&bytes), expected, "{name}");
    }
}

fn webm(doc_type: &[u8]) -> Vec<u8> {
    let mut header = vec![0x42, 0x86, 0x81, 0x01, 0x42, 0x82, 0x80 | doc_type.len() as u8];
    header.extend_from_slice(doc_type);
    let mut bytes = vec![0x1a, 0x45, 0xdf, 0xa3, 0x80 | header.len() as u8];
    bytes.extend_from_slice(&header);
    bytes.extend_from_slice(&[0x18, 0x53, 0x80, 0x67]);
    bytes
}

// Twin: "sniffCardMediaMime" in `libs/srs/src/lib/attachments.test.ts`.
#[test]
fn test_sniff_card_media_mime_by_magic_bytes() {
    let mut webm_of_unknown_size = webm(b"webm");
    webm_of_unknown_size[4] = 0xff;
    let mut doc_type_past_the_header = webm(b"webm");
    doc_type_past_the_header[4] = 0x84;

    let cases: Vec<(&str, Vec<u8>, Option<&str>)> = vec![
        ("png", png_of_len(16), Some("image/png")),
        ("avif", ftyp(b"avif", &[b"mif1", b"miaf"]), Some("image/avif")),
        (
            "mp3 with an id3 tag",
            b"ID3\x04\x00\x00\x00\x00\x00\x00".to_vec(),
            Some("audio/mpeg"),
        ),
        ("mp3 frame", vec![0xff, 0xfb, 0x90, 0x64], Some("audio/mpeg")),
        ("mpeg layer ii frame", vec![0xff, 0xfd, 0x90, 0x64], None),
        ("mp3 frame with a reserved bitrate", vec![0xff, 0xfb, 0xf0, 0x64], None),
        (
            "mp3 frame with a reserved sample rate",
            vec![0xff, 0xfb, 0x9c, 0x64],
            None,
        ),
        ("bare 0xff", vec![0xff], None),
        ("m4a", ftyp(b"M4A ", &[b"M4A ", b"mp42", b"isom"]), Some("audio/mp4")),
        ("ogg", b"OggS\x00\x02\x00\x00".to_vec(), Some("audio/ogg")),
        ("wav", b"RIFF\x00\x00\x00\x00WAVEfmt ".to_vec(), Some("audio/wav")),
        (
            "mp4",
            ftyp(b"isom", &[b"isom", b"iso2", b"avc1", b"mp41"]),
            Some("video/mp4"),
        ),
        ("mov", ftyp(b"qt  ", &[b"qt  "]), Some("video/quicktime")),
        ("webm", webm(b"webm"), Some("video/webm")),
        (
            "webm doc type padded with nul",
            webm(b"webm\x00\x00"),
            Some("video/webm"),
        ),
        ("webm header of unknown size", webm_of_unknown_size, Some("video/webm")),
        ("heic", ftyp(b"heic", &[b"mif1", b"heic"]), None),
        ("3gp", ftyp(b"3gp4", &[b"3gp4"]), None),
        ("riff avi", b"RIFF\x00\x00\x00\x00AVI LIST".to_vec(), None),
        ("matroska", webm(b"matroska"), None),
        ("webm doc type past the header", doc_type_past_the_header, None),
        ("ebml header cut short", vec![0x1a, 0x45, 0xdf], None),
        ("empty", Vec::new(), None),
    ];

    for (name, bytes, expected) in cases {
        assert_eq!(sniff_card_media_mime(&bytes), expected, "{name}");
    }
}

// WHY: literals, not the constants, so changing a cap on one host fails here instead of moving the boundary along.
// Twin: "getCardMediaSizeError" in `libs/srs/src/lib/attachments.test.ts`.
#[test]
fn test_card_media_size_caps() {
    let cases = [
        ("image/png", 104_857_600, None),
        ("image/png", 104_857_601, Some("validation.attachments.image-too-large")),
        ("audio/mpeg", 104_857_600, None),
        ("audio/wav", 104_857_601, Some("validation.attachments.audio-too-large")),
        ("video/webm", 524_288_000, None),
        (
            "video/quicktime",
            524_288_001,
            Some("validation.attachments.video-too-large"),
        ),
    ];

    for (mime, size, expected) in cases {
        assert_eq!(card_media_size_error(mime, size), expected, "{mime} of {size} bytes");
    }
}

// WHY: literals, not the constant, so changing the cap on one host fails here instead of moving the boundary along.
// The cap is a wire contract between the hosts and the sync protocol. Twin: "accepts an image at the size cap and
// rejects one byte past it" in `libs/srs/src/lib/attachments.test.ts`.
#[test]
fn test_add_attachment_size_cap() {
    let at_cap = add_data(png_of_len(5_242_880)).validate();
    assert_eq!(at_cap.expect("a cap-sized image must pass"), "image/png");

    let past_cap = add_data(png_of_len(5_242_881)).validate();
    assert_eq!(
        past_cap.expect_err("one byte past the cap must fail").code,
        "validation.attachments.too-large"
    );
}

// WHY: the size rule is `card_media_size_error`'s; what the card image rule adds is refusing audio and video.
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

// WHY: an SVG is a card image on the desktop and phone hosts alone; the web host's card images and the assistant's,
// held in a database, stay raster.
#[test]
fn test_database_image_rule_refuses_svg() {
    let error = add_data(SVG.to_vec()).validate().expect_err("svg must fail");
    assert_eq!(error.code, "validation.attachments.format");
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

// Twin: "card media audio" in `libs/srs/src/lib/attachments.test.ts`, on the same file.
#[test]
fn test_card_media_audio_cases() {
    for case in rule_cases("attachments.json", "card-media-audio") {
        let hex = match case.input.expect("every audio case has an input") {
            Value::String(hex) => hex,
            Value::Array(parts) => parts.iter().filter_map(Value::as_str).collect(),
            other => panic!("{}: input is hex or a list of hex, not {other}", case.name),
        };
        let result = add_data(hex_bytes(&hex)).validate_card_media();
        match case.expect {
            Outcome::Accepted {
                stored: Some(Value::String(mime)),
            } => assert_eq!(result.ok(), Some(mime.as_str()), "{}", case.name),
            Outcome::Rejected { code } => assert_eq!(result.err().map(|error| error.code), Some(code), "{}", case.name),
            other => panic!("{}: an audio case stores a mime or is a code, not {other:?}", case.name),
        }
    }
}

fn hex_bytes(hex: &str) -> Vec<u8> {
    let digits: Vec<u8> = hex.bytes().filter(|byte| !byte.is_ascii_whitespace()).collect();
    digits
        .chunks(2)
        .map(|pair| u8::from_str_radix(std::str::from_utf8(pair).expect("hex is ascii"), 16).expect("hex digits"))
        .collect()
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

fn filled(prefix: &[u8], len: usize, fill: u8) -> Vec<u8> {
    let mut bytes = prefix.to_vec();
    bytes.resize(len, fill);
    bytes
}

// Twin: "sniffConversationAttachmentMime" in `libs/srs/src/lib/attachments.test.ts`.
#[test]
fn test_sniff_conversation_attachment_mime() {
    let cases: Vec<(&str, Vec<u8>, Option<&str>)> = vec![
        ("png", png_of_len(10), Some("image/png")),
        ("pdf", b"%PDF-1.7\n%\xe2".to_vec(), Some("application/pdf")),
        (
            "pdf with a NUL byte",
            b"%PDF-1.4\n\x00".to_vec(),
            Some("application/pdf"),
        ),
        ("ascii text", b"word,translation\n".to_vec(), Some("text/plain")),
        (
            "multibyte utf-8",
            "Привет, мир\n".as_bytes().to_vec(),
            Some("text/plain"),
        ),
        (
            "utf-8 with a byte order mark",
            b"\xef\xbb\xbfnotes".to_vec(),
            Some("text/plain"),
        ),
        ("svg is text", SVG.to_vec(), Some("text/plain")),
        ("text with a NUL byte", b"a\x00b".to_vec(), None),
        ("invalid utf-8", vec![0x61, 0xc3, 0x28], None),
        ("utf-8 cut mid-character", vec![0x61, 0xd0], None),
        ("empty", Vec::new(), None),
    ];

    for (name, bytes, expected) in cases {
        assert_eq!(sniff_conversation_attachment_mime(&bytes), expected, "{name}");
    }
}

// WHY: literals, not the constants, so changing a cap on one host fails here instead of moving the boundary along.
// Twin: "addConversationAttachmentSchema" in `libs/srs/src/lib/attachments.test.ts`.
#[test]
fn test_add_conversation_attachment_caps() {
    let cases: Vec<(&str, Vec<u8>, Result<&str, &str>)> = vec![
        (
            "pdf at the cap",
            filled(b"%PDF-", 20_971_520, b' '),
            Ok("application/pdf"),
        ),
        (
            "pdf past the cap",
            filled(b"%PDF-", 20_971_521, b' '),
            Err("validation.conversation-attachments.pdf-too-large"),
        ),
        ("text at the cap", filled(b"", 1_048_576, b'a'), Ok("text/plain")),
        (
            "text past the cap",
            filled(b"", 1_048_577, b'a'),
            Err("validation.conversation-attachments.text-too-large"),
        ),
        ("image at the card cap", png_of_len(5_242_880), Ok("image/png")),
        (
            "image past the card cap",
            png_of_len(5_242_881),
            Err("validation.attachments.too-large"),
        ),
        (
            "binary bytes",
            vec![0x61, 0, 0x62],
            Err("validation.conversation-attachments.format"),
        ),
    ];

    for (name, bytes, expected) in cases {
        let result = add_data(bytes).validate_for_conversation().map_err(|error| error.code);
        assert_eq!(result.as_ref().copied().map_err(String::as_str), expected, "{name}");
    }
}
