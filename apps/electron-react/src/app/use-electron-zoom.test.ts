// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useElectronZoom } from "./use-electron-zoom";

function stubZoomApi() {
  const api = {
    zoomIn: vi.fn(),
    zoomOut: vi.fn(),
    zoomReset: vi.fn(),
    getZoomFactor: vi.fn(() => 1),
    getZoomLevel: vi.fn(() => 0),
    setZoomLevel: vi.fn(),
    onZoomFactorChanged: vi.fn((_callback: () => void) => () => {}),
  };
  (window as unknown as { electronAPI: typeof api }).electronAPI = api;
  return api;
}

type WheelInit = WheelEventInit & { wheelDeltaY?: number };

// `wheelDeltaY` is Chromium's own, so jsdom's event does not take it
function turnWheel({ wheelDeltaY = 0, ...init }: WheelInit) {
  const event = new WheelEvent("wheel", { cancelable: true, ...init });
  window.dispatchEvent(Object.assign(event, { wheelDeltaY }));
}

function pressCtrl() {
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Control", ctrlKey: true }));
}

function steps(api: ReturnType<typeof stubZoomApi>) {
  return { in: api.zoomIn.mock.calls.length, out: api.zoomOut.mock.calls.length };
}

// Chromium gives each event of a pinch a whole notch of `wheelDeltaY`
const pinch = (deltaY: number): WheelInit => ({ ctrlKey: true, deltaY, wheelDeltaY: deltaY < 0 ? 120 : -120 });

afterEach(() => {
  delete (window as unknown as { electronAPI?: unknown }).electronAPI;
  localStorage.clear();
});

describe("useElectronZoom", () => {
  it.each([
    ["travel just short of a step keeps the zoom", [-25, -24], { in: 0, out: 0 }],
    ["each step of travel zooms once", Array<number>(25).fill(-5), { in: 2, out: 0 }],
    ["a turn back starts from nothing", [-40, 50], { in: 0, out: 1 }],
  ])("in a pinch, %s", (_name, deltas, expected) => {
    const api = stubZoomApi();
    const { unmount } = renderHook(() => useElectronZoom());

    for (const deltaY of deltas) turnWheel(pinch(deltaY));

    expect(steps(api)).toEqual(expected);
    unmount();
  });

  describe.each(["ctrlKey", "metaKey"] as const)("with %s held", (key) => {
    it.each([
      ["a slow notch up on macOS zooms in once", 1, [[-4, 120]], { in: 1, out: 0 }],
      ["a notch down on Windows zooms out once", 1, [[100, -120]], { in: 0, out: 1 }],
      ["a notch on a zoomed page zooms once", 1.728, [[-58, 69]], { in: 1, out: 0 }],
      ["part of a high-resolution notch keeps the zoom", 1, Array(7).fill([-15, 15]), { in: 0, out: 0 }],
      ["two high-resolution notches zoom twice", 1, Array(16).fill([-15, 15]), { in: 2, out: 0 }],
      ["a turn back starts from nothing", 1, [...Array(7).fill([-15, 15]), [120, -120]], { in: 0, out: 1 }],
    ] as [string, number, [number, number][], object][])("%s", (_name, zoomFactor, events, expected) => {
      const api = stubZoomApi();
      api.getZoomFactor.mockReturnValue(zoomFactor);
      const { unmount } = renderHook(() => useElectronZoom());
      if (key === "ctrlKey") pressCtrl();

      for (const [deltaY, wheelDeltaY] of events) turnWheel({ [key]: true, deltaY, wheelDeltaY });

      expect(steps(api)).toEqual(expected);
      unmount();
    });
  });

  // WHY: a key that still looked held would give a pinch a step for each of its events.
  it.each([
    ["Ctrl is released", () => window.dispatchEvent(new KeyboardEvent("keyup", { key: "Control" }))],
    ["the window loses focus with Ctrl held", () => window.dispatchEvent(new Event("blur"))],
  ])("takes a pinch as a pinch after %s", (_name, release) => {
    const api = stubZoomApi();
    const { unmount } = renderHook(() => useElectronZoom());
    pressCtrl();
    release();

    for (let i = 0; i < 5; i++) turnWheel(pinch(-5));

    expect(steps(api)).toEqual({ in: 0, out: 0 });
    unmount();
  });

  it("with Ctrl, a sideways scroll keeps the zoom", () => {
    const api = stubZoomApi();
    const { unmount } = renderHook(() => useElectronZoom());

    turnWheel({ ctrlKey: true, deltaX: 120 });

    expect(steps(api)).toEqual({ in: 0, out: 0 });
    unmount();
  });

  it.each([
    ["a stored level is applied", "1.5", [[1.5]]],
    ["no stored level keeps the default", null, []],
    ["a stored level that is not a number keeps the default", "abc", []],
  ] as const)("at mount, %s", (_name, stored, expected) => {
    if (stored !== null) localStorage.setItem("zoom-level", stored);
    const api = stubZoomApi();
    const { unmount } = renderHook(() => useElectronZoom());

    expect(api.setZoomLevel.mock.calls).toEqual(expected);
    unmount();
  });

  it("remembers the level after each zoom change", () => {
    const api = stubZoomApi();
    api.getZoomLevel.mockReturnValue(2);
    const { unmount } = renderHook(() => useElectronZoom());

    api.onZoomFactorChanged.mock.calls[0][0]();

    expect(localStorage.getItem("zoom-level")).toBe("2");
    unmount();
  });

  it.each([
    ["Ctrl with = zooms in", { key: "=", ctrlKey: true }, "in"],
    ["Ctrl with + zooms in", { key: "+", ctrlKey: true }, "in"],
    ["Ctrl with - zooms out", { key: "-", ctrlKey: true }, "out"],
    ["Ctrl with 0 resets", { key: "0", ctrlKey: true }, "reset"],
    ["Cmd with = zooms in", { key: "=", metaKey: true }, "in"],
    ["= alone keeps the zoom", { key: "=" }, "none"],
  ] as const)("from a focused text field, %s", (_name, init, expected) => {
    const api = stubZoomApi();
    const { unmount } = renderHook(() => useElectronZoom());
    const input = document.createElement("input");
    document.body.append(input);
    input.focus();

    input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }));

    expect({
      in: api.zoomIn.mock.calls.length,
      out: api.zoomOut.mock.calls.length,
      reset: api.zoomReset.mock.calls.length,
    }).toEqual({
      in: expected === "in" ? 1 : 0,
      out: expected === "out" ? 1 : 0,
      reset: expected === "reset" ? 1 : 0,
    });
    input.remove();
    unmount();
  });
});
