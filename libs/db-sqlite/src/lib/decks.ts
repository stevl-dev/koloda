import { AppError, mintedUuidv7, throwKnownError } from "@koloda/app";
import type { ErrorCode } from "@koloda/app";
import { deckRowSchema, deckSubtreeTotalsSchema, insertDeckSchema, updateDeckSchema } from "@koloda/srs";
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

/**
 * `deck_subtree(id)`: the deck the first parameter names and every deck in the resolved tree below it. Follows
 * `DECK_TREE_CTES` in one `WITH RECURSIVE`. Mirrors `DECK_SUBTREE_CTE` in `koloda` `repo/decks.rs`.
 */
const DECK_SUBTREE_CTE = `
  deck_subtree(id) AS (
    SELECT d.id FROM decks d WHERE d.id = ?
    UNION
    SELECT t.id FROM deck_tree t JOIN deck_subtree s ON t.parent_id = s.id
  )
`;

/**
 * Every deck paired with itself and each deck below it, by the resolved tree: `ancestor` heads a subtree that holds
 * `id`. Follows `DECK_TREE_CTES` in one `WITH RECURSIVE`. Mirrors `DECK_CLOSURE_CTE` in `koloda` `repo/decks.rs`.
 */
// WHY: `deck_tree` has no cycle, so the walk ends; `UNION` keeps each pair once.
export const DECK_CLOSURE_CTE = `
  deck_closure(ancestor, id) AS (
    SELECT t.id, t.id FROM deck_tree t
    UNION
    SELECT k.ancestor, t.id FROM deck_closure k JOIN deck_tree t ON t.parent_id = k.id
  )
`;

// WHY: "und" resolves to the runtime's own locale, whose tailoring would reorder some letters; English has none, so
// "en" is the Unicode root collation on every runtime, as Rust's root collator is. "accent" ignores case only.
const TITLE_COLLATOR = new Intl.Collator("en", { sensitivity: "accent" });

/**
 * Orders rows alphabetically by title in every script, ignoring case, then by id. Twin of Rust `by_title` in
 * `koloda` `repo/decks.rs`.
 */
