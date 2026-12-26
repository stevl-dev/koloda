import { z } from "zod";

// INVARIANT: the cap of an image held in a database: the web host's card images and the assistant's. The desktop and
// phone hosts store card images in files, under `IMAGE_ATTACHMENT_MAX_BYTES`.
export const ATTACHMENT_MAX_BYTES = 5_242_880;

export const ATTACHMENT_MIMES = ["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif"] as const;

export type AttachmentMime = (typeof ATTACHMENT_MIMES)[number];

// INVARIANT: SVG is a card image on the desktop and phone hosts alone. `ATTACHMENT_MIMES` stays raster: it is what the
// web repo accepts (docs/specs/MEDIA.md).
export const CARD_IMAGE_MIMES = [...ATTACHMENT_MIMES, "image/svg+xml"] as const;

type CardImageMime = (typeof CARD_IMAGE_MIMES)[number];

// INVARIANT: a file's format is told from this many first bytes, and an SVG's root element and its namespace must sit
// within them on every path. Twin: `MEDIA_SNIFF_BYTES` in Rust.
export const MEDIA_SNIFF_BYTES = 4096;

// INVARIANT: audio and video are card media too, with caps of their own (docs/specs/MEDIA.md). `CARD_IMAGE_MIMES` stays
// images only.
const IMAGE_ATTACHMENT_MAX_BYTES = 104_857_600;
const AUDIO_ATTACHMENT_MAX_BYTES = 104_857_600;
const VIDEO_ATTACHMENT_MAX_BYTES = 524_288_000;

const AUDIO_ATTACHMENT_MIMES = [
  "audio/mpeg",
  "audio/mp4",
  "audio/ogg",
  "audio/wav",
  "audio/flac",
  "audio/aac",
  "audio/webm",
] as const;
const VIDEO_ATTACHMENT_MIMES = ["video/mp4", "video/webm", "video/quicktime"] as const;
export const CARD_MEDIA_MIMES = [...CARD_IMAGE_MIMES, ...AUDIO_ATTACHMENT_MIMES, ...VIDEO_ATTACHMENT_MIMES] as const;

export type CardMediaMime = (typeof CARD_MEDIA_MIMES)[number];

export type AttachmentKind = "image" | "audio" | "video";

// INVARIANT: the id is the lowercase hex SHA-256 of the bytes; nothing else is a ref.
export const ATTACHMENT_REF_PATTERN = /^attachment:([0-9a-f]{64})$/;

export const attachmentRowSchema = z.object({
  id: z.string().regex(/^[0-9a-f]{64}$/),
  mime: z.enum(CARD_MEDIA_MIMES),
  size: z.int().nonnegative(),
  width: z.int().positive().nullable(),
  height: z.int().positive().nullable(),
  createdAt: z.date(),
});

export type Attachment = z.infer<typeof attachmentRowSchema>;

export type AttachmentContent = Attachment & { bytes: Uint8Array<ArrayBuffer> };

export type SweepAttachmentsData = { createdBefore: Date };

function addSchemaChecking(getBytesError: (bytes: Uint8Array) => string | undefined) {
  return z.object({
    // WHY: Web Crypto and Blob take only ArrayBuffer-backed views, not shared memory.
    bytes: z
      .custom<Uint8Array<ArrayBuffer>>((value) => value instanceof Uint8Array && value.buffer instanceof ArrayBuffer)
      .superRefine((bytes, ctx) => {
        const code = getBytesError(bytes);
        if (code) ctx.addIssue({ code: "custom", message: code });
      }),
    width: z.int().positive().optional(),
    height: z.int().positive().optional(),
  });
}

export const addAttachmentSchema = addSchemaChecking(getAttachmentBytesError);

export type AddAttachmentData = z.infer<typeof addAttachmentSchema>;

// INVARIANT: the conversation store takes images under the rules of images held in a database
// (`getAttachmentBytesError`) except AVIF, plus PDF and text files (docs/decisions/MEDIA-STORAGE.md). Card attachments
// stay images, audio, and video.
export const CONVERSATION_PDF_MAX_BYTES = 20_971_520;
export const CONVERSATION_TEXT_MAX_BYTES = 1_048_576;

