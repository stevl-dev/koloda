import { bytesToBase64 } from "@koloda/native-host";
import type { Attachment } from "@koloda/srs";
import { invoke } from "./electron";

const RUN_BYTES = 8 * 1024 * 1024;

// Stores a card's audio or video file through main (`apps/electron/IPC.md` §Media): by its path when it has one, or
// in runs when it was pasted as data, so the renderer never holds the whole file.
export async function addMediaFile(file: File): Promise<Attachment> {
  const path = window.electronAPI.getPathForFile(file);
  if (path) return invoke("cmd_add_media_file", { path });
  const pasteId = crypto.randomUUID();
  for (let offset = 0; ; offset += RUN_BYTES) {
    const end = Math.min(offset + RUN_BYTES, file.size);
    const bytes = new Uint8Array(await file.slice(offset, end).arrayBuffer());
    const added = await invoke("cmd_add_media_run", {
      pasteId,
      offset,
      bytes: bytesToBase64(bytes),
      isLast: end === file.size,
    });
    if (added) return added;
  }
}
