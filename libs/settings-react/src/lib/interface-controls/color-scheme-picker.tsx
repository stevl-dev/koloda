import { SCHEMES } from "@koloda/app";
import type { Scheme } from "@koloda/app";
import { schemeAtom } from "@koloda/core-react";
import { MoonIcon, Select, SunIcon, SystemThemeIcon } from "@koloda/ui";
import type { SelectProps } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react";
import { useAtom } from "jotai";

const ITEMS = [
  { id: "light", Icon: SunIcon },
  { id: "dark", Icon: MoonIcon },
  { id: "system", Icon: SystemThemeIcon },
] as const;

export const COLOR_SCHEME_PICKER_LABEL = msg`color-scheme-picker.label`;

type ColorSchemePickerProps = Partial<SelectProps<(typeof ITEMS)[number]>>;

export function ColorSchemePicker(props: ColorSchemePickerProps) {
  const { _ } = useLingui();
  const [scheme, setScheme] = useAtom(schemeAtom);

  return (
    <Select
      popoverVariants={{ class: "min-w-48 w-[var(--trigger-width)]" }}
      aria-label={_(COLOR_SCHEME_PICKER_LABEL)}
      items={ITEMS}
      value={scheme}
      onChange={(key) => {
        if (key) setScheme(key.toString() as Scheme);
      }}
      {...props}
    >
      {({ id, Icon }) => (
        <Select.ListBoxItem id={id} textValue={_(SCHEMES[id])} key={id}>
          <span className="flex flex-row items-center gap-2">
            <Icon className="size-5" strokeWidth={1.75} aria-hidden="true" />
            <Trans id={SCHEMES[id].id} />
          </span>
        </Select.ListBoxItem>
      )}
    </Select>
  );
}