// WHY: no hosted provider documents AVIF input, and a refused image is sent again on every later run
// (docs/specs/AI-MODEL-INPUT.md). Twin: `sniff_conversation_image_mime` in Rust.
export const CONVERSATION_IMAGE_MIMES = ATTACHMENT_MIMES.filter((mime) => mime !== "image/avif");

// INVARIANT: AVIF stays readable, for the images stored before the assistant refused it.
const CONVERSATION_ATTACHMENT_MIMES = [...ATTACHMENT_MIMES, "application/pdf", "text/plain"] as const;

export type ConversationAttachmentMime = (typeof CONVERSATION_ATTACHMENT_MIMES)[number];

export const conversationAttachmentRowSchema = attachmentRowSchema.extend({
  mime: z.enum(CONVERSATION_ATTACHMENT_MIMES),
});

export type ConversationAttachment = z.infer<typeof conversationAttachmentRowSchema>;

export type ConversationAttachmentContent = ConversationAttachment & { bytes: Uint8Array<ArrayBuffer> };

export const addConversationAttachmentSchema = addSchemaChecking(getConversationAttachmentBytesError);

function getConversationAttachmentBytesError(bytes: Uint8Array) {
  const mime = sniffConversationAttachmentMime(bytes);
  if (!mime) return "validation.conversation-attachments.format";
  if (mime === "application/pdf") {
    return bytes.byteLength > CONVERSATION_PDF_MAX_BYTES
      ? "validation.conversation-attachments.pdf-too-large"
      : undefined;
  }
  if (mime === "text/plain") {
    return bytes.byteLength > CONVERSATION_TEXT_MAX_BYTES
      ? "validation.conversation-attachments.text-too-large"
      : undefined;
  }
  return getAttachmentBytesError(bytes);
}

export function sniffConversationImageMime(bytes: Uint8Array): ConversationAttachmentMime | undefined {
  const mime = sniffImageMime(bytes);
  return CONVERSATION_IMAGE_MIMES.find((accepted) => accepted === mime);
}

