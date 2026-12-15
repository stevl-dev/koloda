import { describe, expect, it } from "vitest";
import { readRuleCases } from "../test/rule-cases";
import {
  addAttachmentSchema,
  addConversationAttachmentSchema,
  getCardMediaSizeError,
  sniffCardMediaMime,
  sniffConversationAttachmentMime,
  sniffImageMime,
} from "./attachments";

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const ascii = (text: string) => [...text].map((char) => char.charCodeAt(0));

const SVG = ascii('<svg xmlns="http://www.w3.org/2000/svg"/>');

function ftyp(major: string, compatible: string[]) {
  const size = 16 + 4 * compatible.length;
  return [0, 0, 0, size, ...ascii("ftyp"), ...ascii(major), 0, 0, 0, 0, ...compatible.flatMap(ascii)];
}

function pngOfLength(length: number) {
  const bytes = new Uint8Array(length);
  bytes.set(PNG_SIGNATURE);
  return bytes;
}

const truncatedBox = ftyp("avif", []);
truncatedBox[3] = 64;

describe("sniffImageMime", () => {
  it.each([
    ["png", [...PNG_SIGNATURE, 0, 0], "image/png"],
    ["jpeg", [0xff, 0xd8, 0xff, 0xe0], "image/jpeg"],
    ["gif87a", [...ascii("GIF87a"), 1, 0], "image/gif"],
    ["gif89a", [...ascii("GIF89a"), 1, 0], "image/gif"],
    ["webp", ascii("RIFF\0\0\0\0WEBPVP8 "), "image/webp"],
    ["avif major brand", ftyp("avif", ["mif1", "miaf"]), "image/avif"],
    ["avis compatible brand", ftyp("mif1", ["miaf", "avis"]), "image/avif"],
    ["heic", ftyp("heic", ["mif1", "heic"]), undefined],
    ["avif brand past the ftyp box", [...ftyp("mif1", ["miaf"]), ...ascii("avif")], undefined],
    ["ftyp box longer than the file", truncatedBox, undefined],
    ["riff wave", ascii("RIFF\0\0\0\0WAVEfmt "), undefined],
    ["svg", SVG, undefined],
    ["png signature cut short", PNG_SIGNATURE.slice(0, 7), undefined],
    ["empty", [], undefined],
  ])("%s", (_, bytes, expected) => {
    expect(sniffImageMime(new Uint8Array(bytes))).toBe(expected);
  });
});

function webm(docType: number[]) {
  const header = [0x42, 0x86, 0x81, 0x01, 0x42, 0x82, 0x80 | docType.length, ...docType];
  return [0x1a, 0x45, 0xdf, 0xa3, 0x80 | header.length, ...header, 0x18, 0x53, 0x80, 0x67];
}

const webmOfUnknownSize = webm(ascii("webm"));
webmOfUnknownSize[4] = 0xff;
const docTypePastTheHeader = webm(ascii("webm"));
docTypePastTheHeader[4] = 0x84;

// Twin: `test_sniff_card_media_mime_by_magic_bytes` in `crates/koloda/tests/domain/attachments_tests.rs`.
describe("sniffCardMediaMime", () => {
  it.each([
    ["png", [...PNG_SIGNATURE, 0, 0], "image/png"],
    ["avif", ftyp("avif", ["mif1", "miaf"]), "image/avif"],
    ["mp3 with an id3 tag", [...ascii("ID3"), 4, 0, 0, 0, 0, 0, 0], "audio/mpeg"],
    ["mp3 frame", [0xff, 0xfb, 0x90, 0x64], "audio/mpeg"],
    ["mpeg layer ii frame", [0xff, 0xfd, 0x90, 0x64], undefined],
    ["mp3 frame with a reserved bitrate", [0xff, 0xfb, 0xf0, 0x64], undefined],
    ["mp3 frame with a reserved sample rate", [0xff, 0xfb, 0x9c, 0x64], undefined],
    ["bare 0xff", [0xff], undefined],
    ["m4a", ftyp("M4A ", ["M4A ", "mp42", "isom"]), "audio/mp4"],
    ["ogg", [...ascii("OggS"), 0, 2, 0, 0], "audio/ogg"],
    ["wav", ascii("RIFF\0\0\0\0WAVEfmt "), "audio/wav"],
    ["mp4", ftyp("isom", ["isom", "iso2", "avc1", "mp41"]), "video/mp4"],
    ["mov", ftyp("qt  ", ["qt  "]), "video/quicktime"],
    ["webm", webm(ascii("webm")), "video/webm"],
    ["webm doc type padded with nul", webm([...ascii("webm"), 0, 0]), "video/webm"],
    ["webm header of unknown size", webmOfUnknownSize, "video/webm"],
    ["heic", ftyp("heic", ["mif1", "heic"]), undefined],
    ["3gp", ftyp("3gp4", ["3gp4"]), undefined],
    ["riff avi", ascii("RIFF\0\0\0\0AVI LIST"), undefined],
    ["matroska", webm(ascii("matroska")), undefined],
    ["webm doc type past the header", docTypePastTheHeader, undefined],
    ["ebml header cut short", [0x1a, 0x45, 0xdf], undefined],
    ["empty", [], undefined],
  ])("%s", (_, bytes, expected) => {
    expect(sniffCardMediaMime(new Uint8Array(bytes))).toBe(expected);
  });
});

