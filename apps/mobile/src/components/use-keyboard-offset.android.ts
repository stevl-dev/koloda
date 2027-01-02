// WHY: the app draws the header inside the screen (`stackScreenOptions`), so the screen's own position already counts
// it.
export function useKeyboardOffset(): number {
  return 0;
}
