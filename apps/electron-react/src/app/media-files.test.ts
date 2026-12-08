import { base64ToBytes } from "@koloda/native-host";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addMediaFile } from "./media-files";

type InvokeFn = (cmd: string, args?: unknown) => Promise<unknown>;

const invokeMock = vi.fn<InvokeFn>();
const getPathForFile = vi.fn<(file: File) => string>();
const ADDED = { id: "a".repeat(64) };
const RUN = 8 * 1024 * 1024;

beforeEach(() => {
  invokeMock.mockReset();
  getPathForFile.mockReset();
  vi.stubGlobal("window", { electronAPI: { invoke: invokeMock, getPathForFile } });
});

describe("addMediaFile", () => {
  it("sends the path of a file that has one, and none of its bytes", async () => {
    getPathForFile.mockReturnValue("/music/song.mp3");
    invokeMock.mockResolvedValue(ADDED);

    await expect(addMediaFile(new File(["ID3"], "song.mp3"))).resolves.toEqual(ADDED);

    expect(invokeMock.mock.calls).toEqual([["cmd_add_media_file", { path: "/music/song.mp3" }]]);
  });

  it("sends pasted data with no path in runs of 8 MiB, the last one marked", async () => {
    getPathForFile.mockReturnValue("");
    invokeMock.mockResolvedValueOnce(null).mockResolvedValueOnce(ADDED);
    const bytes = new Uint8Array(RUN + 3).fill(7);

    await expect(addMediaFile(new File([bytes], ""))).resolves.toEqual(ADDED);

    const runs = invokeMock.mock.calls.map(([channel, args]) => {
      const run = args as { pasteId: string; offset: number; bytes: string; isLast: boolean };
      return {
        channel,
        offset: run.offset,
        size: base64ToBytes(run.bytes).length,
        isLast: run.isLast,
        id: run.pasteId,
      };
    });
    expect(runs.map(({ id: _, ...run }) => run)).toEqual([
      { channel: "cmd_add_media_run", offset: 0, size: RUN, isLast: false },
      { channel: "cmd_add_media_run", offset: RUN, size: 3, isLast: true },
    ]);
    expect(runs[0]?.id).toBe(runs[1]?.id);
  });
});
