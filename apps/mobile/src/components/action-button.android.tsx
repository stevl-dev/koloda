import { StyleSheet, View } from "react-native";
import { Button } from "../parts/button";
import type { ActionButtonProps } from "./action-button";

export function ActionButton({ label, isDisabled, isDanger = false, onPress }: ActionButtonProps) {
  return (
    <View style={styles.place}>
      <Button label={label} kind={isDanger ? "redText" : "grey"} isDisabled={isDisabled} onPress={onPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  place: { flexGrow: 1, flexShrink: 1 },
});