export function sortByTitle<T extends Pick<Deck, "id" | "title">>(rows: T[]) {
  return rows.sort((a, b) => TITLE_COLLATOR.compare(a.title, b.title) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

const DECKS_FROM = `WITH RECURSIVE ${DECK_TREE_CTES} SELECT ${DECK_SELECT} FROM decks d JOIN deck_tree t ON t.id = d.id`;

export async function getDecks(db: DB, ids?: Deck["id"][]) {
  return throwKnownError("db.get", async () => {
    if (ids && ids.length === 0) return [];

    const filter = ids?.length ? `WHERE d.id IN (${placeholders(ids.length)})` : "";
    const result = await db.all(`${DECKS_FROM} ${filter}`, ids);
    return sortByTitle(parseRows(deckRowSchema, result));
  });
}

export async function getDeck(db: DB, id: Deck["id"]) {
  return throwKnownError("db.get", async () => {
    const result = await db.get(`${DECKS_FROM} WHERE d.id = ? LIMIT 1`, [id]);
    return parseRowOrNull(deckRowSchema, result);
  });
}

/** The `WITH` prefix and the `WHERE` condition that match `column` to the first parameter's deck, or also to every
 * deck below it. Mirrors `deck_scope_sql` in `koloda` `repo/decks.rs`. */
export function deckScopeSql(column: string, withSubdecks: boolean | undefined) {
  return withSubdecks
    ? {
        with: `WITH RECURSIVE ${DECK_TREE_CTES}, ${DECK_SUBTREE_CTE}`,
        scope: `${column} IN (SELECT id FROM deck_subtree)`,
      }
    : { with: "", scope: `${column} = ?` };
}

/** Deck `id` and every deck below it, by id. */
export async function subtreeIds(db: DB, id: Deck["id"]) {
  const rows = await db.all(
    `WITH RECURSIVE ${DECK_TREE_CTES}, ${DECK_SUBTREE_CTE} SELECT id FROM deck_subtree ORDER BY id`,
    [id],
  );
  return rows.map((row) => String(row["id"]));
}

/**
 * The deck that reads as the root of the stored cycle deck `id` sits in, when `id` is in one and is not its root.
 * Twin of Rust `cycle_root_above`.
 */
async function cycleRootAbove(db: DB, id: Deck["id"]) {
  const row = await db.get(
    `WITH RECURSIVE ${DECK_TREE_CTES}
     SELECT MIN(w.ancestor) AS root FROM deck_walk w
     WHERE w.id = ?1 AND EXISTS (SELECT 1 FROM deck_walk c WHERE c.id = ?1 AND c.ancestor = ?1)`,
    [id],
  );
  const root = row?.["root"];
  return typeof root === "string" && root !== id ? root : null;
}

/** Whether `parentId` names a deck in the resolved tree below `id`. */
async function isBelow(db: DB, id: Deck["id"], parentId: Deck["id"]) {
  return (await subtreeIds(db, id)).some((below) => below !== id && below === parentId);
}

export async function getDeckSubtreeTotals(db: DB, id: Deck["id"]) {
  return throwKnownError("db.get", async () => {
    const result = await db.get(
      `WITH RECURSIVE ${DECK_TREE_CTES}, ${DECK_SUBTREE_CTE}
       SELECT
         (SELECT COUNT(*) FROM deck_subtree) AS decks,
         (SELECT COUNT(*) FROM cards WHERE deck_id IN (SELECT id FROM deck_subtree)) AS cards`,
      [id],
    );
    return deckSubtreeTotalsSchema.parse(result);
  });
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

    // WHY: one lock hold for the checks and the write, as `addDeck`, so two moves cannot each pass the parent check
    // against the tree before the other and store a cycle. Rust `update_deck` checks the parent in its transaction.
    return db.transaction(async (tx) => {
      const existing = await getDeck(tx, id);
      if (!existing) throw new AppError("not-found.decks.update.deck", `Deck id: ${id}`);
      const algorithm = await getAlgorithm(tx, payload.algorithmId);
      if (!algorithm) throw new AppError("not-found.decks.update.algorithm", `Algorithm id: ${payload.algorithmId}`);
      const template = await getTemplate(tx, payload.templateId);
      if (!template) throw new AppError("not-found.decks.update.template", `Template id: ${payload.templateId}`);

      // WHY: compared with the resolved parent, the one the user saw; a stored parent that reads as none is left
      // alone by a save that keeps none.
      const isParentChanged = payload.parentId !== undefined && payload.parentId !== existing.parentId;
      if (isParentChanged && payload.parentId) {
        await checkParent(tx, id, payload.parentId, "not-found.decks.update.parent");
      }

      // INVARIANT: a save with nothing changed writes nothing, so the update time moves only with an edit.
      // Twin of Rust `update_deck`.
      const isUnchanged =
        existing.title === payload.title &&
        (existing.notes ?? null) === (payload.notes ?? null) &&
        (existing.description ?? null) === (payload.description ?? null) &&
        existing.algorithmId === payload.algorithmId &&
        existing.templateId === payload.templateId &&
        !isParentChanged;
      if (isUnchanged) return existing;

      // INVARIANT: a move out of a stored cycle also clears the stored parent of the deck that read as the cycle's
      // root, or the root would read below the deck the user moved out from under it. Twin of Rust `update_deck`.
      const cycleRoot = isParentChanged ? await cycleRootAbove(tx, id) : null;
      const now = nowMs();
      await tx.run(
        `UPDATE decks SET title = ?, algorithm_id = ?, template_id = ?, notes = ?, description = ?, updated_at = ?
         WHERE id = ?`,
        [
          payload.title,
          payload.algorithmId,
          payload.templateId,
          payload.notes ?? null,
          payload.description ?? null,
          now,
          id,
        ],
      );
      if (isParentChanged) await tx.run(`UPDATE decks SET parent_id = ? WHERE id = ?`, [payload.parentId ?? null, id]);
      if (cycleRoot) {
        await tx.run(`UPDATE decks SET parent_id = NULL, updated_at = ? WHERE id = ?`, [now, cycleRoot]);
      }

      const result = await getDeck(tx, id);
      if (!result) throw new Error("no row returned");
      return result;
    });
  });
}

/** Deletes the deck and every deck below it, with their entries, cards, and reviews. Twin of Rust `delete_deck`. */
export async function deleteDeck(db: DB, { id }: DeleteDeckData) {
  return throwKnownError("db.delete", async () => {
    await db.transaction(async (tx) => {
      for (const deckId of await subtreeIds(tx, id)) {
        await tx.run(`DELETE FROM reviews WHERE card_id IN (SELECT id FROM cards WHERE deck_id = ?)`, [deckId]);
        await tx.run(`DELETE FROM cards WHERE deck_id = ?`, [deckId]);
        await tx.run(`DELETE FROM entries WHERE deck_id = ?`, [deckId]);
        await tx.run(`DELETE FROM decks WHERE id = ?`, [deckId]);
      }
    });
  });
}
