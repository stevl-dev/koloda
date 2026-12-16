import { DEFAULT_LEARNING_SETTINGS, mintedUuidv7 } from "@koloda/app";
import type { LearningSettings } from "@koloda/app";
import { cardRowSchema, DEFAULT_FSRS_ALGORITHM, DEFAULT_TEMPLATE, reviewRowSchema } from "@koloda/srs";
import type {
  Card,
  InsertAlgorithmData,
  InsertDeckData,
  InsertEntryData,
  InsertTemplateData,
  Review,
  Template,
} from "@koloda/srs";
import { addAlgorithm } from "../lib/algorithms";
import type { DB } from "../lib/db";
import { openDb } from "../lib/db";
import { addDeck } from "../lib/decks";
import { addEntry } from "../lib/entries";
import { applyPendingMigrations } from "../lib/migrate";
import { parseRow } from "../lib/parse-rows";
import { CARD_SELECT, CARDS_WITH_ENTRIES, REVIEW_SELECT } from "../lib/columns";
import { setSettings } from "../lib/settings";
import { addTemplate } from "../lib/templates";

let testDbSeq = 0;

export type TestDb = {
  db: DB;
  close: () => Promise<void>;
};

function toDailyLimitOverride(value: LearningSettings["dailyLimits"]["untouched"] | undefined) {
  if (typeof value === "number") return { value };
  return value ?? {};
}

function cloneTemplateData(template: InsertTemplateData): InsertTemplateData {
  return {
    title: template.title,
    content: {
      fields: template.content.fields.map((field) => ({ ...field })),
      layouts: template.content.layouts.map((layout) => ({
        ...layout,
        items: layout.items.map((item) => ({ ...item })),
      })),
    },
  };
}

async function deleteIdb(name: string) {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve();
  });
}

export async function createTestDb(): Promise<TestDb> {
  const idbName = `koloda-test-${++testDbSeq}-${Date.now()}`;
  const db = await openDb({ idbName });
  await applyPendingMigrations(db);

  return {
    db,
    close: async () => {
      await db.close();
      await deleteIdb(idbName);
    },
  };
}

export async function seedAlgorithm(db: DB, overrides: Partial<InsertAlgorithmData> = {}) {
  return addAlgorithm(db, {
    title: overrides.title ?? "Algorithm",
    content: overrides.content ?? DEFAULT_FSRS_ALGORITHM,
  });
}

export async function seedTemplate(db: DB, overrides: Partial<InsertTemplateData> = {}) {
  const template = cloneTemplateData(DEFAULT_TEMPLATE);

  return addTemplate(db, {
    ...template,
    ...overrides,
    content: overrides.content
      ? {
          fields: overrides.content.fields.map((field) => ({ ...field })),
          layouts: overrides.content.layouts.map((layout) => ({
            ...layout,
            items: layout.items.map((item) => ({ ...item })),
          })),
        }
      : template.content,
  });
}

export async function seedDeck(db: DB, overrides: Partial<InsertDeckData> = {}) {
  const algorithmId = overrides.algorithmId ?? (await seedAlgorithm(db)).id;
  const templateId = overrides.templateId ?? (await seedTemplate(db)).id;

  return addDeck(db, {
    title: overrides.title ?? "Deck",
    algorithmId,
    templateId,
  });
}

export async function seedDeckContext(
  db: DB,
  overrides: {
    algorithm?: Partial<InsertAlgorithmData>;
    template?: Partial<InsertTemplateData>;
    deck?: Partial<InsertDeckData>;
  } = {},
) {
  const algorithm = await seedAlgorithm(db, overrides.algorithm);
  const template = await seedTemplate(db, overrides.template);
  const deck = await seedDeck(db, {
    ...overrides.deck,
    algorithmId: overrides.deck?.algorithmId ?? algorithm.id,
    templateId: overrides.deck?.templateId ?? template.id,
  });

  return { algorithm, template, deck };
}

export const MISSING_ID = "01900000-0000-7000-8000-0000000f423f";

export function createCardContent(template: Pick<Template, "content">, overrides: Record<string, string> = {}) {
  return Object.fromEntries(
    template.content.fields.map((field) => [
      field.id.toString(),
      { text: overrides[field.id.toString()] ?? `${field.title} value` },
    ]),
  );
}

/** The progress columns a test card may start with, by `Card` field. */
const CARD_PROGRESS_COLUMNS = {
  state: "state",
  dueAt: "due_at",
  stability: "stability",
  stabilityFast: "stability_fast",
  difficulty: "difficulty",
  scheduledDays: "scheduled_days",
  learningSteps: "learning_steps",
  reps: "reps",
  lapses: "lapses",
  lastReviewedAt: "last_reviewed_at",
} as const;