// WHY: text has no magic bytes. Any bytes that are not an image or a PDF count as text when they decode as UTF-8 and hold
// no NUL byte, which no text file has and most binary files do. An empty file is no file of any kind.
// Twin: `sniff_conversation_attachment_mime` in Rust.
export function sniffConversationAttachmentMime(bytes: Uint8Array): ConversationAttachmentMime | undefined {
  const imageMime = sniffConversationImageMime(bytes);
  if (imageMime) return imageMime;
  if (isAscii(bytes, 0, "%PDF-")) return "application/pdf";
  if (bytes.byteLength === 0 || bytes.includes(0)) return undefined;
  try {
    new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
  return "text/plain";
}

export function getAttachmentBytesError(bytes: Uint8Array) {
  if (bytes.byteLength > ATTACHMENT_MAX_BYTES) return "validation.attachments.too-large";
  if (!sniffImageMime(bytes)) return "validation.attachments.format";
  return undefined;
}

export function sniffImageMime(bytes: Uint8Array): AttachmentMime | undefined {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (isAscii(bytes, 0, "GIF87a") || isAscii(bytes, 0, "GIF89a")) return "image/gif";
  if (isAscii(bytes, 0, "RIFF") && isAscii(bytes, 8, "WEBP")) return "image/webp";
  if (isAvif(bytes)) return "image/avif";
  return undefined;
}

// Twin: `sniff_card_image_mime` in Rust.
function sniffCardImageMime(bytes: Uint8Array): CardImageMime | undefined {
  return sniffImageMime(bytes) ?? (isSvg(bytes) ? "image/svg+xml" : undefined);
}

// Twin: `sniff_card_media_mime` in Rust.
export function sniffCardMediaMime(bytes: Uint8Array): CardMediaMime | undefined {
  return sniffCardImageMime(bytes) ?? sniffAudioMime(bytes) ?? sniffVideoMime(bytes);
}

export function getAttachmentKind(mime: CardMediaMime): AttachmentKind {
  if ((AUDIO_ATTACHMENT_MIMES as readonly string[]).includes(mime)) return "audio";
  if ((VIDEO_ATTACHMENT_MIMES as readonly string[]).includes(mime)) return "video";
  return "image";
}

// Twin: `card_media_size_error` in Rust.
export function getCardMediaSizeError(mime: CardMediaMime, size: number) {
  switch (getAttachmentKind(mime)) {
    case "image":
      return size > IMAGE_ATTACHMENT_MAX_BYTES ? "validation.attachments.image-too-large" : undefined;
    case "audio":
      return size > AUDIO_ATTACHMENT_MAX_BYTES ? "validation.attachments.audio-too-large" : undefined;
    case "video":
      return size > VIDEO_ATTACHMENT_MAX_BYTES ? "validation.attachments.video-too-large" : undefined;
  }
}

// WHY: M4A, MP4, and MOV share the ISO-BMFF `ftyp` box with AVIF and HEIC. The accepted major brands are listed, not
// inferred, so HEIC, 3GP, and camera raw files stay unaccepted.
const M4A_BRANDS = ["M4A ", "M4B "];
const MOV_BRANDS = ["qt  "];
const MP4_BRANDS = ["isom", "iso2", "iso4", "iso5", "iso6", "mp41", "mp42", "avc1", "dash", "M4V "];

// INVARIANT: reads only the head, so a file sniffed whole and one sniffed by its head agree.
function sniffAudioMime(bytes: Uint8Array): CardMediaMime | undefined {
  const head = bytes.subarray(0, MEDIA_SNIFF_BYTES);
  const afterTags = skipId3Tags(head);
  if (afterTags !== undefined) return sniffTaggedAudioMime(head.subarray(afterTags));
  if (isAscii(head, 0, "fLaC")) return "audio/flac";
  if (isAdts(head)) return "audio/aac";
  if (isMp3Frame(head)) return "audio/mpeg";
  if (hasMajorBrand(head, M4A_BRANDS)) return "audio/mp4";
  if (isAscii(head, 0, "OggS")) return "audio/ogg";
  if (isAscii(head, 0, "RIFF") && isAscii(head, 8, "WAVE")) return "audio/wav";
  if (isWebm(head) && isAudioOnlyWebm(head)) return "audio/webm";
  return undefined;
}

// WHY: an ID3v2 tag says nothing of the audio after it, and FLAC and AAC files carry one too. A file with a tag is MP3
// unless FLAC or AAC follows it within the head; a tag that runs past the head, such as one with cover art, leaves
// it MP3, as before FLAC and AAC were accepted.
function sniffTaggedAudioMime(afterTags: Uint8Array): CardMediaMime {
  if (isAscii(afterTags, 0, "fLaC")) return "audio/flac";
  if (isAdts(afterTags)) return "audio/aac";
  return "audio/mpeg";
}

const ID3_HEADER_LENGTH = 10;
const ID3_FOOTER_FLAG = 0x10;

function skipId3Tags(bytes: Uint8Array) {
  if (!isAscii(bytes, 0, "ID3")) return undefined;
  let offset = 0;
  while (isAscii(bytes, offset, "ID3")) {
    if (offset + ID3_HEADER_LENGTH > bytes.byteLength) return bytes.byteLength;
    // WHY: the tag size is syncsafe: four bytes of seven bits each, which leaves out the header and the footer.
    let size = 0;
    for (let i = 6; i < ID3_HEADER_LENGTH; i++) size = size * 128 + (bytes[offset + i] & 0x7f);
    const footer = bytes[offset + 5] & ID3_FOOTER_FLAG ? ID3_HEADER_LENGTH : 0;
    offset = Math.min(offset + ID3_HEADER_LENGTH + size + footer, bytes.byteLength);
  }
  return offset;
}

// WHY: raw AAC has no file header, only frames that each start with an ADTS header: a 12-bit sync, layer `00`, and
// a sampling-frequency index. A reserved index, or a frame shorter than its own header, is no frame.
function isAdts(bytes: Uint8Array) {
  if (bytes.byteLength < 7 || bytes[0] !== 0xff || (bytes[1] & 0xf6) !== 0xf0) return false;
  const hasCrc = (bytes[1] & 1) === 0;
  const sampleRateIndex = (bytes[2] >> 2) & 0b1111;
  const frameLength = ((bytes[3] & 0b11) << 11) | (bytes[4] << 3) | (bytes[5] >> 5);
  return sampleRateIndex <= 12 && frameLength >= (hasCrc ? 9 : 7);
}

function sniffVideoMime(bytes: Uint8Array): CardMediaMime | undefined {
  if (hasMajorBrand(bytes, MOV_BRANDS)) return "video/quicktime";
  if (hasMajorBrand(bytes, MP4_BRANDS)) return "video/mp4";
  if (isWebm(bytes)) return "video/webm";
  return undefined;
}

function hasMajorBrand(bytes: Uint8Array, brands: string[]) {
  return isAscii(bytes, 4, "ftyp") && brands.some((brand) => isAscii(bytes, 8, brand));
}

// WHY: an MP3 with no ID3 tag starts at an MPEG frame header. Only Layer III counts, and a reserved version, bitrate,
// or sample rate is no frame, so other bytes that start with 0xFF (AAC ADTS, MPEG Layer II) are not taken for one.
function isMp3Frame(bytes: Uint8Array) {
  if (bytes.byteLength < 3 || bytes[0] !== 0xff || (bytes[1] & 0xe0) !== 0xe0) return false;
  const version = (bytes[1] >> 3) & 0b11;
  const layer = (bytes[1] >> 1) & 0b11;
  const bitrate = bytes[2] >> 4;
  const sampleRate = (bytes[2] >> 2) & 0b11;
  return version !== 0b01 && layer === 0b01 && bitrate !== 0b1111 && sampleRate !== 0b11;
}

const EBML_ID = 0x1a45dfa3;
const EBML_DOC_TYPE_ID = 0x4282;
const SEGMENT_ID = 0x18538067;
const TRACKS_ID = 0x1654ae6b;
const TRACK_ENTRY_ID = 0xae;
const TRACK_TYPE_ID = 0x83;
const CLUSTER_ID = 0x1f43b675;
const TRACK_TYPE_AUDIO = 2;

// WHY: WebM is Matroska with the DocType `webm`; a Matroska file with another DocType (`.mkv`) is not accepted.
// The DocType is a child of the EBML header element that starts the file, and may be padded with NUL bytes.
function isWebm(bytes: Uint8Array) {
  const header = readEbmlElement(bytes, 0);
  if (header?.id !== EBML_ID) return false;
  const end = Math.min(header.dataStart + header.size, bytes.byteLength);
  let offset = header.dataStart;
  while (offset < end) {
    const child = readEbmlElement(bytes, offset);
    if (!child) return false;
    if (child.id === EBML_DOC_TYPE_ID) {
      const padding = bytes.subarray(child.dataStart + 4, Math.min(child.dataStart + child.size, end));
      return child.size >= 4 && isAscii(bytes, child.dataStart, "webm") && padding.every((byte) => byte === 0);
    }
    offset = child.dataStart + child.size;
  }
  return false;
}

type EbmlElement = NonNullable<ReturnType<typeof readEbmlElement>>;

// WHY: a WebM is audio only when its head holds the whole `Tracks` element and every track in it is audio. The
// tracks come before the first `Cluster`; a WebM whose tracks lie past the head, or that holds any other track, stays
// a video, which plays its sound too.
function isAudioOnlyWebm(head: Uint8Array) {
  const header = readEbmlElement(head, 0);
  if (!header) return false;
  const segment = readEbmlElement(head, header.dataStart + header.size);
  if (segment?.id !== SEGMENT_ID) return false;
  const end = Math.min(segment.dataStart + segment.size, head.byteLength);
  let offset = segment.dataStart;
  while (offset < end) {
    const child = readEbmlElement(head, offset);
    if (!child || child.id === CLUSTER_ID) return false;
    if (child.id === TRACKS_ID)
      return child.dataStart + child.size <= head.byteLength && hasOnlyAudioTracks(head, child);
    offset = child.dataStart + child.size;
  }
  return false;
}

function hasOnlyAudioTracks(bytes: Uint8Array, tracks: EbmlElement) {
  const entries = readEbmlChildren(bytes, tracks)?.filter((child) => child.id === TRACK_ENTRY_ID);
  return !!entries?.length && entries.every((entry) => getTrackType(bytes, entry) === TRACK_TYPE_AUDIO);
}

function getTrackType(bytes: Uint8Array, entry: EbmlElement) {
  const field = readEbmlChildren(bytes, entry)?.find((child) => child.id === TRACK_TYPE_ID);
  if (!field || field.size < 1 || field.size > 8) return undefined;
  let value = 0;
  for (let i = 0; i < field.size; i++) value = value * 256 + bytes[field.dataStart + i];
  return value;
}

function readEbmlChildren(bytes: Uint8Array, parent: EbmlElement) {
  const end = parent.dataStart + parent.size;
  const children: EbmlElement[] = [];
  let offset = parent.dataStart;
  while (offset < end) {
    const child = readEbmlElement(bytes, offset);
    if (!child || child.dataStart + child.size > end) return undefined;
    children.push(child);
    offset = child.dataStart + child.size;
  }
  return children;
}

// WHY: an EBML element is an id and a size, each a variable-length integer whose leading zero bits give its length.
// The id keeps its length marker bit and the size drops it. A size of all ones is unknown and runs to the end.
function readEbmlElement(bytes: Uint8Array, offset: number) {
  const id = readEbmlVint(bytes, offset, 4);
  if (!id) return undefined;
  const size = readEbmlVint(bytes, offset + id.length, 8);
  if (!size) return undefined;
  return {
    id: id.raw,
    size: size.isUnknown ? Number.POSITIVE_INFINITY : size.value,
    dataStart: offset + id.length + size.length,
  };
}

function readEbmlVint(bytes: Uint8Array, offset: number, maxLength: number) {
  if (offset >= bytes.byteLength) return undefined;
  const first = bytes[offset];
  const length = Math.clz32(first) - 23;
  if (length > maxLength || offset + length > bytes.byteLength) return undefined;
  const dataMask = 0xff >> length;
  let raw = first;
  let value = first & dataMask;
  let isUnknown = value === dataMask;
  for (let i = 1; i < length; i++) {
    raw = raw * 256 + bytes[offset + i];
    value = value * 256 + bytes[offset + i];
    isUnknown &&= bytes[offset + i] === 0xff;
  }
  return { raw, value, length, isUnknown };
}

// WHY: AVIF shares the ISO-BMFF `ftyp` box with HEIC and other formats; only an
// `avif` or `avis` brand (major or compatible) marks it as AVIF.
function isAvif(bytes: Uint8Array) {
  if (bytes.byteLength < 16 || !isAscii(bytes, 4, "ftyp")) return false;
  const size = new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0);
  if (size < 16 || size > bytes.byteLength) return false;
  const isAvifBrand = (offset: number) => isAscii(bytes, offset, "avif") || isAscii(bytes, offset, "avis");
  if (isAvifBrand(8)) return true;
  for (let offset = 16; offset + 4 <= size; offset += 4) {
    if (isAvifBrand(offset)) return true;
  }
  return false;
}

