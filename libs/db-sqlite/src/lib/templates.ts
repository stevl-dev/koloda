import { AppError, mintedUuidv7, throwKnownError } from "@koloda/app";
import type {
  CloneTemplateData,
  CountNewCardsData,
  DeleteTemplateData,
  InsertTemplateData,
  Template,
  UpdateTemplateData,
} from "@koloda/srs";
import {
  deckWithOnlyTitleSchema,
  insertTemplateSchema,
  templateRowSchema,
  updateTemplateSchema,
  validateLockedTemplateFields,
  validateLockedTemplateLayouts,
} from "@koloda/srs";
import { TEMPLATE_LOCKED_SELECT, TEMPLATE_SELECT } from "./columns";
import type { DB } from "./db";
import { createTemplateCards, getMissingTemplateCards } from "./entry-cards";
import { parseRowOrNull, parseRows } from "./parse-rows";
import { getSettings } from "./settings";
import { nowMs, placeholders } from "./sql";

export async function getTemplates(db: DB) {
  return throwKnownError("db.get", async () => {
    const result = await db.all(
      `SELECT ${TEMPLATE_SELECT}, ${TEMPLATE_LOCKED_SELECT} FROM templates t ORDER BY t.created_at`,
    );
    return parseRows(templateRowSchema, result);
  });
}

export async function getTemplate(db: DB, id: Template["id"]) {
  return throwKnownError("db.get", async () => {
    const result = await db.get(
      `SELECT ${TEMPLATE_SELECT}, ${TEMPLATE_LOCKED_SELECT}
       FROM templates t
       WHERE t.id = ?
       LIMIT 1`,
      [id],
    );
    return parseRowOrNull(templateRowSchema, result);
  });
}

export async function getTemplatesByIds(db: DB, ids: Template["id"][]): Promise<Map<Template["id"], Template>> {
  if (ids.length === 0) return new Map();

  const result = await throwKnownError("db.get", async () => {
    return db.all(
      `SELECT ${TEMPLATE_SELECT}, ${TEMPLATE_LOCKED_SELECT}
       FROM templates t
       WHERE t.id IN (${placeholders(ids.length)})`,
      ids,
    );
  });

  const parsed = parseRows(templateRowSchema, result);
  return new Map(parsed.map((template) => [template.id, template]));
}

export async function addTemplate(db: DB, data: InsertTemplateData, id?: string) {
  return throwKnownError("db.add", async () => {
    const payload = insertTemplateSchema.parse(data);

    const rowId = mintedUuidv7(id);
    await db.run(`INSERT INTO templates (id, title, content, created_at, updated_at) VALUES (?, ?, ?, ?, NULL)`, [
      rowId,
      payload.title,
      JSON.stringify(payload.content),
      nowMs(),
    ]);
    const result = await getTemplate(db, rowId);
    if (!result) throw new Error("no row returned");
    return result;
  });
}

export async function updateTemplate(db: DB, { id, values }: UpdateTemplateData) {
  return throwKnownError("db.update", async () => {
    const payload = updateTemplateSchema.parse(values);

    // WHY: the lock check runs inside the transaction (twin of Rust `update_template`, like `deleteTemplate` below)
    // so a card another writer adds cannot land between the check and the update.
    return db.transaction(async (tx) => {
      const template = await getTemplate(tx, id);
      if (!template) throw new AppError("not-found.templates.update.template", `Template id: ${id}`);

      // WHY: no details; the translated message says what a locked save rejects, the same on both hosts.
      if (
        template.isLocked &&
        (!validateLockedTemplateFields(template.content.fields, values.content.fields) ||
          !validateLockedTemplateLayouts(template.content.layouts, values.content.layouts))
      ) {
        throw new AppError("validation.templates.update-locked");
      }

      // INVARIANT: a save with nothing changed writes nothing, so the update time moves only with an edit.
      // Both contents went through the same schema parse, so string equality is content equality.
      // Twin of Rust `update_template`.
      const content = JSON.stringify(payload.content);
      const isUnchanged =
        template.title === payload.title &&
        (template.notes ?? null) === (payload.notes ?? null) &&
        content === JSON.stringify(template.content);
      if (isUnchanged) return template;

      const now = nowMs();
      await tx.run(`UPDATE templates SET title = ?, content = ?, notes = ?, updated_at = ? WHERE id = ?`, [
        payload.title,
        content,
        payload.notes ?? null,
        now,
        id,
      ]);
      // INVARIANT: after a save, every layout that shows something of an entry has its card (TEMPLATES.md §Locking).
      // Twin of Rust `update_template`.
      if (template.isLocked && content !== JSON.stringify(template.content)) {
        await createTemplateCards(tx, id, payload.content.layouts, now);
      }

      const returning = await getTemplate(tx, id);
      if (!returning) throw new AppError("not-found.templates.update.template", `Template id: ${id}`);
      return returning;
    });
  });
}

/** How many cards saving the template with these layouts would create (TEMPLATES.md §Locking). */
export async function countNewCards(db: DB, { id, layouts }: CountNewCardsData) {
  return throwKnownError("db.get", async () => {
    const missing = await getMissingTemplateCards(db, id, layouts);
    return missing.reduce((sum, entry) => sum + entry.layouts.length, 0);
  });
}

export async function cloneTemplate(db: DB, { title, sourceId }: CloneTemplateData) {
  return throwKnownError("db.clone", async () => {
    const sourceTemplate = await getTemplate(db, sourceId);
    if (!sourceTemplate) throw new AppError("not-found.templates.clone.source");
    const data = insertTemplateSchema.parse({ ...sourceTemplate, title });
    return addTemplate(db, data);
  });
}

export async function deleteTemplate(db: DB, { id }: DeleteTemplateData) {
  return throwKnownError("db.delete", async () => {
    // WHY: guards run inside the transaction (twin of Rust `with_transaction`) so a
    // concurrent writer on another connection cannot pass them before the delete lands.
    return db.transaction(async (tx) => {
      // INVARIANT: the learning default, locked templates, and templates referenced by a deck's
      // current template are not deletable (LEARNING-SETTINGS.md §Defaults, TEMPLATES.md §Deleting
      // Templates). UI disable is a convenience, not the enforcement. A corrupt learning row fails
      // closed (getSettings throws) — twin of Rust `learning_defaults`.
      const learning = await getSettings(tx, "learning");
      if (learning?.content.defaults.template === id) throw new AppError("validation.templates.delete-default");

      const template = await getTemplate(tx, id);
      if (template?.isLocked) throw new AppError("validation.templates.delete-locked");

      const templateDecks = await getTemplateDecks(tx, { id });
      if (templateDecks.length > 0) throw new AppError("validation.templates.delete-used");

      await tx.run(`DELETE FROM templates WHERE id = ?`, [id]);
    });
  });
}

export async function getTemplateDecks(db: DB, { id }: DeleteTemplateData) {
  return throwKnownError("db.get", async () => {
    const result = await db.all(`SELECT id, title FROM decks WHERE template_id = ?`, [id]);
    return parseRows(deckWithOnlyTitleSchema, result);
  });
}
