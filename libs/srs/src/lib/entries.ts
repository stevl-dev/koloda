import type { UpdateData } from "@koloda/app";
import { timestampsValidation } from "@koloda/app";
import { z } from "zod";
import { getClozeNumbers } from "./cloze";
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

/** One card an entry makes: a layout, and for a cloze layout the cloze number, else 0. */
export type EntryCard = { layout: TemplateLayout; clozeNumber: number };

/**
 * The cards `content` makes, in template order (ENTRIES.md §Cards of an Entry): for a cloze layout one for each cloze
 * number of its cloze field, ascending; for another, one when a display item's field has text other than whitespace.
 */
export function getEntryCards(layouts: TemplateLayout[], content: EntryContent): EntryCard[] {
  return layouts.flatMap((layout) => {
    const clozeItem = layout.items.find((item) => item.operation === "cloze");
    if (clozeItem) {
      return getClozeNumbers(content[clozeItem.field]?.text ?? "").map((clozeNumber) => ({ layout, clozeNumber }));
    }
    const shows = layout.items.some(
      (item) => item.operation === "display" && (content[item.field]?.text.trim() ?? "") !== "",
    );
    return shows ? [{ layout, clozeNumber: 0 }] : [];
  });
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

// INVARIANT: twins of `MAX_CONTENT_BYTES` and `MAX_LINKED_FILES` in `crates/koloda/src/domain/entries.rs`, so an entry
// saved in a web database still syncs once a native app takes the file over.
const MAX_CONTENT_BYTES = 500_000;
const MAX_LINKED_FILES = 200;
// WHY: scans the stored text as the envelope's header does, not `ATTACHMENT_REF_PATTERN`, which matches one whole ref.
const LINKED_FILE_PATTERN = /attachment:([0-9a-f]{64})(?![0-9a-fA-F])/g;

function getContentSizeIssue(content: EntryContent) {
  const stored = JSON.stringify(content);
  if (new TextEncoder().encode(stored).length > MAX_CONTENT_BYTES) return "validation.entries.content.too-large";
  const files = new Set(Array.from(stored.matchAll(LINKED_FILE_PATTERN), ([, id]) => id));
  return files.size > MAX_LINKED_FILES ? "validation.entries.content.too-many-files" : null;
}

/** Content with every field filled as the template asks, that makes at least one card and is within the size limits. */
export function getEntryContentSchema(template: Pick<Template, "content">) {
  const { content } = getEntryContentValidation(template.content.fields);
  return content.superRefine((value, ctx) => {
    if (getEntryCards(template.content.layouts, value as EntryContent).length === 0) {
      ctx.addIssue({ code: "custom", message: "validation.entries.content.no-cards", path: [] });
      return;
    }
    const issue = getContentSizeIssue(value as EntryContent);
    if (issue) ctx.addIssue({ code: "custom", message: issue, path: [] });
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
