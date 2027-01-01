import { DEFAULT_LEARNING_SETTINGS } from "@koloda/app";
import { calculateTodaysReviewTotals, DEFAULT_FSRS_ALGORITHM } from "@koloda/srs";
import type { Card, LessonAmounts, LessonData, LessonsResult, LessonTemplate } from "@koloda/srs";
import { atom } from "jotai";
import { openLessonAtom } from "./lesson-actions";
import { LESSON_PROGRESS_STATES } from "./lesson-reducer";
import { lessonPhaseAtom } from "./lesson-selectors";
import { lessonStateAtom } from "./lesson-store";
import type { LessonSessionQueries } from "./use-lesson-session-core";

/**
 * The intro lesson's stand-in for a host: built-in cards held in memory.
 * It feeds the same lesson session as a real host, so grades and learn-ahead work unchanged,
 * and it never reaches the database, today's totals, or sync.
 */

export type IntroCardText = {
  front: string;
  back: string;
};

export type LessonIntroHost = {
  queries: LessonSessionQueries;
  skipToDueDates: () => void;
};

const INTRO_DECK_ID = "01a08376-dc00-7000-8000-00000000f001";
const INTRO_TEMPLATE_ID = "01a08376-dc00-7000-8000-00000000f002";
const INTRO_ALGORITHM_ID = "01a08376-dc00-7000-8000-00000000f003";
const INTRO_FRONT_FIELD_ID = "01a08376-dc00-7000-8000-00000000f004";
const INTRO_BACK_FIELD_ID = "01a08376-dc00-7000-8000-00000000f005";
const INTRO_LAYOUT_ID = "01a08376-dc00-7000-8000-00000000f006";

// WHY: short enough that only a card graded "Again" (a one-minute step) comes back within the first pass;
// the others wait for the second pass.
const INTRO_LEARN_AHEAD_LIMIT: [number, number] = [0, 5];

const INTRO_TEMPLATE: LessonTemplate = {
  id: INTRO_TEMPLATE_ID,
  layouts: [
    {
      id: INTRO_LAYOUT_ID,
      items: [
        {
          operation: "display",
          field: { id: INTRO_FRONT_FIELD_ID, title: "", type: "text", isRequired: true },
        },
        {
          operation: "reveal",
          field: { id: INTRO_BACK_FIELD_ID, title: "", type: "text", isRequired: true },
        },
      ],
    },
  ],
};

const INTRO_LESSON_DATA_BASE: Omit<LessonData, "cards"> = {
  decks: [
    {
      id: INTRO_DECK_ID,
      title: "",
      algorithmId: INTRO_ALGORITHM_ID,
      templateId: INTRO_TEMPLATE_ID,
      parentId: null,
      createdAt: new Date(0),
      updatedAt: null,
    },
  ],
  templates: [INTRO_TEMPLATE],
  algorithms: [{ id: INTRO_ALGORITHM_ID, content: DEFAULT_FSRS_ALGORITHM }],
};

let hostCount = 0;

function introCardId(index: number) {
  return `01a08376-dc00-7000-8000-${(0xf100 + index).toString(16).padStart(12, "0")}`;
}

function createIntroCard(text: IntroCardText, index: number): Card {
  return {
    id: introCardId(index),
    // WHY: each intro card is its own entry; the entry id reuses the card id, as the V26 migration does.
    entryId: introCardId(index),
    layoutId: INTRO_LAYOUT_ID,
    clozeNumber: 0,
    deckId: INTRO_DECK_ID,
    templateId: INTRO_TEMPLATE_ID,
    content: {
      [INTRO_FRONT_FIELD_ID]: { text: text.front },
      [INTRO_BACK_FIELD_ID]: { text: text.back },
    },
    tags: [],
    state: 0,
    dueAt: null,
    stability: 0,
    stabilityFast: 0,
    difficulty: 0,
    scheduledDays: 0,
    learningSteps: 0,
    reps: 0,
    lapses: 0,
    lastReviewedAt: null,
    isSuspended: false,
    createdAt: new Date(0),
    updatedAt: null,
  };
}

function lessonTypeOf(card: Card) {
  return LESSON_PROGRESS_STATES[card.state as keyof typeof LESSON_PROGRESS_STATES];
}

function isDue(card: Card) {
  return card.dueAt == null || card.dueAt.getTime() <= Date.now();
}

