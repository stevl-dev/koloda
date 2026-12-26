import type { MediaChannel } from "@koloda/native-ipc";
import type { Wire } from "@koloda/native-host/wire";
import type { Attachment } from "@koloda/srs";
import { net } from "electron";
import type { ClientRequest, ClientRequestConstructorOptions } from "electron";
import { randomUUID } from "node:crypto";
import { appendFile, mkdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { handleIpc } from "./ipc-handlers";
import type { KolodaDb } from "./koloda-db";

// INVARIANT: twin of `IMAGE_ATTACHMENT_MAX_BYTES` in `@koloda/srs` and the Rust domain; the repo
// checks it again on add. The `@koloda/srs` barrel pulls Lingui macros main cannot load.
const IMAGE_ATTACHMENT_MAX_BYTES = 104_857_600;
// INVARIANT: twin of `VIDEO_ATTACHMENT_MAX_BYTES`, the largest card media cap; the repo checks each kind's cap again.
const MEDIA_MAX_BYTES = 524_288_000;
const MEDIA_RUN_MAX_BYTES = 8 * 1024 * 1024;
// WHY: a paste whose renderer went away sends no last run; its file goes once it has waited this long.
const PASTE_IDLE_MS = 10 * 60 * 1000;
const FETCH_TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 5;
// INVARIANT: no `persist:` prefix, so the session lives in memory and holds none of the app's data.
const EMBED_PARTITION = "media-embed";
// WHY: a `Response` with one of these statuses cannot have a body.
const NULL_BODY_STATUSES = [204, 205, 304];

type Fetch = (url: string, init: RequestInit) => Promise<Response>;

// WHY: the renderer reads `{ code, details }` out of the IPC error message (`parseElectronError`).
class MediaError extends Error {
  constructor(code: string, details?: string) {
    super(JSON.stringify({ code, details }));
  }
}

function toHttpUrl(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new MediaError("attachments.fetch", "Invalid URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new MediaError("attachments.fetch", `Unsupported protocol: ${url.protocol}`);
  }
  return url;
}

async function readCappedBody(response: Response) {
  const reader = response.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > IMAGE_ATTACHMENT_MAX_BYTES) {
      await reader.cancel();
      throw new MediaError("validation.attachments.image-too-large");
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

// WHY: `fetchImageBytes` follows redirects itself to check every hop, so this resolves a redirect as a 3xx carrying
// its URL and stops there.
// WORKAROUND: `session.fetch` cannot do that. Electron's `fetchWithSession` passes `redirect: "manual"` to
// `ClientRequest` and never handles its `redirect` event, so the request dies with "Redirect was cancelled".
export function createHopFetch(request: (options: ClientRequestConstructorOptions) => ClientRequest): Fetch {
  return (url, { signal }) =>
    new Promise((resolve, reject) => {
      signal?.throwIfAborted();
      const hop = request({ url, partition: EMBED_PARTITION, credentials: "omit", redirect: "manual" });
      signal?.addEventListener(
        "abort",
        () => {
          hop.abort();
          reject(signal.reason);
        },
        { once: true },
      );
      hop.on("redirect", (status, _method, location) => {
        resolve(new Response(null, { status, headers: { location } }));
        // WHY: an aborted request does not die when the listener returns without `followRedirect`.
        hop.abort();
      });
      hop.on("response", (message) => {
        const headers = new Headers();
        for (const [name, value] of Object.entries(message.headers)) {
          headers.set(name, Array.isArray(value) ? value.join(", ") : value);
        }
        // WHY: piping through the signal errors a pending body read on timeout, whatever the aborted message does.
        // WORKAROUND: Electron types `IncomingMessage` as a bare stream interface; it is a Node `Readable`.
        const body = NULL_BODY_STATUSES.includes(message.statusCode)
          ? null
          : (Readable.toWeb(message as unknown as Readable) as ReadableStream<Uint8Array>).pipeThrough(
              new TransformStream(),
              { signal: signal ?? undefined },
            );
        resolve(new Response(body, { status: message.statusCode, headers }));
      });
      hop.on("error", reject);
      hop.end();
    });
}

// WHY: redirects are followed by hand so every hop is checked for http(s).
export async function fetchImageBytes(value: string, fetch: Fetch, signal: AbortSignal) {
  let url = toHttpUrl(value);
  try {
    for (let redirects = 0; ; redirects++) {
      const response = await fetch(url.href, { credentials: "omit", redirect: "manual", signal });
      const location = response.headers.get("location");
      if (response.status >= 300 && response.status < 400 && location) {
        await response.body?.cancel();
        if (redirects >= MAX_REDIRECTS) throw new MediaError("attachments.fetch", "Too many redirects");
        url = toHttpUrl(new URL(location, url).href);
        continue;
      }
      if (!response.ok) {
        await response.body?.cancel();
        throw new MediaError("attachments.fetch", `HTTP ${response.status}`);
      }
      return await readCappedBody(response);
    }
  } catch (error) {
    if (error instanceof MediaError) throw error;
    throw new MediaError("attachments.fetch", error instanceof Error ? error.message : String(error));
  }
}

type AddFile = (path: string) => Promise<Wire<Attachment>>;

// INVARIANT: main reads only a regular file, so a path the renderer sends never names a device, a pipe, or a folder.
export async function addMediaFile(path: string, addFile: AddFile) {
  let isFile: boolean;
  try {
    isFile = (await stat(path)).isFile();
  } catch {
    isFile = false;
  }
  if (!isFile) throw new MediaError("validation.attachments.format");
  return addFile(path);
}

type Paste = { path: string; size: number; touchedAt: number };
type MediaRun = { pasteId: string; offset: number; bytes: string; isLast: boolean };

// INVARIANT: the renderer's `pasteId` only names an entry here. A pasted file with no path is written run by run into a
// file of main's own naming in `dir`, then added by path.
// INVARIANT: `dir` belongs to this process alone, since a start empties it of what a quit or a crash left there. It lies
// in the user-data directory, which the instance lock covers (`main.ts`).
export class MediaPastes {
  private readonly pastes = new Map<string, Paste>();
  private readonly emptied: Promise<void>;

  constructor(
    private readonly addFile: AddFile,
    private readonly dir: string,
    private readonly now = () => Date.now(),
  ) {
    this.emptied = rm(dir, { recursive: true, force: true }).catch(() => {});
  }

  async write({ pasteId, offset, bytes, isLast }: MediaRun): Promise<Wire<Attachment> | null> {
    await this.dropIdle();
    const run = Buffer.from(bytes, "base64");
    const paste = this.pastes.get(pasteId) ?? (offset === 0 ? await this.start(pasteId) : undefined);
    try {
      if (!paste || offset !== paste.size || run.byteLength === 0 || run.byteLength > MEDIA_RUN_MAX_BYTES) {
        throw new MediaError("unknown", "A pasted file's run is out of order");
      }
      if (paste.size + run.byteLength > MEDIA_MAX_BYTES) throw new MediaError("validation.attachments.video-too-large");
      await appendFile(paste.path, run);
      paste.size += run.byteLength;
      paste.touchedAt = this.now();
      if (!isLast) return null;
      const added = await this.addFile(paste.path);
      await this.drop(pasteId);
      return added;
    } catch (error) {
      await this.drop(pasteId);
      throw error;
    }
  }

  private async start(pasteId: string) {
    await this.emptied;
    await mkdir(this.dir, { recursive: true, mode: 0o700 });
    const paste = { path: join(this.dir, `${randomUUID()}.part`), size: 0, touchedAt: this.now() };
    this.pastes.set(pasteId, paste);
    return paste;
  }

  private async drop(pasteId: string) {
    const paste = this.pastes.get(pasteId);
    this.pastes.delete(pasteId);
    // WHY: on Windows a virus scanner can hold a file it just saw written. A failed clean-up must not fail the paste,
    // whose file may be stored already, or hide the error that led here; the next start removes what stayed.
    if (paste) await rm(paste.path, { force: true }).catch(() => {});
  }

  private async dropIdle() {
    const idle = [...this.pastes].filter(([, paste]) => this.now() - paste.touchedAt > PASTE_IDLE_MS);
    await Promise.all(idle.map(([pasteId]) => this.drop(pasteId)));
  }
}

export function registerMediaIpc(db: KolodaDb, pastesDir: string) {
  const fetchHop = createHopFetch((options) => net.request(options));
  const addFile = (path: string) => db.call("add_attachment_file", { path });
  const pastes = new MediaPastes(addFile, pastesDir);
  handleIpc<MediaChannel>({
    cmd_add_media_file: (_event, { path }) => addMediaFile(path, addFile),
    cmd_add_media_run: (_event, run) => pastes.write(run),
    cmd_add_attachment_from_url: async (_event, { url }) => {
      // WHY: Chromium's network stack, not Node's fetch, so the system proxy and certificate store apply. The
      // in-memory session and `credentials: "omit"` keep the app's cookies and data out of the request.
      const bytes = await fetchImageBytes(url, fetchHop, AbortSignal.timeout(FETCH_TIMEOUT_MS));
      return db.call("add_attachment", { bytes: Buffer.from(bytes).toString("base64") });
    },
  });
}