type CardProgressFields = Partial<Pick<Card, keyof typeof CARD_PROGRESS_COLUMNS>>;

export async function getTestCard(db: DB, id: Card["id"]) {
  return parseRow(cardRowSchema, await db.get(`SELECT ${CARD_SELECT} FROM ${CARDS_WITH_ENTRIES} WHERE c.id = ?`, [id]));
}

/**
 * Adds an entry and returns its first card, with the given progress written onto it. No write takes a card's
 * progress, so the progress is set with plain SQL.
 */
export async function addCard(db: DB, data: InsertEntryData & CardProgressFields): Promise<Card> {
  const { deckId, templateId, content, sourceId, ...progress } = data;
  const entry = await addEntry(db, { deckId, templateId, content, sourceId });
  const row = await db.get("SELECT id FROM cards WHERE entry_id = ? ORDER BY created_at, id LIMIT 1", [entry.id]);
  const id = String(row?.id);
  for (const [field, column] of Object.entries(CARD_PROGRESS_COLUMNS)) {
    const value = progress[field as keyof CardProgressFields];
    if (value === undefined) continue;
    await db.run(`UPDATE cards SET ${column} = ? WHERE id = ?`, [value instanceof Date ? value.getTime() : value, id]);
  }
  return getTestCard(db, id);
}

// Learning rows the delete guards must fail closed on: one that does not parse, one that parses but fails a rule.
// Written raw, since `setSettings` rejects both. Twin of Rust `invalid_learning_rows`.
export const INVALID_LEARNING_ROWS: [string, string][] = [
  ["does not parse", JSON.stringify({ dayStartsAt: 42 })],
  ["does not validate", JSON.stringify({ ...DEFAULT_LEARNING_SETTINGS, dayStartsAt: "not-a-time" })],
];

export async function storeLearningRow(db: DB, content: string) {
  await db.run("INSERT INTO settings (name, content, created_at) VALUES (?, ?, ?)", ["learning", content, Date.now()]);
}

export async function seedLearningSettings(
  db: DB,
  defaults: LearningSettings["defaults"],
  overrides: Partial<LearningSettings> = {},
) {
  const content = {
    ...DEFAULT_LEARNING_SETTINGS,
    ...overrides,
    defaults,
    dailyLimits: {
      ...DEFAULT_LEARNING_SETTINGS.dailyLimits,
      ...overrides.dailyLimits,
      untouched: {
        ...DEFAULT_LEARNING_SETTINGS.dailyLimits.untouched,
        ...toDailyLimitOverride(overrides.dailyLimits?.untouched),
      },
      learn: {
        ...DEFAULT_LEARNING_SETTINGS.dailyLimits.learn,
        ...toDailyLimitOverride(overrides.dailyLimits?.learn),
      },
      review: {
        ...DEFAULT_LEARNING_SETTINGS.dailyLimits.review,
        ...toDailyLimitOverride(overrides.dailyLimits?.review),
      },
    },
  } satisfies LearningSettings;

  return setSettings(db, { name: "learning", content });
}

export async function insertReview(db: DB, review: Omit<Review, "id">) {
  const rowId = mintedUuidv7();
  await db.run(
    `INSERT INTO reviews (id, card_id, rating, state, due_at, last_reviewed_at, reviewed_at, stability,
                          stability_fast, difficulty, scheduled_days, learning_steps, time, is_ignored, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      rowId,
      review.cardId,
      review.rating,
      review.state,
      review.dueAt,
      review.lastReviewedAt,
      review.reviewedAt,
      review.stability,
      review.stabilityFast,
      review.difficulty,
      review.scheduledDays,
      review.learningSteps,
      review.time,
      review.isIgnored,
      review.createdAt,
    ],
  );
  const result = await db.get(`SELECT ${REVIEW_SELECT} FROM reviews WHERE id = ? LIMIT 1`, [rowId]);
  return parseRow(reviewRowSchema, result);
}

export async function insertReviewFor(db: DB, cardId: string) {
  return insertReview(db, {
    cardId,
    rating: 3,
    state: 2,
    dueAt: new Date("2026-01-15T09:00:00.000Z"),
    lastReviewedAt: new Date("2026-01-05T09:00:00.000Z"),
    reviewedAt: new Date("2026-01-10T08:59:00.000Z"),
    stability: 7.5,
    stabilityFast: 2.5,
    difficulty: 3.25,
    scheduledDays: 0.25,
    learningSteps: 2,
    time: 4200,
    isIgnored: false,
    createdAt: new Date("2026-01-10T09:00:00.000Z"),
  });
}

export function isForeignKeyError(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return /FOREIGN KEY constraint failed/i.test(message);
}
