import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Template, TemplateField } from "@koloda/srs";
import { addEntry, deleteEntries } from "./entries";
import { getCards } from "./cards";
import { cloneTemplate, countNewCards, deleteTemplate, getTemplate, updateTemplate } from "./templates";
import type { TestDb } from "../test/test-helpers";
import {
  createCardContent,
  createTestDb,
  INVALID_LEARNING_ROWS,
  seedDeckContext,
  seedLearningSettings,
  seedTemplate,
  storeLearningRow,
} from "../test/test-helpers";

// A shape that differs from the seed in every part, so a dropped or defaulted column shows.
function editedContent(template: Template) {
  const [front, back] = template.content.fields;
  return {
    fields: [{ ...front!, title: "Prompt", type: "markdown" as const, isRequired: false }, back!],
    layouts: [
      {
        id: template.content.layouts[0]!.id,
        title: "Forward",
        items: [
          { field: back!.id, operation: "reveal" as const },
          { field: front!.id, operation: "display" as const },
        ],
      },
    ],
  };
}

const MISSING_ID = "01900000-0000-7000-8000-0000000f423f";

describe("templates repository integration", () => {
  let testDb: TestDb;

  beforeEach(async () => {
    testDb = await createTestDb();
  });

  afterEach(async () => {
    await testDb.close();
  });

  // Twin of `deleting_the_last_entry_unlocks_the_template`
  // in `crates/koloda/tests/integration/templates_integration_tests.rs`.
  it("unlocks a template when its last entry is deleted", async () => {
    const { db } = testDb;
    const { deck, template } = await seedDeckContext(db);
    const entry = { deckId: deck.id, templateId: template.id, content: createCardContent(template) };
    const first = await addEntry(db, entry);
    const second = await addEntry(db, entry);

    await deleteEntries(db, { ids: [first.id] });
    expect((await getTemplate(db, template.id))?.isLocked).toBe(true);

    await deleteEntries(db, { ids: [second.id] });
    expect((await getTemplate(db, template.id))?.isLocked).toBe(false);
  });

  // Twin of `update_template_round_trips_every_field`
  // in `crates/koloda/tests/integration/templates_integration_tests.rs`.
  it("round-trips every template field through an update", async () => {
    const { db } = testDb;
    const template = await seedTemplate(db);
    const values = { title: "Renamed", notes: "Template notes", content: editedContent(template) };

    await updateTemplate(db, { id: template.id, values });
    const stored = await getTemplate(db, template.id);

    expect(stored?.updatedAt).toBeInstanceOf(Date);
    expect(stored).toEqual({
      id: template.id,
      ...values,
      isLocked: false,
      createdAt: template.createdAt,
      updatedAt: stored?.updatedAt,
    });
  });

  // Twin of `update_template_with_unchanged_values_keeps_the_update_time`
  // in `crates/koloda/tests/integration/templates_integration_tests.rs`.
  it("keeps the update time when a save changes nothing", async () => {
    const { db } = testDb;
    const template = await seedTemplate(db);
    const values = { title: template.title, notes: template.notes, content: template.content };

    const updated = await updateTemplate(db, { id: template.id, values });

    expect(updated).toEqual(template);
  });

  // Twin of `clone_template_copies_fields_and_layout_without_notes_or_lock`
  // in `crates/koloda/tests/integration/templates_integration_tests.rs`.
  it("clones fields and layout without notes or lock", async () => {
    const { db } = testDb;
    const { deck, template } = await seedDeckContext(db);
    const content = editedContent(template);
    const source = await updateTemplate(db, {
      id: template.id,
      values: { title: template.title, notes: "Source notes", content },
    });
    await addEntry(db, { deckId: deck.id, templateId: source.id, content: createCardContent(source) });

    const clone = await cloneTemplate(db, { title: "Clone", sourceId: source.id });

    expect(clone.id).not.toBe(source.id);
    expect(clone).toMatchObject({ title: "Clone", content, isLocked: false });
    expect(clone.notes).toBeUndefined();
    expect((await getTemplate(db, source.id))?.isLocked).toBe(true);
  });

  // Twin of `clone_template_fails_with_not_found_when_the_source_is_missing`
  // in `crates/koloda/tests/integration/templates_integration_tests.rs`.
  it("rejects cloning when the source template is missing", async () => {
    const { db } = testDb;

    await expect(cloneTemplate(db, { title: "Clone", sourceId: MISSING_ID })).rejects.toMatchObject({
      code: "not-found.templates.clone.source",
    });
  });

  // Twin of `update_template_fails_with_not_found_when_template_is_missing`
  // in `crates/koloda/tests/integration/templates_integration_tests.rs`.
  it("rejects updating a missing template", async () => {
    const { db } = testDb;
    const { content } = await seedTemplate(db);

    await expect(updateTemplate(db, { id: MISSING_ID, values: { title: "Renamed", content } })).rejects.toMatchObject({
      code: "not-found.templates.update.template",
    });
  });

  it("allows safe updates like title changes on locked templates", async () => {
    const { db } = testDb;
    const { deck, template } = await seedDeckContext(db);

    await addEntry(db, {
      deckId: deck.id,
      templateId: template.id,
      content: createCardContent(template),
    });

    const updatedTemplate = await updateTemplate(db, {
      id: template.id,
      values: {
        title: "Updated Template Title",
        content: template.content,
      },
    });

    expect(updatedTemplate).toMatchObject({
      id: template.id,
      title: "Updated Template Title",
      isLocked: true,
    });
  });

  it.each<{ change: string; edit: (fields: TemplateField[]) => TemplateField[] }>([
    {
      change: "a field type",
      edit: (fields) => fields.map((field, i) => (i === 0 ? { ...field, type: "markdown" as const } : field)),
    },
    { change: "a removed field", edit: (fields) => fields.slice(1) },
  ])("rejects $change on a locked template and keeps the stored fields", async ({ edit }) => {
    const { db } = testDb;
    const { deck, template } = await seedDeckContext(db);
    await addEntry(db, { deckId: deck.id, templateId: template.id, content: createCardContent(template) });

    const fields = edit(template.content.fields);
    const layouts = template.content.layouts.map((layout) => ({
      ...layout,
      items: layout.items.filter((item) => fields.some((field) => field.id === item.field)),
    }));

    await expect(
      updateTemplate(db, { id: template.id, values: { title: template.title, content: { fields, layouts } } }),
    ).rejects.toMatchObject({ code: "validation.templates.update-locked", details: undefined });

    expect((await getTemplate(db, template.id))?.content.fields).toEqual(template.content.fields);
  });

  it("rejects deleting a template referenced by a deck with no cards", async () => {
    const { db } = testDb;
    const { template } = await seedDeckContext(db);

    await expect(deleteTemplate(db, { id: template.id })).rejects.toMatchObject({
      code: "validation.templates.delete-used",
    });

    expect(await getTemplate(db, template.id)).not.toBeNull();
  });

  it("prevents deleting locked templates", async () => {
    const { db } = testDb;
    const { deck, template } = await seedDeckContext(db);

    await addEntry(db, {
      deckId: deck.id,
      templateId: template.id,
      content: createCardContent(template),
    });

    await expect(deleteTemplate(db, { id: template.id })).rejects.toMatchObject({
      code: "validation.templates.delete-locked",
    });
  });

  it("rejects deleting the learning-default template", async () => {
    const { db } = testDb;
    const { algorithm } = await seedDeckContext(db);
    const defaultTemplate = await seedTemplate(db, { title: "Default" });
    await seedTemplate(db, { title: "Other" });
    await seedLearningSettings(db, { algorithm: algorithm.id, template: defaultTemplate.id });

    await expect(deleteTemplate(db, { id: defaultTemplate.id })).rejects.toMatchObject({
      code: "validation.templates.delete-default",
    });

    expect(await getTemplate(db, defaultTemplate.id)).not.toBeNull();
  });

  // A present-but-invalid row must not read as "absent".
  it.each(INVALID_LEARNING_ROWS)("fails closed when the stored learning settings row %s", async (_, row) => {
    const { db } = testDb;
    const template = await seedTemplate(db);
    await storeLearningRow(db, row);

    await expect(deleteTemplate(db, { id: template.id })).rejects.toMatchObject({ code: "db.get" });
    expect(await getTemplate(db, template.id)).not.toBeNull();
  });

  it("allows deleting a former default template after the default moves elsewhere", async () => {
    const { db } = testDb;
    const { algorithm } = await seedDeckContext(db);
    const formerDefault = await seedTemplate(db, { title: "Old" });
    const newDefault = await seedTemplate(db, { title: "New" });
    await seedLearningSettings(db, { algorithm: algorithm.id, template: newDefault.id });

    await deleteTemplate(db, { id: formerDefault.id });

    expect(await getTemplate(db, formerDefault.id)).toBeNull();
  });

  // Twin of `update_template_locked_rejects_removing_a_layout`
  // in `crates/koloda/tests/integration/templates_integration_tests.rs`.
  it("rejects removing a layout from a locked template", async () => {
    const { db } = testDb;
    const { deck, template } = await seedDeckContext(db);
    const secondLayout = {
      ...template.content.layouts[0]!,
      id: "01900000-0000-7000-8000-0000000000a2",
      title: "Card 2",
    };
    const twoLayouts = { ...template.content, layouts: [...template.content.layouts, secondLayout] };
    await updateTemplate(db, { id: template.id, values: { title: template.title, content: twoLayouts } });
    await addEntry(db, { deckId: deck.id, templateId: template.id, content: createCardContent(template) });

    await expect(
      updateTemplate(db, { id: template.id, values: { title: template.title, content: template.content } }),
    ).rejects.toMatchObject({ code: "validation.templates.update-locked", details: undefined });

    expect((await getTemplate(db, template.id))?.content.layouts).toHaveLength(2);
  });

  // Twin of `saving_a_locked_template_with_a_new_layout_creates_its_card_for_each_entry_it_shows_something_of`
  // in `crates/koloda/tests/integration/templates_integration_tests.rs`.
  it("creates a new layout's card for each entry it shows something of", async () => {
    const { db } = testDb;
    const { deck, template: seeded } = await seedDeckContext(db);
    const [front, back] = seeded.content.fields;
    const optionalBack = {
      ...seeded.content,
      fields: [front!, { ...back!, isRequired: false }],
    };
    const template = await updateTemplate(db, {
      id: seeded.id,
      values: { title: seeded.title, content: optionalBack },
    });
    const withBack = await addEntry(db, {
      deckId: deck.id,
      templateId: template.id,
      content: createCardContent(template),
    });
    const withoutBack = await addEntry(db, {
      deckId: deck.id,
      templateId: template.id,
      content: createCardContent(template, { [back!.id]: "" }),
    });
    const backward = {
      id: "01900000-0000-7000-8000-0000000000a2",
      title: "Card 2",
      items: [
        { field: back!.id, operation: "display" as const },
        { field: front!.id, operation: "type" as const },
      ],
    };
    const layouts = [...template.content.layouts, backward];
    expect(await countNewCards(db, { id: template.id, layouts })).toBe(1);

    await updateTemplate(db, {
      id: template.id,
      values: { title: template.title, content: { ...template.content, layouts } },
    });

    const cards = await getCards(db, { deckId: deck.id });
    const layoutsOf = (entryId: string) =>
      cards.filter((card) => card.entryId === entryId).map((card) => card.layoutId);
    expect(layoutsOf(withBack.id)).toEqual([template.content.layouts[0]!.id, backward.id]);
    expect(layoutsOf(withoutBack.id)).toEqual([template.content.layouts[0]!.id]);
    expect(await countNewCards(db, { id: template.id, layouts })).toBe(0);
  });

  // Twin of `saving_an_unlocked_template_with_a_new_layout_creates_no_card`
  // in `crates/koloda/tests/integration/templates_integration_tests.rs`.
  it("creates no card when an unlocked template takes a new layout", async () => {
    const { db } = testDb;
    const template = await seedTemplate(db);
    const secondLayout = { ...template.content.layouts[0]!, id: "01900000-0000-7000-8000-0000000000a2" };

    const saved = await updateTemplate(db, {
      id: template.id,
      values: {
        title: template.title,
        content: { ...template.content, layouts: [...template.content.layouts, secondLayout] },
      },
    });

    expect(saved.isLocked).toBe(false);
  });

  // Twin of `add_template_stores_layout_titles_trimmed`
  // in `crates/koloda/tests/integration/templates_integration_tests.rs`.
  it("stores layout titles trimmed", async () => {
    const { db } = testDb;
    const seeded = await seedTemplate(db);
    const content = {
      ...seeded.content,
      layouts: seeded.content.layouts.map((layout) => ({ ...layout, title: "  Forward  " })),
    };

    const template = await seedTemplate(db, { content });

    expect(template.content.layouts[0]?.title).toBe("Forward");
  });
});
