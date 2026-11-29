import type { AIProfileStateStorage } from "@koloda/assistant-react/engine";
import { File, Paths } from "expo-file-system";

// WHY: the phone has no `localStorage`; the shared hooks read the global AI profile state synchronously, so it lives in
// a small JSON file of the app's own that is read with `textSync`. Device-local (`docs/decisions/STORAGE-BUCKETS.md`).
export function createPreferencesStorage(file = new File(Paths.document, "preferences.json")): AIProfileStateStorage {
  let values: Record<string, string> = {};
  try {
    if (file.exists) values = JSON.parse(file.textSync()) as Record<string, string>;
  } catch {
    values = {};
  }
  const save = () => {
    if (!file.exists) file.create();
    void file.write(JSON.stringify(values));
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
