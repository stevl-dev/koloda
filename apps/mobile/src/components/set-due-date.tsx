import { DEFAULT_DAY_STARTS_AT, formatAppError } from "@koloda/app";
import { useWriteMutation } from "@koloda/core-react";
import { parseDueDays, spreadDueDates } from "@koloda/srs";
import type { Card } from "@koloda/srs";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Platform, StyleSheet, Text, TextInput, View } from "react-native";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { ActionButton } from "./action-button";

// WHY: a range needs a hyphen, which iOS's number pad lacks and Android's numeric keyboard has.
const DAYS_KEYBOARD = Platform.OS === "ios" ? "numbers-and-punctuation" : "numeric";

export type SetDueDateProps = {
  // INVARIANT: graded cards only (CARDS.md §Setting a Due Date).
  ids: Card["id"][];
  message?: string;
  onSuccess?: () => void;
};

/** A button that opens the days form in its place. */
export function SetDueDate({ ids, message, onSuccess }: SetDueDateProps) {
  const { _ } = useLingui();
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);

  if (!isOpen) {
    return (
      <View style={styles.actions}>
        <ActionButton
          label={_(msg`mobile.due-date.open`)}
          isDisabled={ids.length === 0}
          onPress={() => setIsOpen(true)}
        />
      </View>
    );
  }

  const handleSuccess = () => {
    close();
    onSuccess?.();
  };
  return <DueDateForm ids={ids} message={message} onSuccess={handleSuccess} onCancel={close} />;
}

type DueDateFormProps = SetDueDateProps & {
  onSuccess: () => void;
  onCancel: () => void;
};

function DueDateForm({ ids, message, onSuccess, onCancel }: DueDateFormProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { getSettingsQuery, setCardsDueDateMutation } = useMobileQueries();
  const settings = useQuery(getSettingsQuery("learning"));
  const { mutate, error, isPending } = useWriteMutation(setCardsDueDateMutation(), ["cards", "reviews"]);
  const [text, setText] = useState("");
  const days = parseDueDays(text);
  const canApply = days !== null && ids.length > 0 && settings.isSuccess && !isPending;
  const shownError = error ?? settings.error;

  const apply = () => {
    if (!canApply) return;
    const dayStartsAt = settings.data?.content.dayStartsAt ?? DEFAULT_DAY_STARTS_AT;
    mutate(spreadDueDates({ ids, days, dayStartsAt, now: new Date() }), { onSuccess });
  };

  return (
    <View style={styles.form}>
      {message && <Text style={{ color: colors.text }}>{message}</Text>}
      <Text style={{ color: colors.muted }}>{_(msg`mobile.due-date.hint`)}</Text>
      <TextInput
        value={text}
        onChangeText={setText}
        onSubmitEditing={apply}
        autoFocus
        keyboardType={DAYS_KEYBOARD}
        placeholder="3-10"
        placeholderTextColor={colors.muted}
        accessibilityLabel={_(msg`mobile.due-date.days`)}
        style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
      />
      <View style={styles.actions}>
        <ActionButton label={_(msg`mobile.due-date.confirm`)} isDisabled={!canApply} onPress={apply} />
        <ActionButton label={_(msg`mobile.due-date.cancel`)} onPress={onCancel} />
      </View>
      {shownError && (
        <Text accessibilityRole="alert" style={{ color: colors.danger }}>
          {formatAppError(shownError, _).message}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: 8 },
  input: { minHeight: 44, paddingHorizontal: 12, borderWidth: 1, borderRadius: 10, fontSize: 16 },
  actions: { flexDirection: "row", gap: 12 },
});
