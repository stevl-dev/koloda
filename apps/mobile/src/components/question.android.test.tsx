import { act, fireEvent, screen } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { AccessibilityInfo, BackHandler } from "react-native";
import { Button } from "../parts/button";
import { renderWithQueries } from "../test/cards";
import { reanimated } from "../test/motion";
import { DeleteConversation } from "./delete-conversation";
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

const CONVERSATION_ID = "01900000-0000-7000-8000-000000000601";

function spyOnFocus() {
  const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent").mockImplementation(() => {});
  // WHY: React Native's Jest setup already mocks it, so its calls outlive a restore.
  return focus.mockClear();
}

// Asks with the `opener` button, answers with the `answer` one, and counts the returns of a screen reader to the first.
async function returnsToOpener(children: ReactNode, opener: string, answer: string, isConnected: boolean) {
  const focus = spyOnFocus();
  await renderWithQueries(<SheetHost>{children}</SheetHost>, {});
  await fireEvent.press(screen.getByRole("button", { name: opener }), {
    currentTarget: { isOpener: true, isConnected },
  });

  await fireEvent.press(screen.getByRole("button", { name: answer }));
  await act(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())));

  return focus.mock.calls.filter(([control]) => "isOpener" in control).length;
}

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

  it("moves a screen reader to the question once the sheet has slid in, and not before", async () => {
    const focus = spyOnFocus();
    let slideIn = (_isFinished: boolean) => {};
    jest.spyOn(reanimated, "withTiming").mockImplementation((value, _options, done) => {
      if (done) slideIn = done;
      return value;
    });
    await renderScreen("Ask");
    expect(focus).not.toHaveBeenCalled();

    await act(() => slideIn(true));

    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus.mock.lastCall![0]).toHaveProperty("props.accessibilityLabel", "Delete this deck?");
  });

  it.each([
    ["returns a screen reader to the button that asked", true, 1],
    ["leaves a button alone that went with its screen", false, 0],
  ])("%s", async (_case, isConnected, times) => {
    expect(await returnsToOpener(<Screen />, "Ask", "Delete", isConnected)).toBe(times);
  });

  // WHY: Delete in a conversation's header is not one of Android's parts, which remember a press themselves.
  it("returns a screen reader to Delete in a conversation's header", async () => {
    const header = <DeleteConversation conversationId={CONVERSATION_ID} hasTurns onDeleted={jest.fn()} />;

    expect(await returnsToOpener(header, "Delete", "Cancel", true)).toBe(1);
  });

  it("shows a notice with one button that closes it", async () => {
    await renderScreen("Notify");

    expect(screen.getByRole("header", { name: "The cards were not deleted." })).toBeTruthy();
    expect(screen.getAllByRole("button")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
  });
});
