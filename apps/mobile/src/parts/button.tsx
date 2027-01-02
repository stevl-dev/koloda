import { Pressable, StyleSheet, Text } from "react-native";
import { useAppColors } from "../colors";
import { usePartColors } from "../part-colors";
import { Icon } from "./icon";
import type { IconName } from "./icon";
import { rememberPress } from "./opener";

// "redText" is the destructive choice beside a main button; "red" confirms a question that destroys something.
export type ButtonKind = "main" | "grey" | "red" | "redText";

export type ButtonProps = {
  label: string;
  kind: ButtonKind;
  size?: "full" | "small" | "header";
  icon?: IconName;
  isDisabled?: boolean;
  onPress: () => void;
};

export function Button({ label, kind, size = "full", icon, isDisabled = false, onPress }: ButtonProps) {
  const { danger, muted } = useAppColors();
  const { buttons, highlight, shadow, popoverOn } = usePartColors();
  const colors = kind === "redText" ? null : buttons[kind];
  const labelColor = colors ? (isDisabled ? colors.offLabel : colors.label) : isDisabled ? muted : danger;

  const fill = (isPressed: boolean) => {
    if (!colors) return { borderColor: "transparent", backgroundColor: isPressed ? popoverOn : "transparent" };
    if (isDisabled) return { borderColor: colors.offEdge, backgroundColor: colors.off };
    if (isPressed) return { borderColor: colors.edge, backgroundColor: colors.bottom };
    return {
      borderColor: colors.edge,
      backgroundColor: colors.bottom,
      experimental_backgroundImage: `linear-gradient(to bottom, ${colors.top}, ${colors.bottom})`,
      boxShadow: `inset 0 1px 0 ${highlight}, 0 2px 4px ${shadow}`,
    };
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled }}
      disabled={isDisabled}
      hitSlop={size === "header" ? HEADER_SLOP : undefined}
      onPress={(event) => {
        rememberPress(event);
        onPress();
      }}
      style={({ pressed }) => [styles.button, styles[size], fill(pressed)]}
    >
      {icon && <Icon name={icon} size={22} color={labelColor} />}
      <Text style={[styles.label, { color: labelColor }]}>{label}</Text>
    </Pressable>
  );
}

// WHY: the button is 40 high in the header, and its tap area 48.
const HEADER_SLOP = { top: 4, bottom: 4 };

const styles = StyleSheet.create({
  button: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 2,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 4,
  },
  full: { minHeight: 56 },
  small: { minHeight: 48, alignSelf: "center" },
  header: { minHeight: 40, minWidth: 48 },
  label: { flexShrink: 1, fontSize: 16, lineHeight: 24, fontWeight: "600", textAlign: "center" },
});
