import { useEffect } from "react";

// WHY: a trackpad pinch arrives as many Ctrl+wheel events of a few pixels each, and a high-resolution wheel sends several
// per notch; a step for each would run through the whole range in one gesture. The value is an estimate: one notch of a
// plain wheel should pass it, and a pinch a few times.
const WHEEL_STEP_PX = 50;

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

    let wheelTravel = 0;

    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      // WHY: a sideways scroll (trackpad swipe, Shift with the wheel) has no vertical part; it must not zoom out.
      if (e.deltaY === 0) return;
      const hasTurned = Math.sign(e.deltaY) !== Math.sign(wheelTravel);
      wheelTravel = hasTurned ? e.deltaY : wheelTravel + e.deltaY;
      if (Math.abs(wheelTravel) < WHEEL_STEP_PX) return;
      if (wheelTravel < 0) {
        api.zoomIn();
      } else {
        api.zoomOut();
      }
      wheelTravel = 0;
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("wheel", onWheel, { passive: false });

    return () => {
      unsubscribe();
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("wheel", onWheel);
    };
  }, []);
}
