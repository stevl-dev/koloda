import { AppError } from "@koloda/app";
import {
  checkFileFormat,
  checkFileSize,
  checkImageFormat,
  getDeclaredFileKind,
  isUntypedFileType,
} from "@koloda/assistant-react/engine";
import type { AttachableFile, ConversationFileKind } from "@koloda/assistant-react/engine";
import { ATTACHMENT_MAX_BYTES, getAttachmentBytesError, sniffImageMime } from "@koloda/srs";
import type { AddAttachmentData } from "@koloda/srs";
import * as DocumentPicker from "expo-document-picker";
import { File, FileMode } from "expo-file-system";
import { Image } from "expo-image";

// WHY: the format sits in the first bytes; a large untyped file that is not an image is never read whole.
const SNIFF_SLICE_BYTES = 4096;

// The files the user picks for a prompt, each read the phone's way (ASSISTANT-MESSAGES.md §Attaching Files).
export async function pickConversationFiles(): Promise<AttachableFile[]> {
  // WHY: every file is offered; a file of no accepted kind is refused with its reason. A type filter would hide a
  // Markdown or CSV file the system types as `application/octet-stream`.
  const result = await DocumentPicker.getDocumentAsync({ type: "*/*", multiple: true, copyToCacheDirectory: true });
  if (result.canceled) return [];
  return result.assets.map(toAttachableFile);
}

export function toAttachableFile(asset: DocumentPicker.DocumentPickerAsset): AttachableFile {
  const type = asset.mimeType ?? "";
  const file = new File(asset.uri);
  const size = asset.size ?? file.size ?? 0;
  return {
    name: asset.name,
    isUntyped: isUntypedFileType(type),
    getKind: async () => {
      const declared = getDeclaredFileKind(type, asset.name);
      if (declared || !isUntypedFileType(type)) return declared;
      return sniffImageMime(readStart(file)) ? "image" : null;
    },
    read: (kind) => (kind === "image" ? readImage(file, size) : readOther(file, size, kind)),
  };
}

function readStart(file: File): Uint8Array {
  const handle = file.open(FileMode.ReadOnly);
  try {
    return handle.readBytesSync(SNIFF_SLICE_BYTES);
  } finally {
    handle.close();
  }
}

// INVARIANT: the checks desktop's `readConversationFile` runs (`@koloda/assistant-react`), in its order; the repo runs
// them again on add.
async function readImage(file: File, size: number): Promise<AddAttachmentData> {
  checkImageFormat(readStart(file));
  if (size > ATTACHMENT_MAX_BYTES) throw new AppError("validation.attachments.too-large");
  const bytes = await file.bytes();
  const code = getAttachmentBytesError(bytes);
  if (code) throw new AppError(code);
  // WHY: Hermes has no `createImageBitmap`; decoding the image natively gives its size and refuses one that does not
  // decode.
  let image: Awaited<ReturnType<typeof Image.loadAsync>>;
  try {
    image = await Image.loadAsync(file.uri);
  } catch {
    throw new AppError("validation.attachments.format");
  }
  const width = Math.round(image.width * image.scale);
  const height = Math.round(image.height * image.scale);
  image.release();
  return { bytes, width, height };
}

async function readOther(file: File, size: number, kind: Exclude<ConversationFileKind, "image">) {
  checkFileSize(kind, size);
  const bytes = await file.bytes();
  checkFileFormat(kind, bytes);
  return { bytes };
}
