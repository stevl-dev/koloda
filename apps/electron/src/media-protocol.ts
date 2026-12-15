import type { HostCommandResult } from "@koloda/native-host";
import { protocol } from "electron";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { Readable } from "node:stream";
import type { KolodaDb } from "./koloda-db";

const MEDIA_SCHEME = "koloda-media";

const ATTACHMENT_ID = /^[0-9a-f]{64}$/;

type GetFile = (id: string) => Promise<HostCommandResult<"get_attachment_file">>;

type ByteRange = { start: number; end: number };

// WHY: Electron takes privileged schemes only before the app is ready. `standard` gives `koloda-media://<id>` a host
// to carry the id. `secure` keeps a `file://` or localhost page from blocking it as mixed content. `stream` lets a
// media element seek through ranges instead of waiting for the whole file.
export function registerMediaScheme() {
  protocol.registerSchemesAsPrivileged([
    { scheme: MEDIA_SCHEME, privileges: { standard: true, secure: true, stream: true } },
  ]);
}

// INVARIANT: the page names only an id. Main asks the main-only `get_attachment_file` for the path, so no page can
// read a file outside the media folder.
export function registerMediaProtocol(db: KolodaDb) {
  protocol.handle(
    MEDIA_SCHEME,
    createMediaHandler((id) => db.call("get_attachment_file", { id })),
  );
}

export function createMediaHandler(getFile: GetFile) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405 });
    const url = new URL(request.url);
    if (!ATTACHMENT_ID.test(url.hostname) || !["", "/"].includes(url.pathname)) {
      return new Response(null, { status: 400 });
    }
    const file = await getFile(url.hostname);
    const size = file && (await fileSize(file.path));
    if (!file || size == null) return new Response(null, { status: 404 });

    const range = parseRange(request.headers.get("range"), size);
    if (range === "unsatisfiable") {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    }
    const { start, end } = range ?? { start: 0, end: size - 1 };
    const length = end - start + 1;
    const headers: Record<string, string> = {
      "Accept-Ranges": "bytes",
      "Content-Length": String(length),
      "Content-Type": file.mime,
      // WHY: an SVG opened as a page, from a link or a devtools click, would run its scripts in the app's origin.
      // `sandbox` blocks them and gives the page an opaque origin; `<img>`, `<audio>`, and `<video>` ignore it.
      "Content-Security-Policy": "sandbox",
    };
    if (range) headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
    const body =
      request.method === "HEAD" || length === 0
        ? null
        : (Readable.toWeb(createReadStream(file.path, { start, end })) as ReadableStream<Uint8Array>);
    return new Response(body, { status: range ? 206 : 200, headers });
  };
}

// WHY: a media element asks for one range at a time. Any other form is answered whole, as RFC 9110 lets a server
// ignore a Range header it does not take.
export function parseRange(header: string | null, size: number): ByteRange | "unsatisfiable" | null {
  const match = header?.trim().match(/^bytes=(\d*)-(\d*)$/);
  if (!match) return null;
  const [, first = "", last = ""] = match;
  if (!first && !last) return null;
  if (!first) {
    const suffix = Number(last);
    if (suffix === 0 || size === 0) return "unsatisfiable";
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }
  const start = Number(first);
  if (start >= size) return "unsatisfiable";
  const end = last ? Math.min(Number(last), size - 1) : size - 1;
  return end < start ? null : { start, end };
}

async function fileSize(path: string) {
  try {
    const stats = await stat(path);
    return stats.isFile() ? stats.size : null;
  } catch {
    return null;
  }
}
