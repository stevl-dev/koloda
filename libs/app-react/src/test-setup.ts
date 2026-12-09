import { cleanup, configure } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// WHY: `waitFor` and `findBy*` give up after 1 s by default, which a busy CI runner can pass on a correct test.
configure({ asyncUtilTimeout: process.env.CI ? 10_000 : 1_000 });

// WORKAROUND: jsdom lacks ResizeObserver, which @dnd-kit/dom requires via ToggleGroup.
global.ResizeObserver ??= class ResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
};

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
