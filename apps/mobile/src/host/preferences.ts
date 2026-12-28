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

// WHY: the phone has no `localStorage`; the shared hooks read the global AI profile state synchronously, so it lives in
// a small JSON file of the app's own that is read with `textSync`. Device-local (`docs/decisions/STORAGE-BUCKETS.md`).
export function createPreferencesStorage(open = (name: string) => new File(Paths.document, name)): PreferencesStorage {
  // WHY: a stop between the two steps of `save` can leave only the new file, since iOS deletes the old one before it
  // moves the new one over it.
  const values = readValues(open(FILE_NAME)) ?? readValues(open(NEW_FILE_NAME)) ?? {};
  // INVARIANT: the whole text goes to a second file, which then replaces the first, so a write that is cut off leaves
  // the old values. The calls are synchronous, so two quick changes cannot overlap or land out of order.
  const save = () => {
    // WHY: best effort, as `localStorage` is on the other hosts: a write that fails keeps the choice for this launch
    // only.
    try {
      const file = open(NEW_FILE_NAME);
      file.writeSync(JSON.stringify(values));
      file.moveSync(open(FILE_NAME), { overwrite: true });
    } catch {}
  };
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