const UTF8_BOM = [0xef, 0xbb, 0xbf];
const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const [SLASH, GREATER, EQUALS, DOUBLE_QUOTE, SINGLE_QUOTE, OPEN_BRACKET, CLOSE_BRACKET] = Array.from(
  "/>=\"'[]",
  (char) => char.charCodeAt(0),
);

// WHY: SVG is XML text and has no magic bytes. It counts when its root element, the first one after the prolog, is
// `svg` with the SVG namespace as its default namespace; a root without it draws nothing in `<img>`. Only UTF-8 is
// read. A namespace given through an entity, or a prefixed root such as `<svg:svg>`, is refused.
function isSvg(bytes: Uint8Array) {
  const head = bytes.subarray(0, MEDIA_SNIFF_BYTES);
  const root = skipXmlProlog(head, startsWith(head, UTF8_BOM) ? UTF8_BOM.length : 0);
  if (root === undefined || !isAscii(head, root, "<svg")) return false;
  const afterName = root + "<svg".length;
  if (afterName >= head.byteLength) return false;
  const next = head[afterName];
  return (isXmlSpace(next) || next === SLASH || next === GREATER) && hasSvgNamespace(head, afterName);
}

function isXmlSpace(byte: number) {
  return byte === 0x20 || byte === 0x09 || byte === 0x0d || byte === 0x0a;
}

