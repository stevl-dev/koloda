import type { SettingsChange, SettingsChangeField } from "@koloda/ai";

/** The values a settings change, or its Undo, saved. */
export type SavedSettingsValues = Array<{ field: SettingsChangeField; value: unknown }>;

// WHY: the write happens in the host binder, which has no QueryClient or atoms (Electron runs it in main).
// The app shell registers how the open app shows a saved change, and clears it on unmount.
let showSavedSettings: ((values: SavedSettingsValues) => void) | null = null;

export function registerSettingsChangeHandler(handler: (values: SavedSettingsValues) => void): () => void {
  showSavedSettings = handler;
  return () => {
    if (showSavedSettings === handler) showSavedSettings = null;
  };
}

export function resetSettingsChangeHandlerForTests(): void {
  showSavedSettings = null;
}

export function notifySavedSettings(values: SavedSettingsValues): void {
  showSavedSettings?.(values);
}

// WHY: reported by the host runtime, not read from the run, so a save that lands after its run was canceled still
// shows, the language included (`AIRuntime.subscribeSettingsSaved`).
export function notifySettingsChanged(changes: SettingsChange[]): void {
  notifySavedSettings(changes.map(({ field, to }) => ({ field, value: to })));
}
