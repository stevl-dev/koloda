import type { TypedAnswerSettings } from "@koloda/app";
import { diffTypedAnswer } from "@koloda/srs";
import type { TypedAnswerSegment } from "@koloda/srs";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import type { TextStyle } from "react-native";
import { useAppColors } from "../colors";
import type { AppColors } from "../colors";

export type TypedAnswerProps = {
  fieldTitle: string;
  value: string;
  userValue: string;
  options: TypedAnswerSettings;
  isSubmitted: boolean;
  isFirstInput: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
};

export function TypedAnswer({
  fieldTitle,
  value,
  userValue,
  options,
  isSubmitted,
  isFirstInput,
  onChange,
  onSubmit,
}: TypedAnswerProps) {
  const { _ } = useLingui();
  const colors = useAppColors();

  if (isSubmitted) {
    const { isMatch, segments } = diffTypedAnswer(userValue, value, options);
    const isMarked = !isMatch && options.diff !== "off";
    const empty = (
      <Text style={[styles.text, styles.empty, { color: colors.muted }]}>
        {_(msg`mobile.lesson.typed-answer.empty`)}
      </Text>
    );
    const color = isMatch ? colors.success : isMarked ? colors.text : colors.danger;
    return (
      <View style={styles.answer}>
        {userValue.trim() ? (
          <Text style={[styles.text, { color }]}>
            {isMarked
              ? segments.map((segment, index) => (
                  <Text key={index} style={segmentStyle(segment, colors)}>
                    {segment.text}
                  </Text>
                ))
              : userValue.trim()}
          </Text>
        ) : (
          empty
        )}
        {!isMatch && (value.trim() ? <Text style={[styles.text, { color: colors.text }]}>{value}</Text> : empty)}
      </View>
    );
  }

  return (
    <TextInput
      accessibilityLabel={fieldTitle}
      placeholder={fieldTitle}
      placeholderTextColor={colors.muted}
      value={userValue}
      onChangeText={onChange}
      autoFocus={isFirstInput}
      autoCapitalize="none"
      autoCorrect={false}
      returnKeyType="done"
      onSubmitEditing={onSubmit}
      style={[styles.input, styles.text, { color: colors.text, borderColor: colors.border }]}
    />
  );
}

// WHY: Android draws no `textDecorationStyle`, so each mark differs by line or background, not by line style; the
// three kinds read apart without color (LESSON-SESSION.md §Field Operations). Every palette color is `#rrggbb`, so the
// appended `26` is a 15% alpha.
function segmentStyle({ kind }: TypedAnswerSegment, colors: AppColors): TextStyle | undefined {
  if (kind === "same") return undefined;
  if (kind === "wrong") return { color: colors.danger, textDecorationLine: "underline" };
  if (kind === "extra") return { color: colors.danger, textDecorationLine: "line-through" };
  return { color: colors.danger, backgroundColor: `${colors.danger}26` };
}

const styles = StyleSheet.create({
  answer: { gap: 8 },
  empty: { fontStyle: "italic" },
  text: { fontSize: 17 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
});