function skipXmlSpace(bytes: Uint8Array, offset: number) {
  let end = offset;
  while (end < bytes.byteLength && isXmlSpace(bytes[end])) end++;
  return end;
}

function skipXmlProlog(bytes: Uint8Array, offset: number): number | undefined {
  let rest: number | undefined = offset;
  while (rest !== undefined) {
    rest = skipXmlSpace(bytes, rest);
    if (isAscii(bytes, rest, "<?")) rest = after(bytes, rest + 2, "?>");
    else if (isAscii(bytes, rest, "<!--")) rest = after(bytes, rest + 4, "-->");
    else if (isAscii(bytes, rest, "<!DOCTYPE")) rest = afterDoctype(bytes, rest + 9);
    else return rest;
  }
  return undefined;
}

function after(bytes: Uint8Array, offset: number, end: string) {
  for (let i = offset; i + end.length <= bytes.byteLength; i++) {
    if (isAscii(bytes, i, end)) return i + end.length;
  }
  return undefined;
}

// WHY: a DOCTYPE may hold quoted ids and an internal subset in brackets, and both may hold `>`.
function afterDoctype(bytes: Uint8Array, offset: number) {
  let quote: number | undefined;
  let isInSubset = false;
  for (let i = offset; i < bytes.byteLength; i++) {
    const byte = bytes[i];
    if (quote !== undefined) {
      if (byte === quote) quote = undefined;
    } else if (byte === DOUBLE_QUOTE || byte === SINGLE_QUOTE) quote = byte;
    else if (byte === OPEN_BRACKET) isInSubset = true;
    else if (byte === CLOSE_BRACKET) isInSubset = false;
    else if (byte === GREATER && !isInSubset) return i + 1;
  }
  return undefined;
}

