import { DARK_THEMES, LIGHT_THEMES } from "@koloda/app";
import type { DarkTheme, LightTheme } from "@koloda/app";
import { useInterfaceSettingWrite } from "@koloda/settings-react";
import { Select } from "@koloda/ui";
import { useAtomValue } from "jotai";
import { activeThemeAtom } from "../app/theme";

const sections = [
  { id: "light", title: "Light", themes: LIGHT_THEMES },
  { id: "dark", title: "Dark", themes: DARK_THEMES },
];

export function ThemeSelect() {
  const theme = useAtomValue(activeThemeAtom);
  const write = useInterfaceSettingWrite();

  return (
    <Select
      aria-label="Theme"
      buttonVariants={{ style: "ghost", size: "small" }}
      popoverVariants={{ class: "min-w-48 w-[var(--trigger-width)]" }}
      value={theme}
      onChange={(key) => {
        if (!key) return;
        const id = key.toString();
        const isDark = id in DARK_THEMES;
        // WHY: picking a theme also picks its side, so the app shows the theme that was picked.
        write("scheme", isDark ? "dark" : "light");
        if (isDark) write("darkTheme", id as DarkTheme);
        else write("lightTheme", id as LightTheme);
      }}
    >
      {sections.map(({ id, title, themes }) => (
        <Select.ListBoxSection id={id} key={id}>
          <Select.Header>{title}</Select.Header>
          {Object.entries(themes).map(([themeId, name]) => (
            <Select.ListBoxItem id={themeId} textValue={name} key={themeId}>
              {name}
            </Select.ListBoxItem>
          ))}
        </Select.ListBoxSection>
      ))}
    </Select>
  );
}
