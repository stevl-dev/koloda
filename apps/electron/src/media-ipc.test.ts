import type { ClientRequest, ClientRequestConstructorOptions } from "electron";
import { EventEmitter } from "node:events";
import { chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough, Readable } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addMediaFile, createHopFetch, fetchImageBytes, MediaPastes } from "./media-ipc";

// WHY: media-ipc imports `ipcMain` and `net`, and `app-sender` reads `app.isPackaged` through `env.ts` on import.
// Nothing registers on import; only the fetch helpers are under test.
vi.mock("electron", () => ({ app: { isPackaged: false }, ipcMain: { handle: vi.fn() }, net: { request: vi.fn() } }));

const MIB = 1024 * 1024;
const CAP = 100 * MIB;
// WHY: one 1 MiB chunk sent again and again, so a body at the cap holds no more memory than the copy it is read into.
const capChunks = () => {
  const chunk = new Uint8Array(MIB);
  return Array.from({ length: CAP / MIB }, () => chunk);
};

function streamOf(chunks: Uint8Array[], onCancel: () => void) {
  let index = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks[index++];
      if (chunk) controller.enqueue(chunk);
      else controller.close();
    },
    cancel: onCancel,
  });
}

const signal = new AbortController().signal;

describe("fetchImageBytes", () => {
  it("returns the body of a 2xx response", async () => {
    const fetch = vi.fn(async () => new Response(streamOf([new Uint8Array([1, 2]), new Uint8Array([3])], vi.fn())));

    await expect(fetchImageBytes("https://example.test/a.png", fetch, signal)).resolves.toEqual(
      new Uint8Array([1, 2, 3]),
    );
    expect(fetch).toHaveBeenCalledWith("https://example.test/a.png", expect.objectContaining({ credentials: "omit" }));
  });

  it("aborts a body that grows past the cap with the image too-large code", async () => {
    const onCancel = vi.fn();
    const chunks = [...capChunks(), new Uint8Array(1), new Uint8Array(1024)];
    const fetch = vi.fn(async () => new Response(streamOf(chunks, onCancel)));

    await expect(fetchImageBytes("https://example.test/big.png", fetch, signal)).rejects.toThrow(
      '"code":"validation.attachments.image-too-large"',
    );
    expect(onCancel).toHaveBeenCalled();
  });

  it("accepts a body exactly at the cap", async () => {
    const fetch = vi.fn(async () => new Response(streamOf(capChunks(), vi.fn())));

    await expect(fetchImageBytes("https://example.test/cap.png", fetch, signal)).resolves.toHaveLength(CAP);
  });

  it("fails a non-2xx status with the fetch code", async () => {
    const fetch = vi.fn(async () => new Response("missing", { status: 404 }));

    await expect(fetchImageBytes("https://example.test/a.png", fetch, signal)).rejects.toThrow(
      '"code":"attachments.fetch"',
    );
  });

  it("rejects a file: URL without fetching it", async () => {
    const fetch = vi.fn();

    await expect(fetchImageBytes("file:///etc/passwd", fetch, signal)).rejects.toThrow('"code":"attachments.fetch"');
    expect(fetch).not.toHaveBeenCalled();
  });

  it("rejects a redirect to a file: URL without following it", async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 302, headers: { location: "file:///etc/passwd" } }));

    await expect(fetchImageBytes("https://example.test/a.png", fetch, signal)).rejects.toThrow(
      '"code":"attachments.fetch"',
    );
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("follows relative redirects to a 2xx, resolving each against the hop before it", async () => {
    const fetch = vi.fn(async (url: string) => {
      if (url === "https://example.test/a") return new Response(null, { status: 301, headers: { location: "/b/" } });
      if (url === "https://example.test/b/") return new Response(null, { status: 302, headers: { location: "c.png" } });
      return new Response(streamOf([new Uint8Array([7])], vi.fn()));
    });

    await expect(fetchImageBytes("https://example.test/a", fetch, signal)).resolves.toEqual(new Uint8Array([7]));
    expect(fetch.mock.calls.map(([url]) => url)).toEqual([
      "https://example.test/a",
      "https://example.test/b/",
      "https://example.test/b/c.png",
    ]);
  });

  it("follows five redirects and fails on the sixth with the fetch code", async () => {
    const redirectingFetch = (redirects: number) =>
      vi.fn(async (url: string) => {
        const hop = Number(new URL(url).searchParams.get("hop") ?? 0);
        if (hop < redirects) return new Response(null, { status: 302, headers: { location: `?hop=${hop + 1}` } });
        return new Response(streamOf([new Uint8Array([7])], vi.fn()));
      });

    await expect(fetchImageBytes("https://example.test/a", redirectingFetch(5), signal)).resolves.toEqual(
      new Uint8Array([7]),
    );
    const tooMany = redirectingFetch(6);
    await expect(fetchImageBytes("https://example.test/a", tooMany, signal)).rejects.toThrow(
      '"code":"attachments.fetch"',
    );
    expect(tooMany).toHaveBeenCalledTimes(6);
  });

  it("maps a network failure to the fetch code", async () => {
    const fetch = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });

    await expect(fetchImageBytes("https://example.test/a.png", fetch, signal)).rejects.toThrow(
      '"code":"attachments.fetch"',
    );
  });
});

