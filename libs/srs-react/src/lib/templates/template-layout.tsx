import { RestrictToVerticalAxis } from "@dnd-kit/abstract/modifiers";
import type { Modifiers } from "@dnd-kit/abstract";
import { DragDropProvider, KeyboardSensor, PointerSensor } from "@dnd-kit/react";
import { isSortable } from "@dnd-kit/react/sortable";
import { generateUuidv7 } from "@koloda/app";
import {
  createTemplateLayout,
  DEFAULT_TEMPLATE,
  getTemplateFieldTitleById,
  TEMPLATE_OPERATIONS_MESSAGES,
  translateLayoutTitle,
} from "@koloda/srs";
import type { TemplateOperation, UpdateTemplateValues } from "@koloda/srs";
import { AddIcon, ArrowDownIcon, ArrowUpIcon, Button, DeleteIcon, withForm } from "@koloda/ui";
import { Draggable, Select, TextField } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useStore } from "@tanstack/react-form";

const verticalAxisModifiers: Modifiers = [RestrictToVerticalAxis];

export const TemplateLayouts = withForm({
  defaultValues: DEFAULT_TEMPLATE as UpdateTemplateValues,
  props: { isLocked: false, storedLayoutIds: [] as readonly string[] },
  render: function Render({ form, isLocked, storedLayoutIds }) {
    const { _ } = useLingui();
    const fieldsValue = useStore(form.store, (state) => state.values.content.fields);

    return (
      <form.Field name="content.layouts" mode="array">
        {(layoutsField) => (
          <div className="flex flex-col gap-6">
            {layoutsField.state.value.map((layout, layoutIndex) => {
              const layoutNumber = layoutIndex + 1;
              const count = layoutsField.state.value.length;
              // INVARIANT: a template keeps at least one layout, and a locked one keeps every stored layout, since
              // their cards hold review history (TEMPLATES.md §Locking). A layout not saved yet can always go.
              const isRemovable = count > 1 && !(isLocked && storedLayoutIds.includes(layout.id));
              return (
                <section
                  className="flex flex-col gap-2"
                  aria-label={_(msg`template.layout.group.label.${layoutNumber}`)}
                  key={layout.id}
                >
                  <div className="flex flex-row flex-wrap items-center gap-1">
                    <form.Field name={`content.layouts[${layoutIndex}].title`}>
                      {(titleField) => (
                        <TextField
                          aria-label={_(msg`template.layout.inputs.title.label.${layoutNumber}`)}
                          value={titleField.state.value}
                          onChange={titleField.handleChange}
                        >
                          <TextField.Input variants={{ style: "inline", class: "wd:w-72 font-medium" }} />
                        </TextField>
                      )}
                    </form.Field>
                    <Button
                      aria-label={_(msg`template.layout.move-up.label.${layoutNumber}`)}
                      variants={{ style: "ghost", size: "icon" }}
                      isDisabled={layoutIndex === 0}
                      onClick={() => layoutsField.moveValue(layoutIndex, layoutIndex - 1)}
                    >
                      <ArrowUpIcon className="size-5 min-w-5" strokeWidth={1.75} aria-hidden="true" />
                    </Button>
                    <Button
                      aria-label={_(msg`template.layout.move-down.label.${layoutNumber}`)}
                      variants={{ style: "ghost", size: "icon" }}
                      isDisabled={layoutIndex === count - 1}
                      onClick={() => layoutsField.moveValue(layoutIndex, layoutIndex + 1)}
                    >
                      <ArrowDownIcon className="size-5 min-w-5" strokeWidth={1.75} aria-hidden="true" />
                    </Button>
                    <Button
                      aria-label={_(msg`template.layout.delete.label.${layoutNumber}`)}
                      variants={{ style: "ghost", size: "icon" }}
                      isDisabled={!isRemovable}
                      onClick={() => layoutsField.removeValue(layoutIndex)}
                    >
                      <DeleteIcon className="size-5 min-w-5" strokeWidth={1.75} aria-hidden="true" />
                    </Button>
                  </div>
                  <TemplateLayoutItems form={form} layoutIndex={layoutIndex} />
                  <div className="flex flex-row flex-wrap gap-2">
                    {fieldsValue
                      .filter((field) => !layout.items.some((item) => item.field === field.id))
                      .map(({ id: fieldId, title: fieldTitle }) => (
                        <Button
                          variants={{ style: "dashed", class: "justify-start gap-4 px-1" }}
                          key={fieldId}
                          onClick={() =>
                            form.setFieldValue(`content.layouts[${layoutIndex}].items`, [
                              ...layout.items,
                              { field: fieldId, operation: "display" as const },
                            ])
                          }
                        >
                          <AddIcon className="size-4 min-w-4 mx-0.5" strokeWidth={3} aria-hidden="true" />
                          {_(msg`template.layout.add-item ${fieldTitle}`)}
                        </Button>
                      ))}
                  </div>
                </section>
              );
            })}
            <div>
              <Button
                variants={{ style: "dashed", class: "justify-start gap-4 w-full px-1" }}
                onClick={() =>
                  layoutsField.pushValue(
                    createTemplateLayout(
                      generateUuidv7(),
                      translateLayoutTitle(_, layoutsField.state.value.length),
                      fieldsValue,
                    ),
                  )
                }
              >
                <AddIcon className="size-4 min-w-4 mx-0.5" strokeWidth={3} aria-hidden="true" />
                {_(msg`template.layout.add`)}
              </Button>
            </div>
          </div>
        )}
      </form.Field>
    );
  },
});

