import { useAppHotkey, useHotkeyScope, useHotkeysSettings } from "@koloda/core-react";
import type { Key, KeyboardDelegate } from "@react-types/shared";
import type { HotkeyOptions } from "@tanstack/react-hotkeys";
import type { RefObject } from "react";
import { useContext, useEffect } from "react";
import { SelectStateContext } from "react-aria-components";
import type { SelectState as ReactAriaSelectState } from "react-stately";
import { dispatchKey, matchesAnyHotkey, matchesAnyTextFieldHotkey } from "../../core/hotkeys";

export type SelectState = ReactAriaSelectState<unknown, "single" | "multiple"> | null;

// WHY: RAC's default delegate does not match our Select list navigation — preserve arrow keys.
export function createSelectKeyboardDelegate(stateRef: RefObject<SelectState>): KeyboardDelegate {
  const getState = () => stateRef.current;

  return {
    getKeyAbove(key: Key) {
      const state = getState();
      return state?.collection.getKeyBefore(key) ?? null;
    },
    getKeyBelow(key: Key) {
      const state = getState();
      return state?.collection.getKeyAfter(key) ?? null;
    },
    getFirstKey() {
      const state = getState();
      return state?.collection.getFirstKey() ?? null;
    },
    getLastKey() {
      const state = getState();
      return state?.collection.getLastKey() ?? null;
    },
  };
}

type SelectStateBridgeProps = { stateRef: RefObject<SelectState> };

// WHY: Bridge SelectState from RAC context into a ref for the hotkey keyboard delegate.
export function SelectStateBridge({ stateRef }: SelectStateBridgeProps) {
  const state = useContext(SelectStateContext);

  useEffect(() => {
    stateRef.current = state;
  }, [state, stateRef]);

  return null;
}

// WHY: Omit `target` so this object stays a stable identity. Listening is document-wide
// on purpose: the search field is a sibling of the listbox, and the callback no-ops unless open.
const SELECT_HOTKEY_OPTIONS: HotkeyOptions = { ignoreInputs: false, conflictBehavior: "allow" };

export function useSelectHotkeys(ref: RefObject<HTMLDivElement | null>) {
  const { ui } = useHotkeysSettings();
  const state = useContext(SelectStateContext);
  const isOpen = state?.isOpen ?? false;

  useAppHotkey(ui.focusNext, () => dispatchSelectNavigationKey(ref, state, "ArrowDown"), "", SELECT_HOTKEY_OPTIONS);
  useAppHotkey(ui.focusPrev, () => dispatchSelectNavigationKey(ref, state, "ArrowUp"), "", SELECT_HOTKEY_OPTIONS);

  useHotkeyScope("navigation", "block", isOpen);

  // WHY: Capture-phase close hotkey — Autocomplete onKeyDown may stopPropagation
  // (React 19 also stops the native event), so this must run before the search input.
  useEffect(() => {
    if (!state?.isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // WHY: the focus, not the event's target: Autocomplete dispatches each key of the search again on the list,
      // so a typed letter also arrives here from an option.
      const isInSearch = document.activeElement?.tagName === "INPUT";
      const matchesClose = isInSearch ? matchesAnyTextFieldHotkey : matchesAnyHotkey;
      if (matchesClose(e, ui.close)) {
        e.preventDefault();
        e.stopPropagation();
        state.close();
      } else if ((e.target as HTMLElement).tagName !== "INPUT") {
        // WORKAROUND: Alt-modifier hotkeys break Space-to-select on listbox items.
        if (e.key === " " || e.key === "Space") {
          const focusedKey = state.selectionManager.focusedKey;
          if (focusedKey) {
            e.preventDefault();
            e.stopPropagation();
            state.selectionManager.select(focusedKey);
          }
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown, true);

    return () => document.removeEventListener("keydown", handleKeyDown, true);
  }, [state, ui.close]);

  return null;
}

function dispatchSelectNavigationKey(
  ref: RefObject<HTMLElement | null>,
  state: SelectState,
  key: "ArrowDown" | "ArrowUp",
) {
  if (!state?.isOpen) return;
  state.selectionManager.setFocused(true);
  dispatchKey(ref, key);
}

export function isIterableEmpty(items?: Iterable<unknown>) {
  if (items == null) return true;
  for (const _ of items) return false;
  return true;
}
