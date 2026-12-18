import { AppError } from "@koloda/app";
import type { AddAttachmentData, Attachment, CardMediaMime } from "@koloda/srs";
import { CARD_IMAGE_MIMES, getCardMediaSizeError, MEDIA_SNIFF_BYTES, sniffCardMediaMime } from "@koloda/srs";
import { atom } from "jotai";
import { readImageFile } from "./image-files";

// INVARIANT: set only by the desktop app, whose main process reads a card file of any kind by its path and stores it
// in the media folder; its bytes never pass through the renderer whole. The web demo stores images alone
// (docs/decisions/MEDIA-STORAGE.md) and leaves it null. Not a `Queries` method on purpose.
export const addMediaFileAtom = atom<((file: File) => Promise<Attachment>) | null>(null);

// INVARIANT: set only by the desktop app, which serves every stored file over a scheme of its own; null leaves an
// audio or video reference as its alt text, and images load from their bytes.
export const cardMediaUrlAtom = atom<((id: Attachment["id"]) => string) | null>(null);

// WHY: browsers type a dropped or picked file by its name, so a file without a known extension arrives with an empty
// or generic type. Its contents decide what it is (MEDIA.md §Formats and Size).
const UNTYPED_FILE_TYPES = ["", "application/octet-stream"];
const CARD_FILE_TYPE_PREFIXES = ["image/", "audio/", "video/"];

function isCardFileType(type: string) {
  return CARD_FILE_TYPE_PREFIXES.some((prefix) => type.startsWith(prefix));
}

export function getCardFiles(files: FileList | null) {
  return Array.from(files ?? []).filter((file) => isCardFileType(file.type));
}

export function isDroppableFileType(type: string) {
  return isCardFileType(type) || UNTYPED_FILE_TYPES.includes(type);
}

async function sniffFile(file: File): Promise<CardMediaMime | undefined> {
  // WHY: the format sits in the first bytes; a large file is never read whole to tell it.
  return sniffCardMediaMime(new Uint8Array(await file.slice(0, MEDIA_SNIFF_BYTES).arrayBuffer()));
}

export async function shouldInsertDroppedFile(file: File) {
  if (!UNTYPED_FILE_TYPES.includes(file.type)) return true;
  return !!(await sniffFile(file));
}

function isImageMime(mime: CardMediaMime) {
  return CARD_IMAGE_MIMES.some((image) => image === mime);
}

// INVARIANT: the checks the repos run again on every add (docs/decisions/MEDIA-STORAGE.md), run here first for fast
// feedback. A file is told by its first bytes and checked against its kind's cap. Where the host stores files by path,
// every kind goes there; elsewhere anything but audio and video takes the image path, whose own checks refuse what is
// not an image.
export async function addCardFile(
  file: File,
  addImage: (data: AddAttachmentData) => Promise<Attachment>,
  addMediaFile: ((file: File) => Promise<Attachment>) | null,
): Promise<Attachment> {
  const mime = await sniffFile(file);
  if (!addMediaFile && (!mime || isImageMime(mime))) return addImage(await readImageFile(file));
  if (!mime) throw new AppError("validation.attachments.format");
  // WHY: before the size check, so a host that takes no audio or video never names a cap it does not offer.
  if (!addMediaFile) throw new AppError("validation.attachments.media-desktop-only");
  const sizeError = getCardMediaSizeError(mime, file.size);
  if (sizeError) throw new AppError(sizeError);
  return addMediaFile(file);
}
