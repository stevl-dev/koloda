import { timestampsValidation } from "@koloda/app";
import { Rating, State } from "ts-fsrs";
import { z } from "zod";
import type { Algorithm, LessonAlgorithm } from "./algorithms";
import { createFSRSScheduler } from "./algorithms-fsrs";
import type { FSRSCard, FSRSRevlog, FSRSScheduler } from "./algorithms-fsrs";
import { deckValidation } from "./decks";
import { entryContentSchema, entryTagsSchema } from "./entries";
import type { ProgressFieldValues } from "./progress";
import { CARDS_PROGRESS_FIELD_CODES, validateProgressFields } from "./progress";
import { templateValidation } from "./templates";

// WHY: a card stores its entry, its layout, its deck (a fixed copy of the entry's), and its scheduling; the
// template and content are its entry's, joined on every read (docs/decisions/FIXED-CARD-PARENTS.md).
const cardFieldsSchema = z.object({
  id: z.uuid(),
  entryId: z.uuid(),
  layoutId: z.string(),
  clozeNumber: z.number().int().nonnegative(),
  deckId: deckValidation.shape.id,
  templateId: templateValidation.shape.id,
  content: entryContentSchema,
  tags: entryTagsSchema,
  state: z.int().default(0),
  dueAt: z.nullable(z.date()).default(null),
  // INVARIANT: desktop Card is `f64`; untouched is 0. Do not make these nullable.
  stability: z.number().default(0),
  stabilityFast: z.number().default(0),
  difficulty: z.number().default(0),
  // WHY: fractional — FSRS-7 schedules sub-day steps as parts of a day.
  scheduledDays: z.number().default(0),
  learningSteps: z.int().default(0),
  reps: z.int().default(0),
  lapses: z.int().default(0),
  lastReviewedAt: z.nullable(z.date()).default(null),
  isSuspended: z.boolean().default(false),
});

function refineCardProgress(data: ProgressFieldValues, ctx: z.RefinementCtx) {
  validateProgressFields(data, CARDS_PROGRESS_FIELD_CODES, ctx);
}

export const cardValidation = cardFieldsSchema.superRefine(refineCardProgress);

export const cardRowSchema = cardFieldsSchema.safeExtend(timestampsValidation.shape).superRefine(refineCardProgress);

// WHY: row type is the schema output, so defaulted FSRS fields are required numbers.
// `updatedAt` is the entry's last content change.
export type Card = z.infer<typeof cardRowSchema>;

/** `withSubdecks` also reads the cards of every deck below `deckId`. */
export type GetCardsParams = { deckId: Card["deckId"]; withSubdecks?: boolean };

// Mirrors koloda `UpdateCardProgress` + its `validate`: exactly the progress columns the
// lesson submit updates. INVARIANT: fields are required (no zod defaults) — a missing
// field must reject the way serde does on desktop. Rust `due_at` is a required timestamp
// — FSRS always supplies `due` — while `Card.dueAt` stays nullable for untouched rows.
export const updateCardProgressSchema = z
  .object({
    id: z.uuid(),
    dueAt: z.date(),
    state: z.int(),
    stability: z.number(),
    stabilityFast: z.number(),
    difficulty: z.number(),
    scheduledDays: z.number(),
    learningSteps: z.int(),
    reps: z.int(),
    lapses: z.int(),
    lastReviewedAt: z.date().nullable(),
  })
  .superRefine(refineCardProgress);

export type UpdateCardProgress = z.infer<typeof updateCardProgressSchema>;

export type CardGrade = {
  card: FSRSCard;
  revlog: FSRSRevlog;
};

const CARD_GRADES = [Rating.Again, Rating.Hard, Rating.Good, Rating.Easy] as const;

export function getCardGrades(card: Card, algorithm: Pick<Algorithm, "content"> | LessonAlgorithm): CardGrade[] {
  const scheduler = createFSRSScheduler(algorithm.content);
  // WHY: a clock set back can be before the card's last review, and ts-fsrs refuses that. Such a grade counts as given at
  // the last review, with no time passed, as the optimizer's replay counts it.
  const now = new Date(Math.max(Date.now(), card.lastReviewedAt?.getTime() ?? 0));
  const preview = [...scheduler.preview({ card: createFSRSCard(scheduler, card, now), now })];
  return CARD_GRADES.map((grade) => {
    const item = preview.find((candidate) => candidate.grade === grade);
    if (!item) throw new Error(`ts-fsrs preview has no grade ${grade}`);
    return { card: item.card, revlog: item.revlog };
  });
}

const SCHEDULE_STATUSES = {
  [State.New]: "new",
  [State.Learning]: "learning",
  [State.Relearning]: "learning",
  [State.Review]: "review",
} as const;

function createFSRSCard(scheduler: FSRSScheduler, card: Card, now: Date): FSRSCard {
  // WHY: an untouched row has no due date; a ts-fsrs card needs one, and a new card is due now.
  if (card.dueAt === null) return scheduler.newCard({ now, cardId: card.id });
  return {
    cardId: card.id,
    state: card.state as FSRSCard["state"],
    // INVARIANT: not stored; no middleware here adds a status beyond the one each state maps to.
    scheduleStatus: SCHEDULE_STATUSES[card.state as FSRSCard["state"]],
    dueAt: card.dueAt,
    lastReviewAt: card.lastReviewedAt,
    stability: card.stability,
    stabilityFast: card.stabilityFast,
    difficulty: card.difficulty,
    scheduledDays: card.scheduledDays,
    learningStep: card.learningSteps,
    reps: card.reps,
    lapses: card.lapses,
  };
}

export function createCardFromCardFSRS(card: Card, input: FSRSCard): Card {
  return { ...card, ...createUpdateCardProgress(card.id, input) };
}

export function createUpdateCardProgress(cardId: Card["id"], input: FSRSCard): UpdateCardProgress {
  const {
    state,
    dueAt,
    stability,
    stabilityFast,
    difficulty,
    scheduledDays,
    learningStep,
    reps,
    lapses,
    lastReviewAt,
  } = input;
  return {
    id: cardId,
    state,
    dueAt,
    stability,
    stabilityFast,
    difficulty,
    scheduledDays,
    learningSteps: learningStep,
    reps,
    lapses,
    lastReviewedAt: lastReviewAt,
  };
}

export type ResetCardProgressData = { id: Card["id"] };
export type ResetCardsProgressData = { ids: Card["id"][] };
export type SetCardsDueDateData = { cards: { id: Card["id"]; dueAt: Date }[] };
export type SetCardsSuspendedData = { ids: Card["id"][]; isSuspended: boolean };
