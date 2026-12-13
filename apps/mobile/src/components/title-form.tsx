import { AppError, formatAppError } from "@koloda/app";
import type { ErrorCode } from "@koloda/app";
import { useWriteMutation } from "@koloda/core-react";
import type { DataKind } from "@koloda/core-react";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import type { UseMutationOptions } from "@tanstack/react-query";
import { useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HeaderButton } from "./header-button";
import { SettingsRow, SettingsSection } from "./settings-section";
import { useAppColors } from "../colors";

type Parsed<TData> =
  | { success: true; data: TData }
  | { success: false; error: { issues: readonly { path: readonly PropertyKey[]; message: string }[] } };

export type TitleFormProps<TData, TEntity> = {
  submitLabel: string;
  toData: (title: string) => TData;
  schema: { safeParse: (data: TData) => Parsed<TData> };
  mutation: UseMutationOptions<TEntity, AppError, TData, unknown>;
  kinds: readonly DataKind[];
  onDone: (entity: TEntity) => void;
};

export function TitleForm<TData, TEntity>({
  submitLabel,
  toData,
  schema,
  mutation,
  kinds,
  onDone,
}: TitleFormProps<TData, TEntity>) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const insets = useSafeAreaInsets();
  const { mutateAsync, isPending } = useWriteMutation(mutation, kinds);
  const [title, setTitle] = useState("");
  const [errors, setErrors] = useState<{ title?: string[]; form?: string[] }>({});
  const messageOf = (code: string) => formatAppError(new AppError(code as ErrorCode), _).message;

  const submit = async () => {
    const parsed = schema.safeParse(toData(title));
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] === "title" ? "title" : "form";
        next[key] = [...new Set([...(next[key] ?? []), messageOf(issue.message)])];
      }
      setErrors(next);
      return;
    }
    let entity: TEntity;
    try {
      entity = await mutateAsync(parsed.data);
    } catch (error) {
      setErrors({ form: [formatAppError(error, _).message] });
      return;
    }
    onDone(entity);
  };

  const messages = [...(errors.title ?? []), ...(errors.form ?? [])];

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: 16 + insets.bottom }]}
        keyboardShouldPersistTaps="handled"
      >
        <SettingsSection
          footer={
            messages.length > 0 &&
            messages.map((message) => (
              <Text key={message} accessibilityRole="alert" style={[styles.error, { color: colors.danger }]}>
                {message}
              </Text>
            ))
          }
        >
          <SettingsRow>
            <TextInput
              accessibilityLabel={_(msg`mobile.title-form.title`)}
              placeholder={_(msg`mobile.title-form.title`)}
              placeholderTextColor={colors.muted}
              autoFocus
              returnKeyType="done"
              value={title}
              onChangeText={setTitle}
              onSubmitEditing={() => void submit()}
              style={[styles.input, { color: colors.text }]}
            />
          </SettingsRow>
        </SettingsSection>
      </ScrollView>
      <HeaderButton label={submitLabel} isDisabled={isPending || title.trim() === ""} onPress={() => void submit()} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { padding: 16 },
  input: { flex: 1, minHeight: 32, fontSize: 17 },
  error: { fontSize: 13 },
});