function hasSvgNamespace(bytes: Uint8Array, offset: number) {
  let rest = offset;
  for (;;) {
    const start = skipXmlSpace(bytes, rest);
    if (start === rest || start >= bytes.byteLength || bytes[start] === SLASH || bytes[start] === GREATER) return false;
    let nameEnd = start;
    while (nameEnd < bytes.byteLength && !isNameEnd(bytes[nameEnd])) nameEnd++;
    const equals = skipXmlSpace(bytes, nameEnd);
    if (bytes[equals] !== EQUALS) return false;
    const valueStart = skipXmlSpace(bytes, equals + 1) + 1;
    const quote = bytes[valueStart - 1];
    if (quote !== DOUBLE_QUOTE && quote !== SINGLE_QUOTE) return false;
    const valueEnd = bytes.indexOf(quote, valueStart);
    if (valueEnd === -1) return false;
    const isNamespace = nameEnd - start === "xmlns".length && isAscii(bytes, start, "xmlns");
    const isSvgValue = valueEnd - valueStart === SVG_NAMESPACE.length && isAscii(bytes, valueStart, SVG_NAMESPACE);
    if (isNamespace && isSvgValue) return true;
    rest = valueEnd + 1;
  }
}

function isNameEnd(byte: number) {
  return isXmlSpace(byte) || byte === EQUALS || byte === SLASH || byte === GREATER;
}

function startsWith(bytes: Uint8Array, prefix: number[]) {
  return bytes.byteLength >= prefix.length && prefix.every((byte, i) => bytes[i] === byte);
}

function isAscii(bytes: Uint8Array, offset: number, text: string) {
  if (bytes.byteLength < offset + text.length) return false;
  for (let i = 0; i < text.length; i++) {
    if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  }
  return true;
}
