import { Children, isValidElement } from "react";
import type { ReactNode } from "react";
import { Pressable, Text, View } from "react-native";

// Stand-ins for the `@expo/ui` controls the app uses, whose native views Jest does not have. Each draws its options
// as radios and calls the same callbacks the native control does, so a test picks an option by role and name.

type PickerProps = {
  selectedValue: string;
  onValueChange: (value: string) => void;
  enabled?: boolean;
  accessibilityLabel?: string;
  children?: ReactNode;
};

type PickerItemProps = { label: string; value: string };

type OptionsProps = {
  label?: string;
  options: readonly PickerItemProps[];
  selected: string | undefined;
  isDisabled: boolean;
  onSelect: (index: number) => void;
};

function Options({ label, options, selected, isDisabled, onSelect }: OptionsProps) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((option, index) => (
        <Pressable
          key={option.value}
          accessibilityRole="radio"
          accessibilityState={{ selected: option.value === selected, disabled: isDisabled }}
          disabled={isDisabled}
          onPress={() => onSelect(index)}
        >
          <Text>{option.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Host({ children }: { children?: ReactNode }) {
  return <View>{children}</View>;
}

function Picker({ selectedValue, onValueChange, enabled = true, accessibilityLabel, children }: PickerProps) {
  const options = Children.toArray(children).flatMap((child) =>
    isValidElement<PickerItemProps>(child) ? [child.props] : [],
  );
  return (
    <Options
      label={accessibilityLabel}
      options={options}
      selected={selectedValue}
      isDisabled={!enabled}
      onSelect={(index) => onValueChange(options[index]!.value)}
    />
  );
}
Picker.Item = (_props: PickerItemProps) => null;

type SegmentedControlProps = {
  values?: string[];
  selectedIndex?: number;
  enabled?: boolean;
  accessibilityLabel?: string;
  onChange?: (event: { nativeEvent: { selectedSegmentIndex: number; value: string } }) => void;
};

function SegmentedControl({
  values = [],
  selectedIndex,
  enabled = true,
  accessibilityLabel,
  onChange,
}: SegmentedControlProps) {
  return (
    <Options
      label={accessibilityLabel}
      options={values.map((value) => ({ value, label: value }))}
      selected={selectedIndex === undefined ? undefined : values[selectedIndex]}
      isDisabled={!enabled}
      onSelect={(index) => onChange?.({ nativeEvent: { selectedSegmentIndex: index, value: values[index]! } })}
    />
  );
}

// Icons are decoration, which a test does not look at.
function Icon() {
  return null;
}

export const expoUi = { Host, Icon, Picker };
export const segmentedControl = { __esModule: true, default: SegmentedControl, SegmentedControl };
