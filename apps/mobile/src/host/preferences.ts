import type { AIProfileStateStorage } from "@koloda/assistant-react/engine";
import { File, Paths } from "expo-file-system";

export type PreferencesStorage = AIProfileStateStorage;

const FILE_NAME = "preferences.json";
const NEW_FILE_NAME = "preferences.new.json";

// WHY: a file it cannot read counts as missing; the global record then reconciles to its defaults.
function readValues(file: File): Record<string, string> | null {
  try {
    return file.exists ? (JSON.parse(file.textSync()) as Record<string, string>) : null;
  } catch {
    return null;
  }
}

// WHY: best effort, as `localStorage` is on the other hosts: a write that fails keeps the choice for this launch only.
function attempt(write: () => void) {
  try {
    write();
  } catch {}
}

// WHY: the phone has no `localStorage`; the shared hooks read the global AI profile state synchronously, so it lives in
// a small JSON file of the app's own that is read with `textSync`. Device-local (`docs/decisions/STORAGE-BUCKETS.md`).
export function createPreferencesStorage(open = (name: string) => new File(Paths.document, name)): PreferencesStorage {
  // WHY: iOS and Android both delete the old file before they move the new one over it.
  const replaceFile = () => open(NEW_FILE_NAME).moveSync(open(FILE_NAME), { overwrite: true });
  // WHY: a stop between that delete and the move leaves the values only in the new file, which `save` writes in place.
  // The move is finished before the first save, so a second stop does not lose them.
  const finishSave = () => {
    const unfinished = readValues(open(NEW_FILE_NAME));
    if (unfinished) attempt(replaceFile);
    return unfinished;
  };
  const values = readValues(open(FILE_NAME)) ?? finishSave() ?? {};
  // INVARIANT: the whole text goes to a second file, which then replaces the first, so a write that is cut off leaves
  // the old values. The calls are synchronous, so two quick changes cannot overlap or land out of order.
  const save = () =>
    attempt(() => {
      open(NEW_FILE_NAME).writeSync(JSON.stringify(values));
      replaceFile();
    });
  return {
    getItem: (key) => values[key] ?? null,
    setItem: (key, value) => {
      values[key] = value;
      save();
    },
    removeItem: (key) => {
      delete values[key];
      save();
    },
  };
}

let preferences: PreferencesStorage | null = null;

// INVARIANT: one storage per process. Each holds the whole file in memory and writes it whole, so a second one would
// drop the keys the first one wrote.
export function appPreferences(): PreferencesStorage {
  preferences ??= createPreferencesStorage();
  return preferences;
}
