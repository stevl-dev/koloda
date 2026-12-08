import { AppError } from "@koloda/app";
import type { AddAttachmentData } from "@koloda/srs";
import { ATTACHMENT_MAX_BYTES, getAttachmentBytesError } from "@koloda/srs";

// INVARIANT: the checks the repos run again on every add (docs/decisions/MEDIA-STORAGE.md), run here first for fast
// feedback, plus a decode only the browser can do. Shared by the card editor and the assistant composer.
export async function readImageFile(file: File): Promise<AddAttachmentData> {
  if (file.size > ATTACHMENT_MAX_BYTES) throw new AppError("validation.attachments.too-large");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const code = getAttachmentBytesError(bytes);
  if (code) throw new AppError(code);
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new AppError("validation.attachments.format");
  }
  const { width, height } = bitmap;
  bitmap.close();
  return { bytes, width, height };
}
