import { readImageFile } from "@koloda/core-react";
import { sniffImageMime } from "@koloda/srs";
import type { AddAttachmentData } from "@koloda/srs";
import {
  checkFileFormat,
  checkFileSize,
  checkImageFormat,
  getDeclaredFileKind,
  isUntypedFileType,
} from "../state/conversation-file-rules";
import type { ConversationFileKind } from "../state/conversation-file-rules";
import type { AttachableFile } from "./use-conversation-file-attach";

// WHY: the format sits in the first bytes; a large untyped file that is not an image is never read whole.
const SNIFF_SLICE_BYTES = 4096;

export async function getConversationFileKind(file: File): Promise<ConversationFileKind | null> {
  const declared = getDeclaredFileKind(file.type, file.name);
  if (declared || !isUntypedFileType(file.type)) return declared;
  return sniffImageMime(await readStart(file)) ? "image" : null;
}

async function readStart(file: File) {
  return new Uint8Array(await file.slice(0, SNIFF_SLICE_BYTES).arrayBuffer());
}

export async function readConversationFile(file: File, kind: ConversationFileKind): Promise<AddAttachmentData> {
  if (kind === "image") {
    checkImageFormat(await readStart(file));
    return readImageFile(file);
  }
  checkFileSize(kind, file.size);
  const bytes = new Uint8Array(await file.arrayBuffer());
  checkFileFormat(kind, bytes);
  return { bytes };
}

export function toAttachableFile(file: File): AttachableFile {
  return {
    name: file.name,
    isUntyped: isUntypedFileType(file.type),
    getKind: () => getConversationFileKind(file),
    read: (kind) => readConversationFile(file, kind),
  };
}
