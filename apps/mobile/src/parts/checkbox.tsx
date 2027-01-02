import { StyleSheet, View } from "react-native";
import { usePartColors } from "../part-colors";
import { Icon } from "./icon";

export type CheckboxProps = {
  isChecked: boolean;
  isDisabled?: boolean;
};

/** The box alone: the row that holds it takes the tap and the checkbox role. */
export function Checkbox({ isChecked, isDisabled = false }: CheckboxProps) {
  const { check, checkEdge, checkMark, switchOffEdge } = usePartColors();

  return (
    <View
      style={[
        styles.box,
        { borderColor: isChecked ? checkEdge : switchOffEdge, backgroundColor: isChecked ? check : "transparent" },
        isDisabled && styles.disabled,
      ]}
    >
      {isChecked && <Icon name="part_check" size={18} color={checkMark} />}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { width: 24, height: 24, alignItems: "center", justifyContent: "center", borderWidth: 2, borderRadius: 7 },
  disabled: { opacity: 0.5 },
});
