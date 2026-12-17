import type { UpdateData } from "@koloda/app";
import { timestampsValidation } from "@koloda/app";
import { z } from "zod";
import { deckValidation } from "./decks";
import type { Template, TemplateFields, TemplateLayout } from "./templates";
import { templateValidation } from "./templates";

// An entry holds the content its cards study; each card studies it through one layout of the entry's template
// (ENTRIES.md). Mirrors koloda `domain/entries.rs`.

export const entryContentSchema = z.record(z.string(), z.object({ text: z.string() }));

export type EntryContent = z.infer<typeof entryContentSchema>;

export const entryTagsSchema = z.array(z.string());

const entryFieldsSchema = z.object({
  id: z.uuid(),
  deckId: deckValidation.shape.id,
  templateId: templateValidation.shape.id,
  sourceId: z.string().nullable().default(null),
  content: entryContentSchema,
  tags: entryTagsSchema,
});

export const entryRowSchema = entryFieldsSchema.safeExtend(timestampsValidation.shape);

export type Entry = z.infer<typeof entryRowSchema>;

/**
 * The layouts that make a card for `content`, in template order: those with a display item whose field has text
 * other than whitespace (ENTRIES.md §Cards of an Entry).
 */
export function getCardLayouts(layouts: TemplateLayout[], content: EntryContent): TemplateLayout[] {
  return layouts.filter((layout) =>
    layout.items.some((item) => item.operation === "display" && (content[item.field]?.text.trim() ?? "") !== ""),
  );
}

export function getEntryContentValidation(fields: TemplateFields) {
  // WHY: reduce from `{}` types the shape as having no known keys, so the parsed content stays assignable to a
  // form's `Record<string, { text }>` values; a `Record` shape would type every key as optional.
  const validation = fields.reduce(
    (acc, field) => ({
      ...acc,
      [field.id]: z.object({
        text: field.isRequired ? z.string().min(1, "validation.entries.content.field-empty") : z.string(),
      }),
    }),
    {},
  );

  return {
    content: z
      .object(validation)
      .partial()
      .superRefine((content, ctx) => {
        // WHY: A missing field key must fail with the same code as an empty required field: Rust
        // `validate_entry_content` reuses field-empty for absent keys (crates/koloda/src/domain/entries.rs) and the
        // UI catalog translates only that code; a bare zod invalid_type would surface untranslated.
        // ENTRIES.md §Content: every template field is present.
        for (const field of fields) {
          if (content[field.id] === undefined) {
            ctx.addIssue({
              code: "custom",
              message: "validation.entries.content.field-empty",
              path: [field.id],
            });
          }
        }
      }),
  };
}

/**
 * `{ content }` with each field checked as the template asks, for a form: an entry that would make no card has no
 * field to show that error on, so the write's own rejection reports it.
 */
export function getEntryFieldsSchema(fields: TemplateFields) {
  return z.object(getEntryContentValidation(fields));
}

/** Content with every field filled as the template asks, that makes at least one card. */
export function getEntryContentSchema(template: Pick<Template, "content">) {
  const { content } = getEntryContentValidation(template.content.fields);
  return content.superRefine((value, ctx) => {
    if (getCardLayouts(template.content.layouts, value as EntryContent).length > 0) return;
    ctx.addIssue({ code: "custom", message: "validation.entries.content.no-cards", path: [] });
  });
}

export const insertEntrySchema = entryFieldsSchema.omit({ id: true }).extend({
  sourceId: z.string().optional(),
  tags: entryTagsSchema.optional(),
});

export type InsertEntryData = z.input<typeof insertEntrySchema>;

export function getInsertEntrySchema(template: Pick<Template, "content">) {
  return insertEntrySchema.extend({ content: getEntryContentSchema(template) });
}

// Mirrors koloda `AddEntriesItemResult`: success items omit `error`, failures carry the structured
// `{ code, details? }` using AppError-catalog codes.
export type InsertEntriesItemError = {
  code: string;
  details?: string;
};

export type InsertEntriesResponse = Array<{ error?: InsertEntriesItemError }>;

// WHY: `tags` absent keeps the entry's tags, so a host that does not show them (the phone) edits the content alone.
export const updateEntrySchema = entryFieldsSchema.pick({ content: true }).extend({ tags: entryTagsSchema.optional() });

export type UpdateEntryValues = z.input<typeof updateEntrySchema>;

export function getUpdateEntrySchema(template: Pick<Template, "content">) {
  return z.object({ content: getEntryContentSchema(template), tags: entryTagsSchema.optional() });
}

export type UpdateEntryData = UpdateData<Entry, "id", UpdateEntryValues>;

export type DeleteEntriesData = { ids: Entry["id"][] };

/** Adds `add` to each entry and removes `remove` with its children (`changeTags`); an id with no entry is skipped. */
export type UpdateEntriesTagsData = { ids: Entry["id"][]; add: string[]; remove: string[] };
