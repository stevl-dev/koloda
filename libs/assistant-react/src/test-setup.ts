import { cleanup, configure } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// WHY: `waitFor` and `findBy*` give up after 1 s by default, which a busy CI runner can pass on a correct test.
configure({ asyncUtilTimeout: process.env.CI ? 10_000 : 1_000 });

// WHY: NumberFlow's custom element crashes in jsdom on re-render; the slider's
// animated digits are not under test. A file-level mock does not apply once a
// sibling has imported @koloda/ui, which loads the real module through the slider.
vi.mock("@number-flow/react", async () => {
  const { createElement } = await import("react");
  return {
    default: (props: { value?: unknown }) => createElement("span", null, String(props.value)),
  };
});

// WHY: No test here renders a real catalog. A file-level mock does not apply once a
// sibling has imported a module that binds the real useLingui, e.g. a pure-helper
// test importing the component file that defines the helper.
vi.mock("@lingui/react", () => ({
  useLingui: () => ({
    _: (message: { toString(): string }) => message.toString(),
  }),
}));

// Mock ResizeObserver for @dnd-kit/dom (required by ToggleGroup)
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
