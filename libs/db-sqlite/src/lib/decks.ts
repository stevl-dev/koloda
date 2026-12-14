import { AppError, mintedUuidv7, throwKnownError } from "@koloda/app";
import type { ErrorCode } from "@koloda/app";
import { deckRowSchema, insertDeckSchema, updateDeckSchema } from "@koloda/srs";
import type { Deck, DeleteDeckData, InsertDeckData, UpdateDeckData } from "@koloda/srs";
import { getAlgorithm } from "./algorithms";
import { DECK_SELECT } from "./columns";
import type { DB } from "./db";
import { parseRowOrNull, parseRows } from "./parse-rows";
import { nowMs, placeholders } from "./sql";
import { getTemplate } from "./templates";

/**
 * The `WITH RECURSIVE` tables that resolve the deck tree: `deck_tree(id, parent_id)` holds every deck with its
 * resolved parent. A stored parent is dropped when it names no deck, and when the deck sits in a cycle and has the
 * smallest id in it, so every device reads the same tree from the same rows. Mirrors `DECK_TREE_CTES` in `koloda`
 * `repo/decks.rs`.
 */
// WHY: every ancestor of a deck in a cycle is in that cycle, because each deck has one parent; so the smallest
// ancestor `deck_walk` reaches from a cycle member is the cycle's smallest id. `UNION` (not `UNION ALL`) ends the
// walk around a cycle.
export const DECK_TREE_CTES = `
  deck_walk(id, ancestor) AS (
    SELECT d.id, d.parent_id FROM decks d WHERE d.parent_id IN (SELECT id FROM decks)
    UNION
    SELECT w.id, p.parent_id
    FROM deck_walk w
    JOIN decks p ON p.id = w.ancestor
    WHERE p.parent_id IN (SELECT id FROM decks)
  ),
  deck_cycle_root(id) AS (
    SELECT w.id
    FROM deck_walk w
    WHERE w.ancestor = w.id
      AND w.id = (SELECT MIN(a.ancestor) FROM deck_walk a WHERE a.id = w.id)
  ),
  deck_tree(id, parent_id) AS (
    SELECT d.id,
           CASE
             WHEN d.id IN (SELECT id FROM deck_cycle_root) THEN NULL
             WHEN d.parent_id IN (SELECT id FROM decks) THEN d.parent_id
           END
    FROM decks d
  )
`;

const DECKS_FROM = `WITH RECURSIVE ${DECK_TREE_CTES} SELECT ${DECK_SELECT} FROM decks d JOIN deck_tree t ON t.id = d.id`;

export async function getDecks(db: DB, ids?: Deck["id"][]) {
  return throwKnownError("db.get", async () => {
    if (ids && ids.length === 0) return [];

    const filter = ids?.length ? `WHERE d.id IN (${placeholders(ids.length)})` : "";
    const result = await db.all(`${DECKS_FROM} ${filter} ORDER BY d.title COLLATE NOCASE, d.id`, ids);
    return parseRows(deckRowSchema, result);
  });
}

export async function getDeck(db: DB, id: Deck["id"]) {
  return throwKnownError("db.get", async () => {
    const result = await db.get(`${DECKS_FROM} WHERE d.id = ? LIMIT 1`, [id]);
    return parseRowOrNull(deckRowSchema, result);
  });
}

/** Whether `parentId` names a deck in the resolved tree below `id`. */
async function isBelow(db: DB, id: Deck["id"], parentId: Deck["id"]) {
  const row = await db.get(
    `WITH RECURSIVE ${DECK_TREE_CTES},
    deck_below(id) AS (
      SELECT t.id FROM deck_tree t WHERE t.parent_id = ?
      UNION
      SELECT t.id FROM deck_tree t JOIN deck_below b ON t.parent_id = b.id
    )
    SELECT EXISTS (SELECT 1 FROM deck_below WHERE id = ?) AS isBelow`,
    [id, parentId],
  );
  return row?.["isBelow"] === 1;
}

/**
 * Checks a parent for deck `id`, or for a new deck when `id` is null: a live deck that is neither the deck itself
 * nor below it, so a move never makes a cycle. Twin of Rust `check_parent`.
 */
