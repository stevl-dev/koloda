import type { GestureResponderEvent, ViewInstance } from "react-native";

// WHY: a question is asked by a function call, which carries no control, yet the screen reader has to return to the
// control that asked. So each part that can open a sheet names itself as it is pressed, and a sheet that opens soon
// after takes it.
let pressed: { control: ViewInstance; at: number } | null = null;

// WHY: the question that guards a form opens some renders after the header's Back is pressed, once the stack has
// handled it. A sheet that opens later than this, as after the system's back, was not opened by the control.
const OPENS_WITHIN = 500;

export function rememberPress(event: GestureResponderEvent) {
  pressed = { control: event.currentTarget as unknown as ViewInstance, at: Date.now() };
}

export function takeOpener(): ViewInstance | null {
  const opener = pressed && Date.now() - pressed.at < OPENS_WITHIN ? pressed.control : null;
  pressed = null;
  return opener;
}
