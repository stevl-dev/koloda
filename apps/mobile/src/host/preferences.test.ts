import type { File } from "expo-file-system";
import { createPreferencesStorage } from "./preferences";

// A preferences file in memory: what a write leaves, a read on the next launch returns.
function memoryFile() {
  const disk = { exists: false, text: "" };
  return {
    disk,
    file: {
      get exists() {
        return disk.exists;
      },
      create: () => {
        disk.exists = true;
      },
      textSync: () => disk.text,
      write: (text: string) => {
        disk.text = text;
        return Promise.resolve();
      },
    } as unknown as File,
  };
}

describe("createPreferencesStorage", () => {
  it("reads back on the next launch what the last one wrote, and forgets a removed key", () => {
    const { file } = memoryFile();
    const first = createPreferencesStorage(file);
    first.setItem("choice", "remote");
    first.setItem("other", "kept");
    first.removeItem("other");

    const next = createPreferencesStorage(file);

    expect(next.getItem("choice")).toBe("remote");
    expect(next.getItem("other")).toBeNull();
  });

  it("starts empty on a file it cannot read", () => {
    const { file, disk } = memoryFile();
    disk.exists = true;
    disk.text = "{not json";

    expect(createPreferencesStorage(file).getItem("choice")).toBeNull();
  });
});
