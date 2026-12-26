import { useEffect } from "react";

// WHY: a trackpad pinch arrives as many Ctrl+wheel events of a few pixels each; a step for each would run through the
// whole range in one gesture. The value is an estimate that a pinch should pass a few times.
const PINCH_STEP_PX = 50;

// WHY: a wheel counts by `wheelDeltaY`, 120 for one notch, since the `deltaY` of a notch depends on the system: 4 px on
// macOS, 100 on Windows. A high-resolution wheel splits the notch over several events, and Chromium rounds each one
// down, so a step takes a little less than 120.
const WHEEL_STEP_DELTA = 108;

// WORKAROUND: TypeScript leaves out `wheelDeltaY`, which is not standard but always there in Chromium.
type ChromiumWheelEvent = WheelEvent & { wheelDeltaY: number };

// WHY: zoom intentionally lives outside the hotkey system (docs/specs/HOTKEYS.md) —
// it is not configurable, not scope-gated, and must fire even in text inputs.
// Do not migrate these listeners to useAppHotkey without a product decision.
export function useElectronZoom() {
  useEffect(() => {
    const api = window.electronAPI;

    const stored = localStorage.getItem("zoom-level");
    if (stored !== null) {
      const level = Number(stored);
      if (!Number.isNaN(level)) api.setZoomLevel(level);
    }

    const unsubscribe = api.onZoomFactorChanged(() => {
      localStorage.setItem("zoom-level", String(api.getZoomLevel()));
    });

    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;

      if (e.key === "=" || e.key === "+") {
        e.preventDefault();
        api.zoomIn();
      } else if (e.key === "-") {
        e.preventDefault();
        api.zoomOut();
      } else if (e.key === "0") {
        e.preventDefault();
        api.zoomReset();
      }
    };

    let isCtrlHeld = false;
    const trackCtrl = (e: KeyboardEvent) => {
      isCtrlHeld = e.ctrlKey;
    };
    const releaseCtrl = () => {
      isCtrlHeld = false;
    };

    let travel = 0;

    const onWheel = (event: WheelEvent) => {
      const e = event as ChromiumWheelEvent;
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      // WHY: a sideways scroll (trackpad swipe, Shift with the wheel) has no vertical part; it must not zoom out.
      if (e.deltaY === 0) return;
      // WHY: Chromium sets `ctrlKey` on a pinch with no key held, and gives each of its events a whole notch of
      // `wheelDeltaY`, so only the key tells the two apart.
      const isPinch = e.ctrlKey && !isCtrlHeld;
      // WHY: Chromium divides `wheelDeltaY` by the page zoom, which would make a notch worth less the further in it is.
      const delta = isPinch ? e.deltaY : -e.wheelDeltaY * api.getZoomFactor();
      const hasTurned = delta * travel < 0;
      travel = hasTurned ? delta : travel + delta;
      if (Math.abs(travel) < (isPinch ? PINCH_STEP_PX : WHEEL_STEP_DELTA)) return;
      if (travel < 0) {
        api.zoomIn();
      } else {
        api.zoomOut();
      }
      travel = 0;
    };

    window.addEventListener("keydown", onKeyDown);
    // WHY: in the capture phase, so a component that stops a key event cannot leave the key looking held.
    window.addEventListener("keydown", trackCtrl, true);
    window.addEventListener("keyup", trackCtrl, true);
    window.addEventListener("blur", releaseCtrl);
    window.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      unsubscribe();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keydown", trackCtrl, true);
      window.removeEventListener("keyup", trackCtrl, true);
      window.removeEventListener("blur", releaseCtrl);
      window.removeEventListener("wheel", onWheel);
    };
  }, []);
}
