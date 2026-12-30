import type { UpdateData } from "@koloda/app";
import { timestampsValidation } from "@koloda/app";
import { z } from "zod";
import { optionalDeckDescriptionSchema, optionalEntityNotesSchema, requiredEntityTitleSchema } from "@koloda/app";

export const deckValidation = z.object({
  id: z.uuid(),
  title: requiredEntityTitleSchema,
  notes: optionalEntityNotesSchema,
  description: optionalDeckDescriptionSchema,
  algorithmId: z.uuid({ message: "validation.decks.algorithm" }),
  templateId: z.uuid({ message: "validation.decks.template" }),
});

// INVARIANT: `parentId` is the resolved parent the repos read, never the stored one: null for a root, an orphan,
// or the deck that breaks a cycle (`DECK_TREE_CTES` in `@koloda/db-sqlite` `lib/decks.ts`).
export const deckRowSchema = deckValidation
  .extend({ parentId: z.uuid().nullable() })
  .extend(timestampsValidation.shape);

export type Deck = z.infer<typeof deckRowSchema>;

export const deckWithOnlyTitleSchema = deckValidation.pick({ id: true, title: true });

export type DeckWithOnlyTitle = z.infer<typeof deckWithOnlyTitleSchema>;

const parentIdSchema = z.uuid({ message: "validation.decks.parent" }).nullable().optional();

// WHY: a missing or null `parentId` adds the deck at the root.
export const insertDeckSchema = deckValidation
  .omit({ id: true, notes: true, description: true })
  .extend({ parentId: parentIdSchema });

export type InsertDeckData = z.infer<typeof insertDeckSchema>;

// WHY: unlike the other values, `parentId` is a patch: missing keeps the parent, so a form without a parent picker
// (the phone's) never moves a deck; null moves it to the root. Twin of Rust `UpdateDeckValues`.
export const updateDeckSchema = deckValidation.omit({ id: true }).extend({ parentId: parentIdSchema });

export type UpdateDeckValues = z.input<typeof updateDeckSchema>;

export type UpdateDeckData = UpdateData<Deck, "id", UpdateDeckValues>;

export type DeleteDeckData = Pick<Deck, "id">;

/** What deleting a deck removes: the deck with every deck below it, and their cards. Twin of Rust `DeckSubtreeTotals`. */
export const deckSubtreeTotalsSchema = z.object({
  // INVARIANT: counts the deck itself, so it is 0 only for a deck that does not exist.
  decks: z.coerce.number(),
  cards: z.coerce.number(),
});

export type DeckSubtreeTotals = z.infer<typeof deckSubtreeTotalsSchema>;
