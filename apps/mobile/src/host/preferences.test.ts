import type { File } from "expo-file-system";
import { createPreferencesStorage } from "./preferences";

type Step = "write" | "delete" | "move";

// A directory in memory: what a write leaves, a read on the next launch returns.
// `stopAt` ends the app inside one step: half the text is written, or the old file is gone and the new one not moved.
function memoryDirectory(files: Record<string, string> = {}) {
  const disk = new Map(Object.entries(files));
  const directory = { stopAt: null as Step | null };
  const reach = (step: Step) => {
    if (directory.stopAt === step) throw new Error(`stopped at ${step}`);
  };
  const open = (name: string) =>
    ({
      name,
      get exists() {
        return disk.has(name);
      },
      textSync: () => disk.get(name)!,
      writeSync: (text: string) => {
        disk.set(name, text.slice(0, text.length / 2));
        reach("write");
        disk.set(name, text);
      },
      // The order iOS uses: the old file goes first.
      moveSync: (to: { name: string }) => {
        reach("delete");
        disk.delete(to.name);
        reach("move");
        disk.set(to.name, disk.get(name)!);
        disk.delete(name);
      },
    }) as unknown as File;
  return Object.assign(directory, { open });
}

describe("createPreferencesStorage", () => {
  it("reads back on the next launch what the last one wrote, and forgets a removed key", () => {
    const { open } = memoryDirectory();
    const first = createPreferencesStorage(open);
    first.setItem("choice", "remote");
    first.setItem("other", "kept");
    first.removeItem("other");

    const next = createPreferencesStorage(open);

    expect(next.getItem("choice")).toBe("remote");
    expect(next.getItem("other")).toBeNull();
  });

  it.each<[Step, string]>([
    ["write", "old"],
    ["delete", "old"],
    ["move", "new"],
  ])("keeps every value when the app stops at the %s of a save", (step, expected) => {
    const directory = memoryDirectory();
    const first = createPreferencesStorage(directory.open);
    first.setItem("other", "kept");
    first.setItem("choice", "old");
    directory.stopAt = step;
    first.setItem("choice", "new");

    const next = createPreferencesStorage(directory.open);

    expect(next.getItem("choice")).toBe(expected);
    expect(next.getItem("other")).toBe("kept");
  });

  it("starts empty on a file it cannot read", () => {
    const { open } = memoryDirectory({ "preferences.json": "{not json" });

    expect(createPreferencesStorage(open).getItem("choice")).toBeNull();
  });
});
