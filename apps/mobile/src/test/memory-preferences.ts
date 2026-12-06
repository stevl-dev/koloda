import type { PreferencesStorage } from "../host/preferences";

// Preferences that live only in memory, for a test that reads or saves one.
export function memoryPreferences(values: Record<string, string> = {}): PreferencesStorage {
  return {
    getItem: (key) => values[key] ?? null,
    setItem: (key, value) => {
      values[key] = value;
    },
    removeItem: (key) => {
      delete values[key];
    },
  };
}
