import { modelAcceptsImages, modelAcceptsPdf } from "@koloda/ai";
import type { AIModel, AIProfile } from "@koloda/ai";
import { AppError } from "@koloda/app";
import {
  CONVERSATION_IMAGE_MIMES,
  CONVERSATION_PDF_MAX_BYTES,
  CONVERSATION_TEXT_MAX_BYTES,
  sniffConversationAttachmentMime,
  sniffConversationImageMime,
} from "@koloda/srs";

// Which files a prompt takes, by kind, and which kinds the selected model takes (ASSISTANT-MESSAGES.md §Attaching
// Files, AI-MODEL-INPUT.md). Reading a file is the host's: a DOM `File` on desktop, a picked file on the phone.

export type ConversationFileKind = "image" | "pdf" | "text";

/** A model's answer for one input kind (AI-MODEL-INPUT.md); text goes to every model, so it has none. */
export type InputState = "enabled" | "unsupported" | "unknown";

/** Per input kind; `null` when no model is selected, which hides the attach button. */
export type InputStates = Record<Exclude<ConversationFileKind, "text">, InputState> | null;

export function getInputStates(
  modelId: string,
  model: AIModel | undefined,
  profile: Pick<AIProfile, "imageInputModelIds" | "pdfInputModelIds"> | undefined,
): InputStates {
  if (!modelId) return null;
  // WHY: a selected model missing from the list (AI-PROVIDERS.md §Allowlist) says nothing, so it is unknown.
  const known = model ?? { id: modelId, name: modelId, context_length: 0 };
  const state = (isAccepted: boolean, providerAnswer: boolean | undefined): InputState => {
    if (isAccepted) return "enabled";
    return providerAnswer === false ? "unsupported" : "unknown";
  };
  return {
    image: state(modelAcceptsImages(known, profile?.imageInputModelIds), known.has_image_input),
    pdf: state(modelAcceptsPdf(known, profile?.pdfInputModelIds), known.has_pdf_input),
  };
}

const PDF_MIME = "application/pdf";
const TEXT_EXTENSIONS = [".txt", ".md", ".markdown", ".csv"];

// WHY: the picker offers every kind, even one the model refuses, so the attach can say why instead of hiding it.
export const ATTACHABLE_FILE_TYPES = [...CONVERSATION_IMAGE_MIMES, PDF_MIME, "text/*", ...TEXT_EXTENSIONS];

// WHY: a file is often typed by its name, so an image without an image extension arrives with an empty or generic
// type. Its contents decide whether it is an image (MEDIA.md §Formats and Size).
const UNTYPED_FILE_TYPES = ["", "application/octet-stream"];

export function isUntypedFileType(type: string): boolean {
  return UNTYPED_FILE_TYPES.includes(type);
}

function hasExtension(name: string, extensions: readonly string[]) {
  const lowerName = name.toLowerCase();
  return extensions.some((extension) => lowerName.endsWith(extension));
}

/** The kind a file's type or name declares; `null` when neither does, and then only its bytes can make it an image. */
export function getDeclaredFileKind(type: string, name: string): ConversationFileKind | null {
  if (type.startsWith("image/")) return "image";
  if (type === PDF_MIME || hasExtension(name, [".pdf"])) return "pdf";
  if (type.startsWith("text/") || hasExtension(name, TEXT_EXTENSIONS)) return "text";
  return null;
}

const KIND_LIMITS = {
  pdf: {
    maxBytes: CONVERSATION_PDF_MAX_BYTES,
    mime: PDF_MIME,
    tooLarge: "validation.conversation-attachments.pdf-too-large",
  },
  text: {
    maxBytes: CONVERSATION_TEXT_MAX_BYTES,
    mime: "text/plain",
    tooLarge: "validation.conversation-attachments.text-too-large",
  },
} as const;

// INVARIANT: the checks the repos run again on every add (docs/decisions/MEDIA-STORAGE.md), run here first for fast
// feedback; a file over its cap is refused before it is read.
export function checkFileSize(kind: "pdf" | "text", size: number): void {
  if (size > KIND_LIMITS[kind].maxBytes) throw new AppError(KIND_LIMITS[kind].tooLarge);
}

// INVARIANT: a file must be the kind it claims: a `.pdf` that is text is refused, not stored as text.
export function checkFileFormat(kind: "pdf" | "text", bytes: Uint8Array): void {
  if (sniffConversationAttachmentMime(bytes) !== KIND_LIMITS[kind].mime) {
    throw new AppError("validation.conversation-attachments.format");
  }
}

// WHY: a card image can be of a format the assistant refuses, so the shared image readers do not check this. The first
// bytes are enough (`MEDIA_SNIFF_BYTES`).
export function checkImageFormat(start: Uint8Array): void {
  if (!sniffConversationImageMime(start)) throw new AppError("validation.conversation-attachments.format");
}

export function getConversationFileKindOfMime(mediaType: string): ConversationFileKind {
  if (mediaType.startsWith("image/")) return "image";
  return mediaType === PDF_MIME ? "pdf" : "text";
}

// INVARIANT: text goes to every model, so it is never refused; with no model selected, every image and PDF is.
export function getRefusedKinds(mediaTypes: readonly string[], inputs: InputStates): Array<"image" | "pdf"> {
  const kinds = new Set(mediaTypes.map(getConversationFileKindOfMime));
  return (["image", "pdf"] as const).filter((kind) => kinds.has(kind) && inputs?.[kind] !== "enabled");
}
