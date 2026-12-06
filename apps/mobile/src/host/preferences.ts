import type { AIProfileStateStorage } from "@koloda/assistant-react/engine";
import { File, Paths } from "expo-file-system";

export type PreferencesStorage = AIProfileStateStorage;

// WHY: the phone has no `localStorage`; the shared hooks read the global AI profile state synchronously, so it lives in
// a small JSON file of the app's own that is read with `textSync`. Device-local (`docs/decisions/STORAGE-BUCKETS.md`).
export function createPreferencesStorage(file = new File(Paths.document, "preferences.json")): PreferencesStorage {
  let values: Record<string, string> = {};
  // WHY: best effort, as `localStorage` is on the other hosts: a file it cannot read starts empty, and a write that
  // fails keeps the choice for this launch only; the global record then reconciles to its defaults.
  try {
    if (file.exists) values = JSON.parse(file.textSync()) as Record<string, string>;
  } catch {
    values = {};
  }
  const save = () => {
    if (!file.exists) file.create();
    file.write(JSON.stringify(values)).catch(() => {});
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
