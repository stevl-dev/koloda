import { useState } from "react";
import { Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useAppColors } from "../colors";
import { usePartColors } from "../part-colors";
import { Select } from "./select";
import type { Choice } from "./select";

export type ToggleProps = {
  label: string;
  choices: readonly Choice[];
  value: string;
  isDisabled?: boolean;
  onChange: (value: string) => void;
};

/** Two or three choices side by side, or a select where their words do not fit one line. */
export function Toggle(props: ToggleProps) {
  const { width, fontScale } = useWindowDimensions();
  const words = props.choices.map(({ label }) => label).join("\n");
  // WHY: the key starts the measuring over when the words or the room for them change.
  return <FittedToggle key={`${width} ${fontScale} ${words}`} {...props} />;
}

function FittedToggle({ label, choices, value, isDisabled = false, onChange }: ToggleProps) {
  const { muted, text } = useAppColors();
  const { shadow, toggleOn, toggleOnEdge, toggleOnTop, toggleTrack } = usePartColors();
  const [isTooNarrow, setIsTooNarrow] = useState(false);

  if (isTooNarrow) {
    return <Select label={label} choices={choices} value={value} isDisabled={isDisabled} onChange={onChange} />;
  }
  return (
    <View
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      style={[styles.track, { backgroundColor: toggleTrack }]}
    >
      {choices.map((choice) => {
        const isChosen = choice.value === value;
        return (
          <Pressable
            key={choice.value}
            accessibilityRole="radio"
            accessibilityState={{ checked: isChosen, disabled: isDisabled }}
            disabled={isDisabled}
            onPress={() => {
              if (!isChosen) onChange(choice.value);
            }}
            style={({ pressed }) => [
              styles.choice,
              isChosen && {
                borderColor: toggleOnEdge,
                backgroundColor: toggleOn,
                experimental_backgroundImage: `linear-gradient(to bottom, ${toggleOnTop}, ${toggleOn})`,
                boxShadow: `0 2px 4px ${shadow}`,
              },
              pressed && !isChosen && { backgroundColor: toggleOn },
            ]}
          >
            <Text
              onTextLayout={({ nativeEvent }) => {
                if (nativeEvent.lines.length > 1) setIsTooNarrow(true);
              }}
              style={[styles.label, { color: isChosen && !isDisabled ? text : muted }]}
            >
              {choice.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: "row", minHeight: 48, borderRadius: 12 },
  choice: {
    flex: 1,
    minHeight: 48,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
    borderWidth: 2,
    borderColor: "transparent",
    borderRadius: 12,
  },
  label: { fontSize: 16, lineHeight: 24, fontWeight: "600", textAlign: "center" },
});
