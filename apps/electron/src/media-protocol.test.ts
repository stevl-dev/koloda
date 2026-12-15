import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMediaHandler, parseRange } from "./media-protocol";

vi.mock("electron", () => ({ protocol: { registerSchemesAsPrivileged: vi.fn(), handle: vi.fn() } }));

const ID = "a".repeat(64);
const URL_OF_ID = `koloda-media://${ID}/`;

describe("createMediaHandler", () => {
  let dir: string;
  let path: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "koloda-media-protocol-"));
    path = join(dir, ID);
    await writeFile(path, "0123456789");
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const handler = () => createMediaHandler(async (id) => (id === ID ? { path, mime: "audio/ogg" } : null));
  const get = (url: string, headers: Record<string, string> = {}) => handler()(new Request(url, { headers }));

  it("answers a range with 206, the stored mime, and those bytes alone", async () => {
    const response = await get(URL_OF_ID, { Range: "bytes=2-5" });

    expect(response.status).toBe(206);
    expect(Object.fromEntries(response.headers)).toMatchObject({
      "accept-ranges": "bytes",
      "content-length": "4",
      "content-range": "bytes 2-5/10",
      "content-type": "audio/ogg",
    });
    expect(await response.text()).toBe("2345");
  });

  it("answers an open range and a suffix to the file's end", async () => {
    const open = await get(URL_OF_ID, { Range: "bytes=7-" });
    const suffix = await get(URL_OF_ID, { Range: "bytes=-3" });

    expect([open.status, open.headers.get("content-range"), await open.text()]).toEqual([206, "bytes 7-9/10", "789"]);
    expect([suffix.status, await suffix.text()]).toEqual([206, "789"]);
  });

  it("answers the whole file with 200 when no range is asked", async () => {
    const response = await get(URL_OF_ID);

    expect([response.status, response.headers.get("content-length"), await response.text()]).toEqual([
      200,
      "10",
      "0123456789",
    ]);
    expect(response.headers.get("content-range")).toBeNull();
  });

  it("sandboxes every file it serves, whole, ranged, or headers only", async () => {
    const responses = [
      await get(URL_OF_ID),
      await get(URL_OF_ID, { Range: "bytes=2-5" }),
      await handler()(new Request(URL_OF_ID, { method: "HEAD" })),
    ];

    expect(responses.map((response) => response.headers.get("content-security-policy"))).toEqual([
      "sandbox",
      "sandbox",
      "sandbox",
    ]);
  });

  it("answers a range past the end with 416 and the file's size", async () => {
    const response = await get(URL_OF_ID, { Range: "bytes=10-" });

    expect([response.status, response.headers.get("content-range")]).toEqual([416, "bytes */10"]);
  });

  it("answers 404 for an id with no stored file, or a file gone from disk", async () => {
    const unknown = await get(`koloda-media://${"b".repeat(64)}/`);
    await rm(path);
    const gone = await get(URL_OF_ID);

    expect([unknown.status, gone.status]).toEqual([404, 404]);
  });

  it("answers 400 for an id that is not 64 lowercase hex characters, or a path under it", async () => {
    const statuses = await Promise.all(
      ["koloda-media://abc/", `koloda-media://${"g".repeat(64)}/`, `koloda-media://${ID}/../etc`].map(
        async (url) => (await get(url)).status,
      ),
    );

    expect(statuses).toEqual([400, 400, 400]);
  });
});

describe("parseRange", () => {
  it("ignores a form it does not take, and an end before the start", () => {
    expect(["bytes=0-1,4-5", "items=0-1", "bytes=-", "bytes=5-2"].map((header) => parseRange(header, 10))).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });

  it("clamps an end past the file and refuses an empty suffix", () => {
    expect(parseRange("bytes=8-99", 10)).toEqual({ start: 8, end: 9 });
    expect(parseRange("bytes=-0", 10)).toBe("unsatisfiable");
  });
});
