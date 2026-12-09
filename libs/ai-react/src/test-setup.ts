import { cleanup, configure } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// WHY: `waitFor` and `findBy*` give up after 1 s by default, which a busy CI runner can pass on a correct test.
configure({ asyncUtilTimeout: process.env.CI ? 10_000 : 1_000 });

global.ResizeObserver ??= class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// WORKAROUND: jsdom has no layout, so `Range` lacks `getBoundingClientRect`; the composer's mention list
// is placed from one through the `Popover`'s `getTargetRect`.
Range.prototype.getBoundingClientRect ??= () => new DOMRect();

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