// WHY: literals, not the constants, so changing a cap on one host fails here instead of moving the boundary along.
// Twin: `test_card_media_size_caps` in Rust.
describe("getCardMediaSizeError", () => {
  it.each([
    ["image/png", 104_857_600, undefined],
    ["image/png", 104_857_601, "validation.attachments.image-too-large"],
    ["audio/mpeg", 104_857_600, undefined],
    ["audio/wav", 104_857_601, "validation.attachments.audio-too-large"],
    ["video/webm", 524_288_000, undefined],
    ["video/quicktime", 524_288_001, "validation.attachments.video-too-large"],
  ] as const)("%s of %i bytes", (mime, size, expected) => {
    expect(getCardMediaSizeError(mime, size)).toBe(expected);
  });
});

describe("addAttachmentSchema", () => {
  // WHY: literals, not the constant, so changing the cap on one host fails here instead of moving the boundary along.
  // The cap is a wire contract between the hosts and the sync protocol. Twin: `test_add_attachment_size_cap` in Rust.
  it("accepts an image at the size cap and rejects one byte past it", () => {
    expect(addAttachmentSchema.safeParse({ bytes: pngOfLength(5_242_880) }).success).toBe(true);

    const result = addAttachmentSchema.safeParse({ bytes: pngOfLength(5_242_881) });
    expect(result.error?.issues.map((issue) => issue.message)).toEqual(["validation.attachments.too-large"]);
  });

  // WHY: an SVG is a card image on the desktop and phone hosts alone; the web host's card images and the assistant's,
  // held in a database, stay raster. Twin: `test_database_image_rule_refuses_svg` in Rust.
  it("refuses an svg with the format code", () => {
    const result = addAttachmentSchema.safeParse({ bytes: new Uint8Array(SVG) });
    expect(result.error?.issues.map((issue) => issue.message)).toEqual(["validation.attachments.format"]);
  });
});

// Twin: `test_card_image_svg_cases` in `crates/koloda/tests/domain/attachments_tests.rs`, on the same file.
describe("card image svg", () => {
  it.each(readRuleCases("attachments.json", "card-image-svg"))("$name", ({ input, expect: outcome }) => {
    const text = Array.isArray(input) ? input.join("") : String(input);
    const mime = sniffCardMediaMime(new TextEncoder().encode(text));
    const observed =
      mime === "image/svg+xml" ? { accepted: true } : mime ? { mime } : { code: "validation.attachments.format" };
    expect(observed).toEqual(outcome);
  });
});

// Twin: `test_card_media_audio_cases` in `crates/koloda/tests/domain/attachments_tests.rs`, on the same file.
describe("card media audio", () => {
  it.each(readRuleCases("attachments.json", "card-media-audio"))("$name", ({ input, expect: outcome }) => {
    const hex = (Array.isArray(input) ? input.join("") : String(input)).replace(/\s/g, "");
    const bytes = Uint8Array.from(hex.match(/../g) ?? [], (pair) => parseInt(pair, 16));
    const mime = sniffCardMediaMime(bytes);
    expect(mime ? { accepted: true, stored: mime } : { code: "validation.attachments.format" }).toEqual(outcome);
  });
});

function filled(prefix: number[], length: number, fill: number) {
  const bytes = new Uint8Array(length).fill(fill);
  bytes.set(prefix);
  return bytes;
}

// Twin: `test_sniff_conversation_attachment_mime` in `crates/koloda/tests/domain/attachments_tests.rs`.
describe("sniffConversationAttachmentMime", () => {
  it.each([
    ["png", [...PNG_SIGNATURE, 0, 0], "image/png"],
    ["pdf", ascii("%PDF-1.7\n%\xe2"), "application/pdf"],
    ["pdf with a NUL byte", [...ascii("%PDF-1.4\n"), 0], "application/pdf"],
    ["ascii text", ascii("word,translation\n"), "text/plain"],
    ["multibyte utf-8", [...new TextEncoder().encode("Привет, мир\n")], "text/plain"],
    ["utf-8 with a byte order mark", [0xef, 0xbb, 0xbf, ...ascii("notes")], "text/plain"],
    ["svg is text", SVG, "text/plain"],
    ["text with a NUL byte", ascii("a\0b"), undefined],
    ["invalid utf-8", [0x61, 0xc3, 0x28], undefined],
    ["utf-8 cut mid-character", [0x61, 0xd0], undefined],
    ["empty", [], undefined],
  ])("%s", (_, bytes, expected) => {
    expect(sniffConversationAttachmentMime(new Uint8Array(bytes))).toBe(expected);
  });
});

// WHY: literals, not the constants, so changing a cap on one host fails here instead of moving the boundary along.
// Twin: `test_add_conversation_attachment_caps` in Rust.
describe("addConversationAttachmentSchema", () => {
  const messages = (bytes: Uint8Array<ArrayBuffer>) =>
    addConversationAttachmentSchema.safeParse({ bytes }).error?.issues.map((issue) => issue.message) ?? [];

  it.each([
    ["pdf at the cap", filled(ascii("%PDF-"), 20_971_520, 0x20), []],
    [
      "pdf past the cap",
      filled(ascii("%PDF-"), 20_971_521, 0x20),
      ["validation.conversation-attachments.pdf-too-large"],
    ],
    ["text at the cap", filled([], 1_048_576, 0x61), []],
    ["text past the cap", filled([], 1_048_577, 0x61), ["validation.conversation-attachments.text-too-large"]],
    ["image at the card cap", pngOfLength(5_242_880), []],
    ["image past the card cap", pngOfLength(5_242_881), ["validation.attachments.too-large"]],
    ["binary bytes", new Uint8Array([0x61, 0, 0x62]), ["validation.conversation-attachments.format"]],
  ])("%s", (_, bytes, expected) => {
    expect(messages(bytes)).toEqual(expected);
  });
});