function earlierBy(date: Date | null, ms: number) {
  return date && new Date(date.getTime() - ms);
}

function createLessonIntroHost(texts: IntroCardText[]): LessonIntroHost {
  // WHY: every intro run gets its own query keys, so a replay never reads the last run's cached cards.
  const run = ++hostCount;
  const cards = texts.map(createIntroCard);
  // WHY: part of every key, so the second pass reads the cards as they are after the skip, not a cached first pass.
  let pass = 0;
  const learningSettings = {
    id: 0,
    name: "learning",
    content: { ...DEFAULT_LEARNING_SETTINGS, learnAheadLimit: INTRO_LEARN_AHEAD_LIMIT },
    createdAt: new Date(0),
    updatedAt: null,
  };

  const queries: LessonSessionQueries = {
    getSettingsQuery: (name) => ({
      // INVARIANT: keys start with "lesson-intro", which no real query key does, so a cache refresh
      // of real data never touches the intro and a real lesson never reads intro data.
      queryKey: ["lesson-intro", run, pass, "settings", name],
      queryFn: async () => (name === "learning" ? learningSettings : null) as never,
    }),
    getTodayReviewTotalsQuery: () => ({
      queryKey: ["lesson-intro", run, pass, "today-review-totals"],
      queryFn: () =>
        calculateTodaysReviewTotals(learningSettings.content, { untouched: 0, learn: 0, review: 0, total: 0 }),
    }),
    getLessonsQuery: () => ({
      queryKey: ["lesson-intro", run, pass, "lessons"],
      queryFn: async (): Promise<LessonsResult> => {
        const total: LessonAmounts = { untouched: 0, learn: 0, review: 0, total: 0 };
        for (const card of cards.filter(isDue)) {
          total[lessonTypeOf(card)]++;
          total.total++;
        }
        return { total, decks: [], tags: [], nextDueAt: null };
      },
    }),
    getLessonDataQuery: ({ amounts }) => ({
      queryKey: ["lesson-intro", run, pass, "data", amounts],
      queryFn: async (): Promise<LessonData | null> => {
        const taken = { untouched: 0, learn: 0, review: 0 };
        const picked = cards.filter((card) => {
          if (!isDue(card)) return false;
          const type = lessonTypeOf(card);
          if (taken[type] >= amounts[type]) return false;
          taken[type]++;
          return true;
        });
        // INVARIANT: loaders return null when no cards match, never an empty payload (LessonData).
        if (!picked.length) return null;
        return { ...INTRO_LESSON_DATA_BASE, cards: structuredClone(picked) };
      },
    }),
    submitLessonResultMutation: () => ({
      mutationFn: async ({ card: progress }) => {
        const index = cards.findIndex(({ id }) => id === progress.id);
        if (index !== -1) cards[index] = { ...cards[index], ...progress };
      },
    }),
  };

  // WHY: moving each card's review times back until it is due stands in for time passing. The scheduler keeps the
  // real clock, so the grade buttons preview from each card's due date. A card already due stays as it is.
  const skipToDueDates = () => {
    pass++;
    const now = Date.now();
    for (const [index, card] of cards.entries()) {
      const ahead = (card.dueAt?.getTime() ?? now) - now;
      if (ahead <= 0) continue;
      cards[index] = {
        ...card,
        dueAt: earlierBy(card.dueAt, ahead),
        lastReviewedAt: earlierBy(card.lastReviewedAt, ahead),
      };
    }
  };

  return { queries, skipToDueDates };
}

export const lessonIntroHostAtom = atom<LessonIntroHost | null>(null);

export const openLessonIntroAtom = atom(null, (get, set, texts: IntroCardText[]) => {
  // INVARIANT: never swap the host under an open lesson; its session would switch to other data mid-run.
  if (get(lessonPhaseAtom) !== "closed") return;
  set(lessonIntroHostAtom, createLessonIntroHost(texts));
  set(openLessonAtom, { type: "total", introPass: "first" });
});

export const continueLessonIntroAtom = atom(null, (get, set) => {
  const before = get(lessonStateAtom);
  set(lessonStateAtom, ["introSecondPassStarted"]);
  // INVARIANT: the reducer decides whether the second pass starts; move the cards only when it did.
  if (get(lessonStateAtom) !== before) get(lessonIntroHostAtom)?.skipToDueDates();
});