class FakeHop extends EventEmitter {
  end = vi.fn();
  abort = vi.fn();
  followRedirect = vi.fn();
}

// Each script answers one request, in order, once the request is ended.
function fakeRequests(...scripts: ((hop: FakeHop) => void)[]) {
  const hops: { options: ClientRequestConstructorOptions; hop: FakeHop }[] = [];
  const request = (options: ClientRequestConstructorOptions) => {
    const hop = new FakeHop();
    const script = scripts[hops.length];
    hop.end.mockImplementation(() => queueMicrotask(() => script(hop)));
    hops.push({ options, hop });
    return hop as unknown as ClientRequest;
  };
  return { request, hops };
}

function message(statusCode: number, body: Readable) {
  return Object.assign(body, { statusCode, headers: { "content-type": "image/png" } });
}

describe("createHopFetch", () => {
  it("resolves a redirect as a 3xx carrying its URL, without following it", async () => {
    const { request, hops } = fakeRequests((hop) => hop.emit("redirect", 302, "GET", "https://cdn.test/a.png", {}));

    const response = await createHopFetch(request)("https://example.test/a", { signal });

    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://cdn.test/a.png");
    expect(hops[0].hop.followRedirect).not.toHaveBeenCalled();
    expect(hops[0].hop.abort).toHaveBeenCalled();
    expect(hops[0].options).toMatchObject({ credentials: "omit", redirect: "manual" });
    expect(hops[0].options.partition).not.toMatch(/^persist:/);
  });

  it("lets fetchImageBytes follow a redirect with one request per hop", async () => {
    const { request, hops } = fakeRequests(
      (hop) => hop.emit("redirect", 301, "GET", "https://cdn.test/a.png", {}),
      (hop) => hop.emit("response", message(200, Readable.from([Buffer.from([1, 2, 3])]))),
    );

    await expect(fetchImageBytes("https://example.test/a", createHopFetch(request), signal)).resolves.toEqual(
      new Uint8Array([1, 2, 3]),
    );
    expect(hops.map(({ options }) => options.url)).toEqual(["https://example.test/a", "https://cdn.test/a.png"]);
  });

  it("fails a pending body read once the signal aborts", async () => {
    const controller = new AbortController();
    const { request, hops } = fakeRequests((hop) => hop.emit("response", message(200, new PassThrough())));

    const response = await createHopFetch(request)("https://example.test/a.png", { signal: controller.signal });
    const read = response.arrayBuffer();
    controller.abort();

    await expect(read).rejects.toThrow();
    expect(hops[0].hop.abort).toHaveBeenCalled();
  });
});

describe("addMediaFile", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "koloda-media-test-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("adds a regular file by its path", async () => {
    const path = join(dir, "song.mp3");
    await writeFile(path, "ID3");
    const addFile = vi.fn(async () => ({ id: "a" }) as never);

    await addMediaFile(path, addFile);

    expect(addFile).toHaveBeenCalledWith(path);
  });

  it("refuses a folder or a missing path without adding it", async () => {
    const addFile = vi.fn();

    await expect(addMediaFile(dir, addFile)).rejects.toThrow('"code":"validation.attachments.format"');
    await expect(addMediaFile(join(dir, "missing"), addFile)).rejects.toThrow('"code":"validation.attachments.format"');
    expect(addFile).not.toHaveBeenCalled();
  });
});

