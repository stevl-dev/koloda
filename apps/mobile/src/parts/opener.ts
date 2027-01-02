import type { GestureResponderEvent, ViewInstance } from "react-native";

// WHY: a question is asked by a function call, which carries no control, yet the screen reader has to return to the
// control that asked. So each part that can open a sheet names itself as it is pressed, and a sheet that opens in the
// same turn takes it.
let pressed: ViewInstance | null = null;

export function rememberPress(event: GestureResponderEvent) {
  const control = event.currentTarget as unknown as ViewInstance;
  pressed = control;
  // WHY: a sheet that opens later, as the one that guards Back does, was not opened by this control.
  setTimeout(() => {
    if (pressed === control) pressed = null;
  }, 0);
}

export function takeOpener(): ViewInstance | null {
  const opener = pressed;
  pressed = null;
  return opener;
}