async function checkParent(db: DB, id: Deck["id"] | null, parentId: Deck["id"], notFound: ErrorCode) {
  if (id === parentId) throw new AppError("validation.decks.parent");
  const parent = await getDeck(db, parentId);
  if (!parent) throw new AppError(notFound, `Parent deck id: ${parentId}`);
  if (id && (await isBelow(db, id, parentId))) throw new AppError("validation.decks.parent");
}

export async function addDeck(db: DB, data: InsertDeckData) {
  return throwKnownError("db.add", async () => {
    const payload = insertDeckSchema.parse(data);

    // WHY: one lock hold for the whole add, so a read issued once the add has
    // started sees the new deck — the order desktop's single worker thread gives.
    // It backs the assistant's deck refresh when a run ends mid add_deck; today
    // the web run ends only after this call returns, so that refresh does not need it.
    return db.transaction(async (tx) => {
      const algorithm = await getAlgorithm(tx, payload.algorithmId);
      if (!algorithm) throw new AppError("not-found.decks.add.algorithm", `Algorithm id: ${payload.algorithmId}`);
      const template = await getTemplate(tx, payload.templateId);
      if (!template) throw new AppError("not-found.decks.add.template", `Template id: ${payload.templateId}`);
      if (payload.parentId) await checkParent(tx, null, payload.parentId, "not-found.decks.add.parent");

      const rowId = mintedUuidv7();
      await tx.run(
        `INSERT INTO decks (id, title, algorithm_id, template_id, parent_id, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, NULL)`,
        [rowId, payload.title, payload.algorithmId, payload.templateId, payload.parentId ?? null, nowMs()],
      );
      const result = await getDeck(tx, rowId);
      if (!result) throw new Error("no row returned");
      return result;
    });
  });
}

export async function updateDeck(db: DB, { id, values }: UpdateDeckData) {
  return throwKnownError("db.update", async () => {
    const payload = updateDeckSchema.parse(values);

    const existing = await getDeck(db, id);
    if (!existing) throw new AppError("not-found.decks.update.deck", `Deck id: ${id}`);
    const algorithm = await getAlgorithm(db, payload.algorithmId);
    if (!algorithm) throw new AppError("not-found.decks.update.algorithm", `Algorithm id: ${payload.algorithmId}`);
    const template = await getTemplate(db, payload.templateId);
    if (!template) throw new AppError("not-found.decks.update.template", `Template id: ${payload.templateId}`);

    // WHY: compared with the resolved parent, the one the user saw; a stored parent that reads as none is left
    // alone by a save that keeps none.
    const isParentChanged = payload.parentId !== undefined && payload.parentId !== existing.parentId;
    if (isParentChanged && payload.parentId) {
      await checkParent(db, id, payload.parentId, "not-found.decks.update.parent");
    }

    // INVARIANT: a save with nothing changed writes nothing, so the update time moves only with an edit.
    // Twin of Rust `update_deck`.
    const isUnchanged =
      existing.title === payload.title &&
      (existing.notes ?? null) === (payload.notes ?? null) &&
      existing.algorithmId === payload.algorithmId &&
      existing.templateId === payload.templateId &&
      !isParentChanged;
    if (isUnchanged) return existing;

    await db.transaction(async (tx) => {
      await tx.run(
        `UPDATE decks SET title = ?, algorithm_id = ?, template_id = ?, notes = ?, updated_at = ? WHERE id = ?`,
        [payload.title, payload.algorithmId, payload.templateId, payload.notes ?? null, nowMs(), id],
      );
      if (isParentChanged) await tx.run(`UPDATE decks SET parent_id = ? WHERE id = ?`, [payload.parentId ?? null, id]);
    });

    const result = await getDeck(db, id);
    if (!result) throw new Error("no row returned");
    return result;
  });
}

export async function deleteDeck(db: DB, { id }: DeleteDeckData) {
  return throwKnownError("db.delete", async () => {
    await db.transaction(async (tx) => {
      await tx.run(`DELETE FROM reviews WHERE card_id IN (SELECT id FROM cards WHERE deck_id = ?)`, [id]);
      await tx.run(`DELETE FROM cards WHERE deck_id = ?`, [id]);
      await tx.run(`DELETE FROM decks WHERE id = ?`, [id]);
    });
  });
}
