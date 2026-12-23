import { AppError, formatAppError } from "@koloda/app";
import type { ErrorCode } from "@koloda/app";
import { useTimestampFormatter, useWriteMutation } from "@koloda/core-react";
import {
  createTemplateLayout,
  DEFAULT_TEMPLATE_FIELD,
  TEMPLATE_FIELD_TYPES_MESSAGES,
  TEMPLATE_OPERATIONS_MESSAGES,
  translateLayoutTitle,
  updateTemplateSchema,
} from "@koloda/srs";
import type { Template, TemplateFieldType, TemplateLayout, TemplateOperation, UpdateTemplateValues } from "@koloda/srs";
import { TEMPLATE_SYNC_GROUPS } from "@koloda/srs-react/templates";
import { useRefreshPristineFields } from "@koloda/ui/form-state";
import { msg, plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useForm } from "@tanstack/react-form";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Host, Icon } from "@expo/ui";
import { Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAppColors } from "../colors";
import { useMobileQueries } from "../host/queries-context";
import { DeleteTemplate } from "./delete-template";
import { FormHeaderActions } from "./form-header-actions";
import { MenuPicker } from "./menu-picker";
import {
  SettingsLinkRow,
  SettingsRow,
  SettingsSection,
  SettingsSeparator,
  SettingsSwitchRow,
} from "./settings-section";
import { SortableList } from "./sortable-list";
import { useCloseAfterSave } from "./use-close-after-save";

// WHY: errors group by the part of the form they concern, so each shows under it; content errors split into fields
// and layout, and "form" holds the ones the save itself returned.
type ErrorsByPart = Partial<Record<"title" | "notes" | "fields" | "layouts" | "form", string[]>>;

export type TemplateEditorProps = {
  templateId: Template["id"];
  onClone: () => void;
  onDeleted: () => void;
};

export function TemplateEditor({ templateId, onClone, onDeleted }: TemplateEditorProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { getTemplateQuery } = useMobileQueries();
  const { data, error } = useQuery(getTemplateQuery(templateId));

  if (error) return <Text style={[styles.message, { color: colors.danger }]}>{_(msg`mobile.templates.error`)}</Text>;
  if (data === undefined) return null;
  if (data === null)
    return <Text style={[styles.message, { color: colors.text }]}>{_(msg`mobile.templates.missing`)}</Text>;
  return <TemplateEditorForm template={data} onClone={onClone} onDeleted={onDeleted} />;
}

type TemplateEditorFormProps = {
  template: Template;
  onClone: () => void;
  onDeleted: () => void;
};

