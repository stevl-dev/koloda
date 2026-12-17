import { AppError } from "@koloda/app";
import type { Modify, TypedAnswerSettings } from "@koloda/app";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { z } from "zod";
import type { LessonAlgorithm } from "./algorithms";
import { updateCardProgressSchema } from "./cards";
import type { Card, UpdateCardProgress } from "./cards";
import type { Deck } from "./decks";
import { insertReviewSchema } from "./reviews";
import type { InsertReviewData } from "./reviews";
import type { Template, TemplateField, TemplateLayout, TemplateLayoutItem } from "./templates";

export const LESSON_TYPES = ["untouched", "learn", "review", "total"] as const;

export const LESSON_TYPE_LABELS: Record<LessonType, MessageDescriptor> = {
  untouched: msg`lesson.init.labels.untouched`,
  learn: msg`lesson.init.labels.learn`,
  review: msg`lesson.init.labels.review`,
  total: msg`lesson.init.labels.total`,
} as const;

export type LessonType = (typeof LESSON_TYPES)[number];

export const lessonDeckSchema = z.object({
  id: z.uuid(),
  title: z.string(),
  // WHY: the resolved parent, as `Deck.parentId`; the amounts count this deck and every deck below it.
  parentId: z.uuid().nullable(),
  untouched: z.coerce.number(),
  learn: z.coerce.number(),
  review: z.coerce.number(),
  total: z.coerce.number(),
});

export type LessonDeck = z.infer<typeof lessonDeckSchema>;

export type LessonsResult = {
  total: LessonAmounts;
  decks: LessonDeck[];
  /** The tags of the cards in the deck scope, whatever the tag filter (`libraryTags`). */
  tags: string[];
  // WHY: the soonest a learn or review card not yet due comes due, so an empty Dashboard can say when to come back.
  nextDueAt: Date | null;
};

export type LessonTableRow = LessonAmounts & {
  id: Deck["id"] | null;
  title: string | null;
  parentId?: Deck["id"] | null;
};

export function toLessonTableRows({ total, decks }: LessonsResult): LessonTableRow[] {
  // WHY: Aggregate stays first to match the old UNION ALL … ORDER BY id NULLS FIRST shape.
  // LessonsTable pins row "0"; do not move the total row to the end.
  return [{ id: null, title: null, ...total }, ...decks];
}

/** `tag` keeps only the cards whose entry carries it or a child of it (`isTagMatch`). */
export type LessonFilters = { deckIds?: Deck["id"][]; tag?: string };

export type LessonAmounts = Record<LessonType, number>;

// INVARIANT: twin of Rust `LessonAmounts::validate`: the three draw amounts must be non-negative.
// WHY: `total` is derived from them, so it is not checked.
export function validateLessonAmounts({ untouched, learn, review }: LessonAmounts) {
  for (const amount of [untouched, learn, review]) {
    if (amount < 0) throw new AppError("validation.lessons.amounts.negative");
  }
}

type TypedAnswerSegmentKind = "same" | "wrong" | "extra" | "missing";

// INVARIANT: segments read in typed order; a `missing` segment holds the correct value's text at its place.
export type TypedAnswerSegment = { text: string; kind: TypedAnswerSegmentKind };

export type TypedAnswerResult = { isMatch: boolean; segments: TypedAnswerSegment[] };

type TypedAnswerToken = { text: string; key: string };

type TypedAnswerStep =
  | { kind: "same" | "wrong" | "extra"; typedIndex: number }
  | { kind: "missing"; correctIndex: number };

// WHY: the alignment table is typed length × correct length; past this an answer is marked wrong as a whole,
// so a pasted page cannot stall a lesson.
const TYPED_ANSWER_MAX_CELLS = 1_000_000;

const PUNCTUATION = /^\p{P}$/u;
const WHITESPACE = /^\s$/u;
const COMBINING_MARKS = /\p{M}/gu;

// INVARIANT: an empty key means the options ignore the character entirely, so it never carries a mark.
function typedAnswerCharKey(char: string, options: TypedAnswerSettings) {
  if (!options.matchPunctuation && PUNCTUATION.test(char)) return "";
  if (!options.matchInnerWhitespace && WHITESPACE.test(char)) return "";
  let key = options.matchCase ? char : char.toLowerCase();
  if (!options.matchAccents) key = key.normalize("NFD").replace(COMBINING_MARKS, "");
  return key;
}

function tokenizeTypedAnswer(value: string, options: TypedAnswerSettings): TypedAnswerToken[] {
  const texts = options.diff === "word" ? (value.match(/\s+|\S+/gu) ?? []) : Array.from(value);
  return texts.map((text) => ({
    text,
    key: Array.from(text, (char) => typedAnswerCharKey(char, options)).join(""),
  }));
}

