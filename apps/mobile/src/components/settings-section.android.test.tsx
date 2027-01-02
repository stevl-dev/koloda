import { fireEvent, screen } from "@testing-library/react-native";
import { renderWithQueries } from "../test/cards";
import { SettingsCheckRow, SettingsLinkRow, SettingsSwitchRow } from "./settings-section";

describe("The rows of a settings section on Android", () => {
  it("turns a switch from anywhere on its row", async () => {
    const onChange = jest.fn();
    await renderWithQueries(<SettingsSwitchRow label="Accepts images" value={false} onChange={onChange} />, {});

    await fireEvent.press(screen.getByText("Accepts images"));

    expect(onChange).toHaveBeenCalledWith(true);
    expect(screen.getByRole("switch", { name: "Accepts images", checked: false })).toBeTruthy();
  });

  it.each(["checkbox", "radio"] as const)("says whether a %s row is checked", async (role) => {
    await renderWithQueries(
      <>
        <SettingsCheckRow role={role} label="First" isChecked onPress={jest.fn()} />
        <SettingsCheckRow role={role} label="Second" isChecked={false} onPress={jest.fn()} />
      </>,
      {},
    );

    expect(screen.getByRole(role, { name: "First", checked: true })).toBeTruthy();
    expect(screen.getByRole(role, { name: "Second", checked: false })).toBeTruthy();
  });

  it("names a row that acts in place as a button, and one that opens a screen as a link", async () => {
    await renderWithQueries(
      <>
        <SettingsLinkRow label="Sync now" isAction onPress={jest.fn()} />
        <SettingsLinkRow label="Models" detail="2 selected" onPress={jest.fn()} />
      </>,
      {},
    );

    expect(screen.getByRole("button", { name: "Sync now" })).toBeTruthy();
    expect(screen.getByRole("link", { name: /Models/ })).toBeTruthy();
  });
});