describe("MediaPastes", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "koloda-pastes-test-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const base64 = (text: string) => Buffer.from(text).toString("base64");

  it("writes the runs in order and adds the whole file once the last arrives, then removes it", async () => {
    let added = "";
    const addFile = vi.fn(async (path: string) => {
      added = await readFile(path, "utf8");
      return { id: "a" } as never;
    });
    const pastes = new MediaPastes(addFile, dir);

    const first = await pastes.write({ pasteId: "p", offset: 0, bytes: base64("hello "), isLast: false });
    const last = await pastes.write({ pasteId: "p", offset: 6, bytes: base64("world"), isLast: true });

    expect([first, last]).toEqual([null, { id: "a" }]);
    expect(added).toBe("hello world");
    expect(await readdir(dir)).toEqual([]);
  });

  it("fails a run out of order and drops what the paste held", async () => {
    const addFile = vi.fn();
    const pastes = new MediaPastes(addFile, dir);
    await pastes.write({ pasteId: "p", offset: 0, bytes: base64("hello"), isLast: false });

    await expect(pastes.write({ pasteId: "p", offset: 2, bytes: base64("llo"), isLast: true })).rejects.toThrow(
      "out of order",
    );
    await expect(pastes.write({ pasteId: "q", offset: 5, bytes: base64("x"), isLast: true })).rejects.toThrow(
      "out of order",
    );
    expect(await readdir(dir)).toEqual([]);
    expect(addFile).not.toHaveBeenCalled();
  });

  it("empties its folder of what an earlier run of the app left", async () => {
    await writeFile(join(dir, "left.part"), "left");
    const pastes = new MediaPastes(vi.fn(), dir);

    await pastes.write({ pasteId: "p", offset: 0, bytes: base64("new"), isLast: false });

    const files = await readdir(dir);
    expect(files).toHaveLength(1);
    expect(await readFile(join(dir, files[0]!), "utf8")).toBe("new");
  });

  it("takes a paste when its folder cannot be emptied", async () => {
    const locked = join(dir, "locked");
    await mkdir(locked);
    await writeFile(join(locked, "left.part"), "left");
    await chmod(locked, 0o500);
    const pastes = new MediaPastes(vi.fn(), dir);

    const taken = pastes.write({ pasteId: "p", offset: 0, bytes: base64("new"), isLast: false });

    await expect(taken.finally(() => chmod(locked, 0o700))).resolves.toBeNull();
  });

  // A folder in the staged file's place makes its removal fail
  async function blockRemoval(path: string) {
    await rm(path);
    await mkdir(path);
  }

  it("answers the added attachment when the staged file cannot be removed", async () => {
    const pastes = new MediaPastes(async (path) => {
      await blockRemoval(path);
      return { id: "a" } as never;
    }, dir);

    const added = await pastes.write({ pasteId: "p", offset: 0, bytes: base64("hello"), isLast: true });

    expect(added).toEqual({ id: "a" });
    expect(await readdir(dir)).toHaveLength(1);
  });

  it("reports why a paste failed when its staged file cannot be removed", async () => {
    const pastes = new MediaPastes(vi.fn(), dir);
    await pastes.write({ pasteId: "p", offset: 0, bytes: base64("hello"), isLast: false });
    await blockRemoval(join(dir, (await readdir(dir))[0]!));

    await expect(pastes.write({ pasteId: "p", offset: 2, bytes: base64("llo"), isLast: true })).rejects.toThrow(
      "out of order",
    );
  });

  it("drops a paste whose renderer sent nothing for ten minutes", async () => {
    let now = 0;
    const pastes = new MediaPastes(vi.fn(), dir, () => now);
    await pastes.write({ pasteId: "idle", offset: 0, bytes: base64("left"), isLast: false });

    now = 10 * 60 * 1000 + 1;
    await pastes.write({ pasteId: "next", offset: 0, bytes: base64("new"), isLast: false });

    expect(await readdir(dir)).toHaveLength(1);
    await expect(pastes.write({ pasteId: "idle", offset: 4, bytes: base64("x"), isLast: true })).rejects.toThrow(
      "out of order",
    );
  });
});
