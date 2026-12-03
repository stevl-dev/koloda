import { interfaceSettingsValidation } from "@koloda/app";

export const UI_PREFERENCES_STORAGE_KEY = "koloda-ui-prefs";

const uiPreferencesCacheValidation = interfaceSettingsValidation.pick({
  scheme: true,
  lightTheme: true,
  darkTheme: true,
  motion: true,
});

type UiPreferencesCache = ReturnType<typeof uiPreferencesCacheValidation.parse>;

// WHY: a missing value reads as its default, and a cache with a value this build does not know reads as none, as a
// cache that is not JSON does.
export function readUiPreferencesCache(): UiPreferencesCache | null {
  try {
    const raw = localStorage.getItem(UI_PREFERENCES_STORAGE_KEY);
    if (!raw) return null;
    const parsed = uiPreferencesCacheValidation.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function writeUiPreferencesCache(prefs: UiPreferencesCache) {
  try {
    const current = readUiPreferencesCache() ?? {};
    localStorage.setItem(UI_PREFERENCES_STORAGE_KEY, JSON.stringify({ ...current, ...prefs }));
  } catch {
    // WHY: Quota / private-mode localStorage failures must not break prefs wiring.
  }
}
