import { useEffect } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useAppColors } from "../colors";
import { usePartColors } from "../part-colors";
import { useReduceMotion } from "../reduce-motion";

// The track's inner width less the knob and the gap beside it.
const TRAVEL = 20;

export type SwitchProps = {
  isOn: boolean;
  isDisabled?: boolean;
};

/** The switch alone: the row that holds it takes the tap and the switch role. */
export function Switch({ isOn, isDisabled = false }: SwitchProps) {
  const { muted } = useAppColors();
  const { switchKnob, switchOff, switchOffEdge, switchOn, switchOnEdge } = usePartColors();
  const reduceMotion = useReduceMotion();
  const position = useSharedValue(isOn ? 1 : 0);

  useEffect(() => {
    position.value = withTiming(isOn ? 1 : 0, { duration: 150, reduceMotion });
  }, [isOn, position, reduceMotion]);
  const knobStyle = useAnimatedStyle(() => ({ transform: [{ translateX: position.value * TRAVEL }] }));

  return (
    <View
      style={[
        styles.track,
        { borderColor: isOn ? switchOnEdge : switchOffEdge, backgroundColor: isOn ? switchOn : switchOff },
        isDisabled && styles.disabled,
      ]}
    >
      <Animated.View style={[styles.knob, { backgroundColor: isOn ? switchKnob : muted }, knobStyle]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: { width: 48, height: 28, justifyContent: "center", paddingHorizontal: 2, borderWidth: 2, borderRadius: 14 },
  knob: { width: 20, height: 20, borderRadius: 10 },
  disabled: { opacity: 0.5 },
});
