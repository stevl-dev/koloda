import { DARK_THEMES, LIGHT_THEMES } from "@koloda/app";
import { Select } from "@koloda/ui";
import type { SelectProps } from "@koloda/ui";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useAtomValue } from "jotai";
import type { ReactNode } from "react";
import { INTERFACE_SETTING_ATOMS } from "./interface-setting-atoms";
import type { InterfaceValues } from "./interface-setting-atoms";
import { useInterfaceSettingWrite } from "./use-interface-setting-write";

type ThemeField = "lightTheme" | "darkTheme";

type ColorThemePickerProps<F extends ThemeField> = Partial<SelectProps<{ id: string }>> & {
  themes: Record<string, string>;
  field: F;
  label: ReactNode;
  ariaLabel: MessageDescriptor;
};

function ColorThemePicker<F extends ThemeField>({
  themes,
  field,
  label,
  ariaLabel,
  ...props
}: ColorThemePickerProps<F>) {
  const { _ } = useLingui();
  const value = useAtomValue(INTERFACE_SETTING_ATOMS[field]);
  const write = useInterfaceSettingWrite();
  const items = Object.entries(themes).map(([id, name]) => ({ id, name }));

  return (
    <Select
      popoverVariants={{ class: "min-w-48 w-[var(--trigger-width)]" }}
      label={label}
      aria-label={!label ? _(ariaLabel) : undefined}
      items={items}
      value={value}
      onChange={(key) => {
        if (key) write(field, key.toString() as InterfaceValues[F]);
      }}
      {...props}
    >
      {items.map(({ id, name }) => (
        <Select.ListBoxItem id={id} textValue={name} key={id}>
          {name}
        </Select.ListBoxItem>
      ))}
    </Select>
  );
}

type ThemePickerProps = Partial<SelectProps<{ id: string }>>;

export function LightThemePicker(props: ThemePickerProps) {
  const { _ } = useLingui();

  return (
    <ColorThemePicker
      themes={LIGHT_THEMES}
      field="lightTheme"
      label={_(msg`settings.interface.light-theme`)}
      ariaLabel={msg`light-theme-picker.label`}
      {...props}
    />
  );
}

export function DarkThemePicker(props: ThemePickerProps) {
  const { _ } = useLingui();

  return (
    <ColorThemePicker
      themes={DARK_THEMES}
      field="darkTheme"
      label={_(msg`settings.interface.dark-theme`)}
      ariaLabel={msg`dark-theme-picker.label`}
      {...props}
    />
  );
}