function TemplateEditorForm({ template, onClone, onDeleted }: TemplateEditorFormProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const formatTimestamp = useTimestampFormatter();
  const insets = useSafeAreaInsets();
  const { updateTemplateMutation, newId } = useMobileQueries();
  // WHY: saving a locked template creates the cards its layouts now make (TEMPLATES.md §Locking).
  const { mutateAsync } = useWriteMutation(updateTemplateMutation(), ["templates", "cards"]);
  const [errors, setErrors] = useState<ErrorsByPart>({});
  // WHY: a delete leaves the screen while an edit may be unsaved; the leave guard is off for it.
  const { isClosing, closeAfterSave } = useCloseAfterSave(onDeleted);
  const messageOf = (code: string) => formatAppError(new AppError(code as ErrorCode), _).message;
  const values = useMemo<UpdateTemplateValues>(
    () => ({ title: template.title, notes: template.notes, content: template.content }),
    [template],
  );
  const isLocked = template.isLocked;
  const storedLayoutIds = template.content.layouts.map((layout) => layout.id);

  const form = useForm({
    defaultValues: values,
    onSubmit: async ({ formApi, value }) => {
      const parsed = updateTemplateSchema.safeParse(value);
      if (!parsed.success) {
        const next: ErrorsByPart = {};
        for (const issue of parsed.error.issues) {
          const key = String(issue.path[0] === "content" ? issue.path[1] : issue.path[0]) as keyof ErrorsByPart;
          next[key] = [...new Set([...(next[key] ?? []), messageOf(issue.message)])];
        }
        setErrors(next);
        return;
      }
      let saved: Template;
      try {
        saved = await mutateAsync({ id: template.id, values: parsed.data });
      } catch (error) {
        setErrors({ form: [formatAppError(error, _).message] });
        return;
      }
      setErrors({});
      // WHY: reset must receive the saved values; a bare reset() restores the values from before the save.
      formApi.reset({ title: saved.title, notes: saved.notes, content: saved.content });
    },
  });
  useRefreshPristineFields(form, values, TEMPLATE_SYNC_GROUPS);

  const errorText = (...keys: (keyof ErrorsByPart)[]) =>
    keys
      .flatMap((key) => errors[key] ?? [])
      .map((message) => (
        <Text key={message} accessibilityRole="alert" style={[styles.footer, { color: colors.danger }]}>
          {message}
        </Text>
      ));
  const errorFooter = (...keys: (keyof ErrorsByPart)[]) => {
    const messages = errorText(...keys);
    return messages.length > 0 && messages;
  };
  const fieldTypes = TEMPLATE_FIELD_TYPES_MESSAGES.map(({ id, value }) => ({ value: id, label: _(value) }));
  const operations = TEMPLATE_OPERATIONS_MESSAGES.map(({ id, value }) => ({ value: id, label: _(value) }));

  return (
    <View style={styles.screen}>
      {/* WHY: the screen is outside the tabs, so nothing else keeps its last row clear of the rounded corners and the
      home indicator. */}
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: 16 + insets.bottom }]}
        keyboardShouldPersistTaps="handled"
      >
        {errorText("form")}
        <SettingsSection footer={errorFooter("title", "notes")}>
          <SettingsRow label={_(msg`mobile.templates.template-title`)}>
            <form.Field name="title">
              {(field) => (
                <TextInput
                  accessibilityLabel={_(msg`mobile.templates.template-title`)}
                  value={field.state.value}
                  onChangeText={field.handleChange}
                  style={[styles.lineInput, { color: colors.text }]}
                />
              )}
            </form.Field>
          </SettingsRow>
          <form.Field name="notes">
            {(field) => (
              <TextInput
                accessibilityLabel={_(msg`mobile.templates.notes`)}
                multiline
                placeholder={_(msg`mobile.templates.notes`)}
                placeholderTextColor={colors.muted}
                value={field.state.value ?? ""}
                onChangeText={field.handleChange}
                style={[styles.multiline, { color: colors.text }]}
              />
            )}
          </form.Field>
        </SettingsSection>
        <View style={styles.block}>
          <Text style={[styles.blockTitle, { color: colors.muted }]}>{_(msg`mobile.templates.fields`)}</Text>
          <form.Field name="content.fields" mode="array">
            {(fieldsField) => (
              <View style={styles.cards}>
                <SortableList
                  items={fieldsField.state.value}
                  keyOf={(item) => item.id}
                  handleLabel={(_item, i) => {
                    const fieldNumber = i + 1;
                    return _(msg`mobile.templates.reorder-field ${fieldNumber}`);
                  }}
                  onMove={(from, to) => fieldsField.moveValue(from, to)}
                  renderItem={(item, i, handle) => {
                    const fieldNumber = i + 1;
                    const isRemovable = !isLocked && fieldsField.state.value.length > 1;
                    return (
                      // WHY: keyed by position. A row is keyed by its field and its form fields by index; a form
                      // field renamed in place reads its value under the old name until the form changes again, so a
                      // reset after a reorder showed another row's values. A new key mounts them under the new name.
                      <SettingsSection key={i}>
                        <SettingsRow>
                          <View style={styles.titleLine}>
                            {isRemovable && (
                              <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={_(msg`mobile.templates.remove-field ${fieldNumber}`)}
                                hitSlop={8}
                                onPress={() => {
                                  fieldsField.removeValue(i);
                                  form.setFieldValue(
                                    "content.layouts",
                                    form.state.values.content.layouts.map((layout) => ({
                                      ...layout,
                                      items: layout.items.filter((layoutItem) => layoutItem.field !== item.id),
                                    })),
                                  );
                                }}
                              >
                                {Platform.OS === "ios" ? (
                                  <Host matchContents>
                                    <Icon name="minus.circle.fill" size={22} color={colors.danger} />
                                  </Host>
                                ) : (
                                  <Text style={[styles.label, { color: colors.danger }]}>−</Text>
                                )}
                              </Pressable>
                            )}
                            <form.Field name={`content.fields[${i}].title`}>
                              {(field) => (
                                <TextInput
                                  accessibilityLabel={_(msg`mobile.templates.field-title ${fieldNumber}`)}
                                  placeholder={_(msg`mobile.templates.untitled-field`)}
                                  placeholderTextColor={colors.muted}
                                  value={field.state.value}
                                  onChangeText={field.handleChange}
                                  style={[styles.fieldTitle, { color: colors.text }]}
                                />
                              )}
                            </form.Field>
                          </View>
                          {handle}
                        </SettingsRow>
                        <SettingsRow label={_(msg`mobile.templates.type`)}>
                          <form.Field name={`content.fields[${i}].type`}>
                            {(field) => (
                              <MenuPicker
                                label={_(msg`mobile.templates.field-type ${fieldNumber}`)}
                                choices={fieldTypes}
                                value={field.state.value}
                                isDisabled={isLocked}
                                onChange={(type) => field.handleChange(type as TemplateFieldType)}
                              />
                            )}
                          </form.Field>
                        </SettingsRow>
                        <form.Field name={`content.fields[${i}].isRequired`}>
                          {(field) => (
                            <SettingsSwitchRow
                              label={_(msg`mobile.templates.required`)}
                              accessibilityLabel={_(msg`mobile.templates.field-required ${fieldNumber}`)}
                              value={field.state.value}
                              isDisabled={isLocked}
                              onChange={field.handleChange}
                            />
                          )}
                        </form.Field>
                      </SettingsSection>
                    );
                  }}
                />
                {!isLocked && (
                  <SettingsSection>
                    <SettingsLinkRow
                      label={_(msg`mobile.templates.add-field`)}
                      isAction
                      onPress={() => {
                        const id = newId();
                        fieldsField.pushValue({ ...DEFAULT_TEMPLATE_FIELD, id });
                        form.setFieldValue(
                          "content.layouts",
                          form.state.values.content.layouts.map((layout) => ({
                            ...layout,
                            items: [...layout.items, { field: id, operation: "display" as const }],
                          })),
                        );
                      }}
                    />
                  </SettingsSection>
                )}
              </View>
            )}
          </form.Field>
          <View style={styles.blockFooter}>
            {errorText("fields")}
            <Text style={[styles.footer, { color: colors.muted }]}>
              {isLocked ? _(msg`mobile.templates.locked`) : _(msg`mobile.templates.unlocked`)}
            </Text>
          </View>
        </View>
        <form.Field name="content.layouts" mode="array">
          {(layoutsField) => (
            <>
              {layoutsField.state.value.map((layout, layoutIndex) => {
                const layoutNumber = layoutIndex + 1;
                const count = layoutsField.state.value.length;
                // INVARIANT: a template keeps at least one layout, and a locked one keeps every stored layout, since
                // their cards hold review history (TEMPLATES.md §Locking). A layout not saved yet can always go.
                const isRemovable = count > 1 && !(isLocked && storedLayoutIds.includes(layout.id));
                const moveLabel = (direction: "up" | "down") =>
                  direction === "up"
                    ? _(msg`mobile.templates.move-layout-up ${layoutNumber}`)
                    : _(msg`mobile.templates.move-layout-down ${layoutNumber}`);
                return (
                  // WHY: keyed by position, as each field's card above.
                  <View style={styles.block} key={layoutIndex}>
                    <View style={[styles.layoutHeader]}>
                      <form.Field name={`content.layouts[${layoutIndex}].title`}>
                        {(field) => (
                          <TextInput
                            accessibilityLabel={_(msg`mobile.templates.layout-title ${layoutNumber}`)}
                            value={field.state.value}
                            onChangeText={field.handleChange}
                            style={[styles.layoutTitle, { color: colors.muted }]}
                          />
                        )}
                      </form.Field>
                      {(["up", "down"] as const).map((direction) => {
                        const target = direction === "up" ? layoutIndex - 1 : layoutIndex + 1;
                        const isDisabled = target < 0 || target >= count;
                        return (
                          <Pressable
                            key={direction}
                            accessibilityRole="button"
                            accessibilityLabel={moveLabel(direction)}
                            accessibilityState={{ disabled: isDisabled }}
                            disabled={isDisabled}
                            hitSlop={8}
                            onPress={() => layoutsField.moveValue(layoutIndex, target)}
                          >
                            <Text style={[styles.label, { color: isDisabled ? colors.muted : colors.link }]}>
                              {direction === "up" ? "↑" : "↓"}
                            </Text>
                          </Pressable>
                        );
                      })}
                      {isRemovable && (
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={_(msg`mobile.templates.remove-layout ${layoutNumber}`)}
                          hitSlop={8}
                          onPress={() => layoutsField.removeValue(layoutIndex)}
                        >
                          <Text style={[styles.label, { color: colors.danger }]}>−</Text>
                        </Pressable>
                      )}
                    </View>
                    <View style={[styles.group, { backgroundColor: colors.surface }]}>
                      <form.Subscribe selector={(state) => state.values.content.fields}>
                        {(fields) => (
                          <form.Field name={`content.layouts[${layoutIndex}].items`} mode="array">
                            {(layoutField) => (
                              <>
                                <SortableList
                                  items={layoutField.state.value}
                                  keyOf={(item) => item.field}
                                  gap={0}
                                  handleLabel={(_item, i) => {
                                    const rowNumber = i + 1;
                                    return _(msg`mobile.templates.reorder-layout-row ${layoutNumber} ${rowNumber}`);
                                  }}
                                  onMove={(from, to) => layoutField.moveValue(from, to)}
                                  renderItem={(item, i, handle) => {
                                    const rowNumber = i + 1;
                                    const fieldTitle =
                                      fields.find((field) => field.id === item.field)?.title ||
                                      _(msg`mobile.templates.untitled-field`);
                                    return (
                                      // WHY: keyed by position, as each field's card above. The separator moves with
                                      // its row.
                                      <View key={i} style={{ backgroundColor: colors.surface }}>
                                        {i > 0 && <SettingsSeparator />}
                                        <SettingsRow label={fieldTitle}>
                                          <View style={styles.trailing}>
                                            <form.Field name={`content.layouts[${layoutIndex}].items[${i}].operation`}>
                                              {(field) => (
                                                <MenuPicker
                                                  label={_(
                                                    msg`mobile.templates.layout-row ${layoutNumber} ${rowNumber} ${fieldTitle}`,
                                                  )}
                                                  choices={operations}
                                                  value={field.state.value}
                                                  onChange={(operation) =>
                                                    field.handleChange(operation as TemplateOperation)
                                                  }
                                                />
                                              )}
                                            </form.Field>
                                            {/* INVARIANT: every layout keeps at least one item (TEMPLATES.md
                                            §Relationships). */}
                                            {layoutField.state.value.length > 1 && (
                                              <Pressable
                                                accessibilityRole="button"
                                                accessibilityLabel={_(
                                                  msg`mobile.templates.remove-layout-row ${layoutNumber} ${rowNumber}`,
                                                )}
                                                hitSlop={8}
                                                onPress={() => layoutField.removeValue(i)}
                                              >
                                                <Text style={[styles.label, { color: colors.danger }]}>−</Text>
                                              </Pressable>
                                            )}
                                            {handle}
                                          </View>
                                        </SettingsRow>
                                      </View>
                                    );
                                  }}
                                />
                                {fields
                                  .filter((field) => !layoutField.state.value.some((item) => item.field === field.id))
                                  .map((field) => {
                                    const fieldTitle = field.title || _(msg`mobile.templates.untitled-field`);
                                    return (
                                      <View key={field.id}>
                                        <SettingsSeparator />
                                        <SettingsLinkRow
                                          label={_(msg`mobile.templates.add-layout-row ${fieldTitle}`)}
                                          isAction
                                          onPress={() =>
                                            layoutField.pushValue({ field: field.id, operation: "display" })
                                          }
                                        />
                                      </View>
                                    );
                                  })}
                              </>
                            )}
                          </form.Field>
                        )}
                      </form.Subscribe>
                    </View>
                  </View>
                );
              })}
              <View style={styles.block}>
                <SettingsSection>
                  <SettingsLinkRow
                    label={_(msg`mobile.templates.add-layout`)}
                    isAction
                    onPress={() =>
                      layoutsField.pushValue(
                        createTemplateLayout(
                          newId(),
                          translateLayoutTitle(_, layoutsField.state.value.length),
                          form.state.values.content.fields,
                        ),
                      )
                    }
                  />
                </SettingsSection>
                {errors.layouts && <View style={styles.blockFooter}>{errorText("layouts")}</View>}
                {isLocked && (
                  <form.Subscribe selector={(state) => state.values.content.layouts}>
                    {(layouts) => <NewCardsNotice templateId={template.id} layouts={layouts} />}
                  </form.Subscribe>
                )}
              </View>
            </>
          )}
        </form.Field>
        {/* WHY: the dates only inform, so they read as footnote text, not as rows in a group that look tappable. */}
        <View style={styles.dates}>
          <Text style={[styles.dateText, { color: colors.muted }]}>
            {_(msg`mobile.templates.created-at`)}: {formatTimestamp(template.createdAt, "datetime")}
          </Text>
          {template.updatedAt && (
            <Text style={[styles.dateText, { color: colors.muted }]}>
              {_(msg`mobile.templates.updated-at`)}: {formatTimestamp(template.updatedAt, "datetime")}
            </Text>
          )}
        </View>
        <SettingsSection>
          <SettingsLinkRow label={_(msg`mobile.templates.clone`)} onPress={onClone} />
        </SettingsSection>
        <DeleteTemplate template={template} onDeleted={closeAfterSave} />
      </ScrollView>
      <form.Subscribe selector={(state) => [state.isDirty, state.isSubmitting] as const}>
        {([isDirty, isSubmitting]) => (
          <FormHeaderActions
            saveLabel={_(msg`mobile.templates.save`)}
            isDirty={isDirty && !isClosing}
            isSubmitting={isSubmitting}
            onSave={() => void form.handleSubmit()}
          />
        )}
      </form.Subscribe>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  message: { padding: 16 },
  content: { padding: 16, gap: 24 },
  footer: { fontSize: 13 },
  label: { fontSize: 17 },
  // WHY: the field takes the row's width past its label, and its text ends at the row's edge, as iOS form rows do.
  lineInput: { flex: 1, minHeight: 32, fontSize: 17, textAlign: "right" },
  multiline: { minHeight: 88, padding: 16, fontSize: 17, textAlignVertical: "top" },
  // INVARIANT: matches a section's title, footer and gaps (`settings-section.tsx`), for a block built of several groups.
  block: { gap: 6 },
  blockTitle: { fontSize: 13, paddingHorizontal: 16 },
  blockFooter: { paddingHorizontal: 16, gap: 2 },
  group: { borderRadius: 12, overflow: "hidden" },
  // INVARIANT: the same as the space `SortableList` leaves between field cards, so Add a field sits as one more card.
  cards: { gap: 12 },
  titleLine: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12 },
  fieldTitle: { flex: 1, minHeight: 32, fontSize: 17 },
  trailing: { flexDirection: "row", alignItems: "center", gap: 8 },
  layoutHeader: { flexDirection: "row", alignItems: "center", gap: 16, paddingHorizontal: 16 },
  layoutTitle: { flex: 1, fontSize: 13, minHeight: 24 },
  dates: { paddingHorizontal: 16, gap: 4 },
  dateText: { fontSize: 15 },
});

type NewCardsNoticeProps = {
  templateId: Template["id"];
  layouts: TemplateLayout[];
};

/** Says how many cards saving the locked template's layouts would create (TEMPLATES.md §Locking). */
function NewCardsNotice({ templateId, layouts }: NewCardsNoticeProps) {
  const { _ } = useLingui();
  const colors = useAppColors();
  const { countNewCardsQuery } = useMobileQueries();
  // WHY: titles do not change which cards a save creates, so renaming a layout does not count again.
  const key = JSON.stringify(layouts.map(({ id, items }) => ({ id, items })));
  const counted = useMemo(
    () => (JSON.parse(key) as Omit<TemplateLayout, "title">[]).map((layout) => ({ ...layout, title: "" })),
    [key],
  );
  const { data: count } = useQuery(countNewCardsQuery({ id: templateId, layouts: counted }));

  if (!count) return null;
  return (
    <Text style={[styles.footer, styles.blockFooter, { color: colors.muted }]}>
      {_(msg`${plural(count, { other: "mobile.templates.new-cards" })}`)}
    </Text>
  );
}
