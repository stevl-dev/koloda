import { act, fireEvent, screen } from "@testing-library/react-native";
import { AccessibilityInfo, BackHandler } from "react-native";
import { Button } from "../parts/button";
import { renderWithQueries } from "../test/cards";
import { useNotice, useQuestion } from "./question";
import { SheetHost } from "./sheet-host";

const onConfirm = jest.fn();

function Screen() {
  const ask = useQuestion();
  const notify = useNotice();
  return (
    <>
      <Button
        label="Ask"
        kind="grey"
        onPress={() =>
          ask({
            title: "Delete this deck?",
            message: "This cannot be undone.",
            cancelLabel: "Cancel",
            confirmLabel: "Delete",
            onConfirm,
          })
        }
      />
      <Button label="Notify" kind="grey" onPress={() => notify("The cards were not deleted.")} />
    </>
  );
}

async function renderScreen(opener: string) {
  await renderWithQueries(
    <SheetHost>
      <Screen />
    </SheetHost>,
    {},
  );
  await fireEvent.press(screen.getByRole("button", { name: opener }));
}

// The sheet reads nothing of the event.
const BACK_PRESS = {} as never;

describe("Questions on Android", () => {
  beforeEach(() => onConfirm.mockClear());
  afterEach(() => jest.restoreAllMocks());

  it("asks in a sheet and runs the action once, however often its button is pressed", async () => {
    await renderScreen("Ask");

    expect(screen.getByRole("header", { name: "Delete this deck?" })).toBeTruthy();
    expect(screen.getByText("This cannot be undone.")).toBeTruthy();
    const confirm = screen.getByRole("button", { name: "Delete" });
    await fireEvent.press(confirm);
    await fireEvent.press(confirm);

    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("does nothing on Cancel", async () => {
    await renderScreen("Ask");

    await fireEvent.press(screen.getByRole("button", { name: "Cancel" }));

    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("closes on Back, which then no longer reaches the sheet", async () => {
    const remove = jest.fn();
    const listen = jest.spyOn(BackHandler, "addEventListener").mockReturnValue({ remove });
    await renderScreen("Ask");

    let isTaken: boolean | null | undefined;
    await act(() => {
      isTaken = listen.mock.lastCall![1](BACK_PRESS);
    });

    expect(isTaken).toBe(true);
    expect(onConfirm).not.toHaveBeenCalled();
    expect(remove).toHaveBeenCalled();
  });

  it("hides the screen behind an open sheet from a screen reader", async () => {
    await renderScreen("Ask");

    expect(screen.queryByRole("button", { name: "Ask" })).toBeNull();
    expect(screen.getByRole("button", { name: "Ask", includeHiddenElements: true })).toBeTruthy();
  });

  it.each([
    ["returns a screen reader to the button that asked", true, 1],
    ["leaves a button alone that went with its screen", false, 0],
  ])("%s", async (_case, isConnected, times) => {
    const isOpener = (control: object) => "isOpener" in control;
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent").mockImplementation(() => {});
    // WHY: React Native's Jest setup already mocks it, so its calls outlive a restore.
    focus.mockClear();
    await renderWithQueries(
      <SheetHost>
        <Screen />
      </SheetHost>,
      {},
    );
    await fireEvent.press(screen.getByRole("button", { name: "Ask" }), {
      currentTarget: { isOpener: true, isConnected },
    });

    await fireEvent.press(screen.getByRole("button", { name: "Delete" }));
    await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));

    expect(focus.mock.calls.filter(([control]) => isOpener(control))).toHaveLength(times);
  });

  it("shows a notice with one button that closes it", async () => {
    await renderScreen("Notify");

    expect(screen.getByRole("header", { name: "The cards were not deleted." })).toBeTruthy();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
  });
});
