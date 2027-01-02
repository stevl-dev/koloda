import { fireEvent, screen } from "@testing-library/react-native";
import { router } from "expo-router";
import { renderRouter } from "expo-router/testing-library";
import { act } from "react";
import type { ReactNode } from "react";
import { Text } from "react-native";
import DecksLayout from "./app/(tabs)/decks/_layout";
import TabsLayout from "./app/(tabs)/_layout";
import { SheetHost } from "./components/sheet-host";
import { queryProviders } from "./test/cards";

const mockIndicator: { value: string | null } = { value: null };
jest.mock("./components/use-sync-indicator", () => ({ useSyncIndicator: () => mockIndicator.value }));

type WrapperProps = {
  children: ReactNode;
};

async function renderTabs() {
  const { Providers } = queryProviders({});
  function Wrapper({ children }: WrapperProps) {
    return (
      <Providers>
        <SheetHost>{children}</SheetHost>
      </Providers>
    );
  }
  return renderRouter(
    {
      "(tabs)/_layout": TabsLayout,
      "(tabs)/index": () => <Text>Lessons screen</Text>,
      "(tabs)/decks/_layout": DecksLayout,
      "(tabs)/decks/index": () => <Text>Decks screen</Text>,
      "(tabs)/decks/inner": () => <Text>Inner screen</Text>,
      "(tabs)/assistant": () => <Text>Assistant screen</Text>,
      "(tabs)/settings": () => <Text>Settings screen</Text>,
      "(tabs)/more": () => <Text>More screen</Text>,
    },
    { initialUrl: "/", wrapper: Wrapper },
  );
}

describe("The tab bar on Android", () => {
  beforeEach(() => (mockIndicator.value = null));

  it("names every tab and says which one is selected", async () => {
    await renderTabs();

    expect(screen.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel)).toEqual([
      "Lessons",
      "Decks",
      "Assistant",
      "Settings",
      "More",
    ]);
    expect(screen.getByRole("tab", { selected: true, name: "Lessons" })).toBeTruthy();

    await fireEvent.press(screen.getByRole("tab", { name: "Decks" }));
    expect(screen.getByText("Decks screen")).toBeTruthy();
    expect(screen.getByRole("tab", { selected: true, name: "Decks" })).toBeTruthy();
  });

  it("keeps a tab's stack, and returns to its first screen on a tap while it is active", async () => {
    const { getPathname } = await renderTabs();
    await fireEvent.press(screen.getByRole("tab", { name: "Decks" }));
    await act(async () => router.push("/decks/inner"));
    expect(getPathname()).toBe("/decks/inner");

    await fireEvent.press(screen.getByRole("tab", { name: "More" }));
    await fireEvent.press(screen.getByRole("tab", { name: "Decks" }));
    expect(getPathname()).toBe("/decks/inner");

    await fireEvent.press(screen.getByRole("tab", { name: "Decks" }));
    expect(await screen.findByText("Decks screen")).toBeTruthy();
    expect(getPathname()).toBe("/decks");
  });

  it("returns to a tab's first screen from one that a link opened before the tab was ever shown", async () => {
    const { getPathname } = await renderTabs();
    await act(async () => router.push("/decks/inner"));
    expect(getPathname()).toBe("/decks/inner");

    await fireEvent.press(screen.getByRole("tab", { name: "Decks" }));
    expect(await screen.findByText("Decks screen")).toBeTruthy();
    expect(getPathname()).toBe("/decks");
  });

  it("says that sync needs attention on the Settings tab", async () => {
    mockIndicator.value = "attention";
    await renderTabs();

    expect(screen.getByRole("tab", { name: "Settings, Needs attention" })).toBeTruthy();
  });

  it("shows a tab's name large only while the tab is held", async () => {
    await renderTabs();
    const names = () => screen.queryAllByText("More", { includeHiddenElements: true }).length;
    const before = names();

    await fireEvent(screen.getByRole("tab", { name: "More" }), "longPress");
    expect(names()).toBe(before + 1);
    await fireEvent(screen.getByRole("tab", { name: "More" }), "pressOut");
    expect(names()).toBe(before);
  });
});