const TemplateLayoutItems = withForm({
  defaultValues: DEFAULT_TEMPLATE as UpdateTemplateValues,
  props: { layoutIndex: 0 },
  render: function Render({ form, layoutIndex }) {
    const { _ } = useLingui();
    const fieldsValue = useStore(form.store, (state) => state.values.content.fields);
    const layoutNumber = layoutIndex + 1;

    return (
      <form.Field name={`content.layouts[${layoutIndex}].items`} mode="array">
        {(field) => (
          <DragDropProvider
            sensors={[KeyboardSensor, PointerSensor]}
            modifiers={verticalAxisModifiers}
            onDragEnd={(event) => {
              const { operation, canceled } = event;
              const { source, target } = operation;

              if (canceled) return;

              if (target && isSortable(source)) {
                const newIndex = source.sortable.index;
                const oldIndex = source.sortable.initialIndex;
                if (oldIndex !== newIndex) field.moveValue(oldIndex, newIndex);
              }
            }}
          >
            <div className="flex flex-col gap-2">
              {field.state.value.map((item, i) => {
                const rowNumber = i + 1;
                return (
                  <Draggable
                    id={`${layoutIndex}-${item.field}`}
                    index={i}
                    handleLabel={_(msg`template.layout.drag-handle.label.${layoutNumber}.${rowNumber}`)}
                    key={item.field}
                  >
                    <div className="flex flex-row flex-wrap">
                      <TextField
                        aria-label={_(msg`template.layout.inputs.field.label.${layoutNumber}.${rowNumber}`)}
                        value={getTemplateFieldTitleById(fieldsValue, field.state.value[i].field)}
                        isReadOnly
                        isDisabled
                      >
                        <TextField.Input
                          variants={{ style: "inline", class: "wd:w-72" }}
                          placeholder={_(msg`template.fields.inputs.title.placeholder`)}
                        />
                      </TextField>
                      <form.Field name={`content.layouts[${layoutIndex}].items[${i}].operation`} key={`operation-${i}`}>
                        {(operationField) => (
                          <Select.Root
                            aria-label={_(msg`template.layout.inputs.operation.label.${layoutNumber}.${rowNumber}`)}
                            value={operationField.state.value}
                            onChange={(e) => {
                              if (typeof e === "string") operationField.handleChange(e as TemplateOperation);
                            }}
                          >
                            <Select.Button variants={{ style: "ghost", class: "w-48" }} />
                            <Select.Popover>
                              <Select.ListBox>
                                {TEMPLATE_OPERATIONS_MESSAGES.map(({ id, value }) => (
                                  <Select.ListBoxItem id={id} textValue={_(value)} key={id}>
                                    {_(value)}
                                  </Select.ListBoxItem>
                                ))}
                              </Select.ListBox>
                            </Select.Popover>
                          </Select.Root>
                        )}
                      </form.Field>
                      <Button
                        aria-label={_(msg`template.layout.delete-item.label.${layoutNumber}.${rowNumber}`)}
                        variants={{ style: "ghost", size: "icon" }}
                        // INVARIANT: every layout keeps at least one item (TEMPLATES.md §Relationships).
                        isDisabled={field.state.value.length <= 1}
                        onClick={() => field.removeValue(i)}
                      >
                        <DeleteIcon className="size-5 min-w-5" strokeWidth={1.75} aria-hidden="true" />
                      </Button>
                    </div>
                  </Draggable>
                );
              })}
            </div>
          </DragDropProvider>
        )}
      </form.Field>
    );
  },
});
