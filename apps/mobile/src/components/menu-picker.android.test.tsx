import { fireEvent, screen } from "@testing-library/react-native";
import { renderWithQueries } from "../test/cards";
import { MenuPicker } from "./menu-picker";
import { SegmentedChoice } from "./segmented-choice";
import { SheetHost } from "./sheet-host";

function choices(count: number) {
  return Array.from({ length: count }, (_, index) => ({ value: `${index}`, label: `Choice ${index}` }));
}

describe("MenuPicker on Android", () => {
  it.each([
    ["a popover", 5],
    ["a sheet", 6],
  ])("opens in %s, marks the chosen value, and reports another one", async (_place, count) => {
    const onChange = jest.fn();
    await renderWithQueries(
      <SheetHost>
        <MenuPicker label="Theme" choices={choices(count)} value="1" onChange={onChange} />
      </SheetHost>,
      {},
    );
    const select = screen.getByRole("combobox", { name: "Theme" });
    expect(select.props.accessibilityValue).toEqual({ text: "Choice 1" });

    await fireEvent.press(select);
    expect(screen.getAllByRole("radio")).toHaveLength(count);
    expect(screen.getByRole("radio", { checked: true, name: "Choice 1" })).toBeTruthy();
    // WHY: only a sheet has the label as its title; a popover stays beside the field that shows it.
    expect(screen.queryAllByRole("header", { name: "Theme" })).toHaveLength(count > 5 ? 1 : 0);
    await fireEvent.press(screen.getByRole("radio", { name: "Choice 2" }));

    expect(onChange).toHaveBeenCalledWith("2");
  });

  it("reports nothing when the chosen value is pressed again", async () => {
    const onChange = jest.fn();
    await renderWithQueries(
      <SheetHost>
        <MenuPicker label="Theme" choices={choices(3)} value="1" onChange={onChange} />
      </SheetHost>,
      {},
    );

    await fireEvent.press(screen.getByRole("combobox"));
    await fireEvent.press(screen.getByRole("radio", { name: "Choice 1" }));

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole("radio")).toBeNull();
  });
});

describe("SegmentedChoice on Android", () => {
  it("becomes a select once a label needs a second line", async () => {
    const onChange = jest.fn();
    await renderWithQueries(
      <SheetHost>
        <SegmentedChoice label="Motion" choices={choices(3)} value="0" onChange={onChange} />
      </SheetHost>,
      {},
    );
    await fireEvent.press(screen.getByRole("radio", { name: "Choice 2" }));
    expect(onChange).toHaveBeenCalledWith("2");

    await fireEvent(screen.getByText("Choice 1"), "textLayout", { nativeEvent: { lines: [{}, {}] } });

    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.getByRole("combobox", { name: "Motion" })).toBeTruthy();
  });
});
