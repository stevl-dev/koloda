// The only reader and writer of `attachment_bytes` and `conversation_attachment_bytes` — mirrors Rust
// `repo::attachment_bytes`, which keeps card media in files instead; the web host has no folder of its own.
// See docs/decisions/MEDIA-STORAGE.md.
import type { DB } from "./db";

export async function writeAttachmentBytes(db: DB, id: string, bytes: Uint8Array) {
  await db.run(`INSERT INTO attachment_bytes (id, bytes) VALUES (?, ?)`, [id, bytes]);
}

export async function readAttachmentBytes(db: DB, id: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const row = await db.get(`SELECT bytes FROM attachment_bytes WHERE id = ?`, [id]);
  // WHY: wa-sqlite copies a blob out of WASM memory into its own ArrayBuffer (`sqlite3.row`).
  return row?.bytes instanceof Uint8Array ? (row.bytes as Uint8Array<ArrayBuffer>) : null;
}

export async function writeConversationAttachmentBytes(db: DB, id: string, bytes: Uint8Array) {
  await db.run(`INSERT INTO conversation_attachment_bytes (id, bytes) VALUES (?, ?)`, [id, bytes]);
}

export async function readConversationAttachmentBytes(db: DB, id: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const row = await db.get(`SELECT bytes FROM conversation_attachment_bytes WHERE id = ?`, [id]);
  return row?.bytes instanceof Uint8Array ? (row.bytes as Uint8Array<ArrayBuffer>) : null;
}