// Levenshtein alignment over the tokens the options do not ignore, read back from the end:
// a diagonal step is `same` or `wrong`, a step that consumes only typed is `extra`, only correct is `missing`.
function alignTypedAnswer(typed: TypedAnswerToken[], correct: TypedAnswerToken[]): TypedAnswerStep[] {
  const a = typed.flatMap((token, index) => (token.key ? [index] : []));
  const b = correct.flatMap((token, index) => (token.key ? [index] : []));
  const width = b.length + 1;
  const cost = new Uint32Array((a.length + 1) * width);
  for (let i = 0; i <= a.length; i++) cost[i * width] = i;
  for (let j = 0; j <= b.length; j++) cost[j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const substitution = typed[a[i - 1]].key === correct[b[j - 1]].key ? 0 : 1;
      cost[i * width + j] = Math.min(
        cost[(i - 1) * width + j - 1] + substitution,
        cost[(i - 1) * width + j] + 1,
        cost[i * width + j - 1] + 1,
      );
    }
  }

  const steps: TypedAnswerStep[] = [];
  let i = a.length;
  let j = b.length;
  while (i > 0 || j > 0) {
    const here = cost[i * width + j];
    if (i > 0 && j > 0) {
      const isSame = typed[a[i - 1]].key === correct[b[j - 1]].key;
      if (here === cost[(i - 1) * width + j - 1] + (isSame ? 0 : 1)) {
        steps.push({ kind: isSame ? "same" : "wrong", typedIndex: a[i - 1] });
        i--;
        j--;
        continue;
      }
    }
    if (i > 0 && here === cost[(i - 1) * width + j] + 1) {
      steps.push({ kind: "extra", typedIndex: a[i - 1] });
      i--;
    } else {
      steps.push({ kind: "missing", correctIndex: b[j - 1] });
      j--;
    }
  }
  return steps.reverse();
}

function pushTypedAnswerSegment(segments: TypedAnswerSegment[], text: string, kind: TypedAnswerSegmentKind) {
  const last = segments.at(-1);
  if (last?.kind === kind) last.text += text;
  else segments.push({ text, kind });
}

// INVARIANT: the one comparison of a typed answer for every host (LESSON-SESSION.md §Field Operations).
// Surrounding whitespace never counts; the options decide what else does, for the verdict and the marks alike.
export function diffTypedAnswer(typed: string, correct: string, options: TypedAnswerSettings): TypedAnswerResult {
  const typedText = typed.trim().normalize("NFC");
  const typedTokens = tokenizeTypedAnswer(typedText, options);
  const correctTokens = tokenizeTypedAnswer(correct.trim().normalize("NFC"), options);
  const keyOf = (tokens: TypedAnswerToken[]) => tokens.map((token) => token.key).join("");
  const isMatch = keyOf(typedTokens) === keyOf(correctTokens);

  if (isMatch || options.diff === "off" || typedTokens.length * correctTokens.length > TYPED_ANSWER_MAX_CELLS) {
    return { isMatch, segments: typedText ? [{ text: typedText, kind: isMatch ? "same" : "wrong" }] : [] };
  }

  // WHY: typed tokens the options ignore are not in the alignment; they show unmarked at their place.
  const segments: TypedAnswerSegment[] = [];
  let nextTyped = 0;
  const flushTypedUpTo = (end: number) => {
    for (; nextTyped < end; nextTyped++) pushTypedAnswerSegment(segments, typedTokens[nextTyped].text, "same");
  };
  for (const step of alignTypedAnswer(typedTokens, correctTokens)) {
    if (step.kind === "missing") {
      pushTypedAnswerSegment(segments, correctTokens[step.correctIndex].text, "missing");
      continue;
    }
    flushTypedUpTo(step.typedIndex);
    pushTypedAnswerSegment(segments, typedTokens[step.typedIndex].text, step.kind);
    nextTyped = step.typedIndex + 1;
  }
  flushTypedUpTo(typedTokens.length);
  return { isMatch, segments };
}

export type LessonTemplateLayoutItem = Modify<TemplateLayoutItem, { field?: TemplateField }>;

export type LessonTemplateLayout = { id: TemplateLayout["id"]; items: LessonTemplateLayoutItem[] };

// The lesson session consumes `layouts` only; titles and timestamps stay on the admin `Template`.
// Twin of Rust `LessonTemplate` (`domain/lessons.rs`).
export type LessonTemplate = Modify<Pick<Template, "id">, { layouts: LessonTemplateLayout[] }>;

export type GetLessonDataParams = {
  filters: LessonFilters;
  amounts: LessonAmounts;
};

// INVARIANT: loaders return `LessonData | null` when no cards match — never an empty payload.
export type LessonData = {
  cards: Card[];
  decks: Deck[];
  templates: LessonTemplate[];
  algorithms: LessonAlgorithm[];
};

export type LessonResultData = {
  card: UpdateCardProgress;
  review: InsertReviewData;
};

// INVARIANT: twin of Rust `LessonResultData::validate`, in its order: the card's fields, the review's fields, then
// their link. A submit with a bad field and a broken link reports the field's code on both hosts.
export function parseLessonResult({ card, review }: LessonResultData): LessonResultData {
  const progress = updateCardProgressSchema.parse(card);
  const reviewData = insertReviewSchema.parse(review);
  if (progress.id !== reviewData.cardId) throw new AppError("validation.lessons.result.card-review-mismatch");
  return { card: progress, review: reviewData };
}

export function convertTemplateToLessonTemplate(template: Pick<Template, "id" | "content">): LessonTemplate {
  const layouts = template.content.layouts.map(({ id, items }) => ({
    id,
    items: items.map((item) => ({ ...item, field: template.content.fields.find((x) => x.id === item.field) })),
  }));
  return { id: template.id, layouts };
}

/** The layout items a card is studied with: its own layout's (ENTRIES.md §Cards of an Entry). */
export function getLessonLayoutItems(
  template: LessonTemplate,
  card: Pick<Card, "layoutId">,
): LessonTemplateLayoutItem[] {
  // WHY: a template keeps the layouts its cards use (TEMPLATES.md §Locking), so the fallback to the first layout
  // only shows a card that a sync delivered before its template's edit, rather than an empty card.
  const layout = template.layouts.find(({ id }) => id === card.layoutId) ?? template.layouts[0];
  return layout?.items ?? [];
}
