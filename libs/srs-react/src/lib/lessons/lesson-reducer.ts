import { calculateInitialLessonAmounts } from "@koloda/app";
import type { LearningSettings } from "@koloda/app";
import type { ReducerAction } from "@koloda/core-react";
import { dispatchReducerAction } from "@koloda/core-react";
import {
  createCardFromCardFSRS,
  createReviewFromReviewFSRS,
  createUpdateCardProgress,
  getCardGrades,
  getLessonLayoutItems,
} from "@koloda/srs";
import type {
  Card,
  CardGrade,
  Deck,
  InsertReviewData,
  LessonData,
  LessonFilters,
  LessonsResult,
  LessonTemplate,
  LessonTemplateLayoutItem,
  LessonType,
  TodaysReviewTotals,
  UpdateCardProgress,
} from "@koloda/srs";
import { addHours, addMinutes } from "date-fns";
import { produce } from "immer";

/**
 * Card and review records come from `@koloda/srs`. This reducer only sequences the session.
 * Phase changes go through the handlers in `actions`. Do not set `phase` from a component.
 */

export type LessonAtomValue = {
  type: LessonType;
  deckId?: Deck["id"] | null;
  // Only the cards whose entry carries this tag or a child of it (LESSONS.md §Narrowing to a Tag).
  tag?: string;
  // INVARIANT: an intro lesson runs on the intro host's in-memory cards, never on the host's data.
  // Its second pass shows those cards again, each as if its due date had come.
  introPass?: "first" | "second";
};

export const LESSON_PROGRESS_STATES = {
  0: "untouched",
  1: "learn",
  2: "review",
  3: "learn",
} as const;

const MAX_REVIEW_TIME_MS = 60 * 60 * 1000;

export type LessonResultUploadStatus = "success" | "error";

/** One graded card's result, waiting to be saved. */
export type LessonUpload = {
  index: number;
  card: UpdateCardProgress;
  review: InsertReviewData;
};

type LessonPhase = "closed" | "preparing" | "configuring" | "loading-cards" | "studying" | "finished";

export type LessonContent = {
  index: number;
  startedAt: number;
  form: {
    data: Record<string, string>;
    firstInputFieldId?: string;
    isSubmitted: boolean;
  };
  card: Card;
  template: LessonTemplate;
  grades: CardGrade[];
};

export type LessonProgress = {
  done: LessonAmounts;
  pending: LessonAmounts;
};

type LessonSetup = {
  filters: LessonFilters;
  available: LessonsResult["total"];
  // The tags a lesson in the request's decks can be on, whatever its tag.
  tags: LessonsResult["tags"];
  reviewTotals: TodaysReviewTotals["reviewTotals"];
  dailyLimits: TodaysReviewTotals["dailyLimits"];
  amounts: LessonAmounts;
  learnAheadLimit: LearningSettings["learnAheadLimit"] | undefined;
};

type LessonSession = {
  learnAheadLimit: LearningSettings["learnAheadLimit"] | undefined;
  data: LessonData;
  content: LessonContent | null;
  progress: LessonProgress;
  // WHY: keyed by card, so a card graded again after learn-ahead keeps only its last due date.
  dueAtByCard: Record<Card["id"], number>;
};

// INVARIANT: request is the only open source of truth. setup is a per-open
// query snapshot; session is the in-memory study sequence. Do not add a
// parallel open flag or cache query results outside these snapshots.
export type LessonReducerState = {
  phase: LessonPhase;
  request: LessonAtomValue | null;
  setup: LessonSetup | null;
  session: LessonSession | null;
  loadError: unknown;
  isTerminationRequested: boolean;
  upload: {
    queue: LessonUpload[];
    log: Record<number, LessonResultUploadStatus>;
  };
};

type LessonAmounts = Record<LessonType, number>;

/** Session-only stand-in when loaders return no cards (`null` / `None`). Not a persistence payload. */
export const EMPTY_LESSON_DATA: LessonData = {
  cards: [],
  decks: [],
  templates: [],
  algorithms: [],
};

export const lessonReducerDefault: LessonReducerState = {
  phase: "closed",
  request: null,
  setup: null,
  session: null,
  loadError: null,
  isTerminationRequested: false,
  upload: {
    queue: [],
    log: {},
  },
};

const actions = {
  open,
  initialize,
  amountUpdated,
  tagChosen,
  setupSubmitted,
  lessonDataReceived,
  lessonDataFailed,
  prepareFailed,
  cardSubmitted,
  cardFormUpdated,
  gradeSelected,
  terminationRequested,
  close,
  resultUploaded,
  introSecondPassStarted,
};

function doesRequestMatch(left: LessonAtomValue, right: LessonAtomValue) {
  return (
    left.type === right.type &&
    left.deckId === right.deckId &&
    left.introPass === right.introPass &&
    left.tag === right.tag
  );
}

export function filtersFromRequest(request: LessonAtomValue): LessonFilters {
  return { deckIds: request.deckId ? [request.deckId] : [], ...(request.tag ? { tag: request.tag } : {}) };
}

/** Whether the setup's counts are for the request's tag, so a tag just chosen is not yet waiting for its counts. */
export function isSetupForRequest(setup: Pick<LessonSetup, "filters">, request: LessonAtomValue) {
  return setup.filters.tag === request.tag;
}

function open(draft: LessonReducerState, payload: LessonAtomValue) {
  // INVARIANT: open only starts a closed lesson; repeated opens while active are no-ops.
  if (draft.phase !== "closed") return;

  draft.phase = "preparing";
  draft.request = { ...payload };
}

export type InitializePayload = {
  request: LessonAtomValue;
  learnAheadLimit: LearningSettings["learnAheadLimit"] | undefined;
  lessons: LessonsResult;
  todayReviewTotals: TodaysReviewTotals;
};

function initialize(draft: LessonReducerState, payload: InitializePayload) {
  // INVARIANT: initialize applies during preparing for the active request, and again while configuring once the
  // counts for a newly chosen tag arrive.
  if (!draft.request || !doesRequestMatch(payload.request, draft.request)) return;
  const isRetag = draft.phase === "configuring" && !!draft.setup && !isSetupForRequest(draft.setup, draft.request);
  if (draft.phase !== "preparing" && !isRetag) return;
  // WHY: Strict Mode and stale query results must not reset amounts the user already edited.
  if (draft.setup && !isRetag) return;

  draft.setup = {
    filters: filtersFromRequest(draft.request),
    available: payload.lessons.total,
    tags: payload.lessons.tags,
    reviewTotals: payload.todayReviewTotals.reviewTotals,
    dailyLimits: payload.todayReviewTotals.dailyLimits,
    amounts: calculateInitialLessonAmounts({
      type: draft.request.type,
      available: payload.lessons.total,
      dailyLimits: payload.todayReviewTotals.dailyLimits,
      reviewTotals: payload.todayReviewTotals.reviewTotals,
    }),
    learnAheadLimit: payload.learnAheadLimit,
  };
  // WHY: the intro's second pass has no screen before its cards; the user already chose to continue.
  draft.phase = draft.request.introPass === "second" ? "loading-cards" : "configuring";
}

type AmountUpdatedPayload = {
  type: Exclude<LessonType, "total">;
  value: number;
};

function amountUpdated(draft: LessonReducerState, { type, value }: AmountUpdatedPayload) {
  if (draft.phase !== "configuring" || !draft.setup) return;

  // WHY: react-aria's NumberField commits a cleared field as NaN, which would make Total NaN.
  const amount = Number.isNaN(value) ? 0 : value;
  // INVARIANT: each amount stays between zero and its available count (LESSON-SESSION.md §Init), whatever a host's
  // input lets through.
  draft.setup.amounts[type] = Math.max(0, Math.min(amount, draft.setup.available[type]));
  const { untouched, learn, review } = draft.setup.amounts;
  draft.setup.amounts.total = Number(untouched) + Number(learn) + Number(review);
}

// WHY: the counts and amounts are the old tag's until initialize brings the new tag's, and starting waits for them.
function tagChosen(draft: LessonReducerState, tag: string | null) {
  if (draft.phase !== "configuring" || !draft.request) return;
  if (tag) draft.request.tag = tag;
  else delete draft.request.tag;
}

function setupSubmitted(draft: LessonReducerState) {
  // INVARIANT: setup can only start loading when configuring with a nonzero total, counted for the chosen tag.
  if (draft.phase !== "configuring" || !draft.setup?.amounts.total) return;
  if (!draft.request || !isSetupForRequest(draft.setup, draft.request)) return;

  draft.phase = "loading-cards";
}

function lessonDataReceived(draft: LessonReducerState, payload: LessonData) {
  // INVARIANT: card data becomes the session snapshot once, during loading-cards.
  if (draft.phase !== "loading-cards") return;
  if (draft.session) return;

  draft.loadError = null;

  draft.session = {
    learnAheadLimit: draft.setup?.learnAheadLimit,
    data: payload,
    content: null,
    progress: {
      done: { untouched: 0, learn: 0, review: 0, total: 0 },
      pending: { untouched: 0, learn: 0, review: 0, total: 0 },
    },
    dueAtByCard: {},
  };
  moveToNextCard(draft);
  if (draft.phase === "loading-cards") draft.phase = "studying";
}

function terminalizeLoadError(draft: LessonReducerState, error: unknown) {
  draft.loadError = error;
  draft.isTerminationRequested = false;
  draft.phase = "finished";
}

function lessonDataFailed(draft: LessonReducerState, error: unknown) {
  if (draft.phase !== "loading-cards") return;
  terminalizeLoadError(draft, error);
}

function prepareFailed(draft: LessonReducerState, error: unknown) {
  // INVARIANT: only a blank preparing session. Configuring already has setup the user can dismiss.
  if (draft.phase !== "preparing") return;
  terminalizeLoadError(draft, error);
}

// INVARIANT: lessons and card preview on every host skip a layout item through this, so a card shows one way.
export function isLessonLayoutItemShown({ field, operation }: LessonTemplateLayoutItem, card: Card) {
  if (!field) return false;
  // WHY: typing nothing is the right answer to an empty text field, so its input stays
  // (LESSON-SESSION.md §Field Operations).
  if (operation === "type" && field.type === "text") return true;
  return Boolean(card.content[field.id]?.text.trim());
}

// INVARIANT: the one home for a shown card's starting form; card preview builds its form here too.
export function createLessonCardForm(template: LessonTemplate, card: Card): LessonContent["form"] {
  // WHY: a card whose shown items are all display has nothing to submit — show grades immediately.
  const items = getLessonLayoutItems(template, card);
  const canSubmit = items.some((x) => x.operation !== "display" && isLessonLayoutItemShown(x, card));

  return {
    // WHY: only a text field has a typing input; a markdown "type" item has nothing to focus.
    firstInputFieldId: items.find((x) => x.operation === "type" && x.field?.type === "text")?.field?.id,
    data: {},
    isSubmitted: !canSubmit,
  };
}

function moveToNextCard(draft: LessonReducerState) {
  if (!draft.session) return;

  const { cards, decks, templates, algorithms } = draft.session.data;
  let index = typeof draft.session.content?.index === "number" ? draft.session.content.index + 1 : 0;

  while (index < cards.length) {
    const card = cards[index];
    if (!card) {
      index++;
      continue;
    }

    const deck = decks.find(({ id }) => id === card.deckId);
    if (!deck) {
      index++;
      continue;
    }

    const algorithm = algorithms.find(({ id }) => id === deck.algorithmId);
    if (!algorithm) {
      index++;
      continue;
    }

    const template = templates.find(({ id }) => id === card.templateId);
    if (!template) {
      index++;
      continue;
    }

    draft.session.content = {
      index,
      startedAt: Date.now(),
      form: createLessonCardForm(template, card),
      card,
      template,
      grades: getCardGrades(card, algorithm),
    };
    updateProgressAmounts(draft);
    return;
  }

  // WHY: no card at index (empty load) or every remaining row lacked deck/algorithm/template joins.
  if (typeof draft.session.content?.index === "number") draft.session.content.index++;
  draft.phase = "finished";
  // WHY: an empty load can finish while the close confirmation is open; there is no card to go back to.
  draft.isTerminationRequested = false;
  updateProgressAmounts(draft);
}

function cardSubmitted(draft: LessonReducerState) {
  if (draft.phase !== "studying") return;
  if (draft.isTerminationRequested) return;
  if (!draft.session?.content || draft.session.content.form.isSubmitted) return;
  draft.session.content.form.isSubmitted = true;
  countGradesFromNow(draft);
}

// WHY: a grade's due time counts from the grade. The card may have been on screen for hours, so the grades are made
// again when their buttons appear, and once more when one is chosen.
function countGradesFromNow(draft: LessonReducerState) {
  if (!draft.session?.content) return;

  const { card } = draft.session.content;
  const { decks, algorithms } = draft.session.data;
  const algorithmId = decks.find(({ id }) => id === card.deckId)?.algorithmId;
  const algorithm = algorithms.find(({ id }) => id === algorithmId);
  if (algorithm) draft.session.content.grades = getCardGrades(card, algorithm);
}

type CardFormUpdatedPayload = {
  key: number | string;
  value: string;
};

function cardFormUpdated(draft: LessonReducerState, { key, value }: CardFormUpdatedPayload) {
  if (draft.phase !== "studying") return;
  if (draft.session?.content) draft.session.content.form.data[key] = value;
}

function gradeSelected(draft: LessonReducerState, payload: number) {
  if (draft.phase !== "studying") return;
  if (!draft.session?.content) return;
  // INVARIANT: grade only a submitted card with no close confirmation open. The grade hotkeys
  // reach here in either state; the reducer is the one home for the rule.
  if (!draft.session.content.form.isSubmitted || draft.isTerminationRequested) return;

  countGradesFromNow(draft);
  const grade = draft.session.content.grades[payload];
  // WHY: a clock set back while the card was on screen gives a negative time, which no host saves.
  const time = Math.max(0, Math.min(Date.now() - draft.session.content.startedAt, MAX_REVIEW_TIME_MS));
  const review = {
    ...createReviewFromReviewFSRS(grade.revlog),
    cardId: draft.session.content.card.id,
    isIgnored: false,
    time,
  };
  const card = createCardFromCardFSRS(draft.session.content.card, grade.card);

  const { index } = draft.session.content;
  draft.session.dueAtByCard[card.id] = grade.card.dueAt.getTime();
  draft.upload.queue.push({
    index,
    card: createUpdateCardProgress(draft.session.content.card.id, grade.card),
    review,
  });

  if (doesLearnAheadMatch(draft, card)) draft.session.data.cards.push(card);
  moveToNextCard(draft);
}

function doesLearnAheadMatch(draft: LessonReducerState, card: Card) {
  const learnAheadLimit = draft.session?.learnAheadLimit;
  if (!learnAheadLimit || !card.dueAt) return false;

  const [hours, minutes] = learnAheadLimit;
  const limitTimestamp = addMinutes(addHours(new Date(), hours), minutes);

  return new Date(card.dueAt) < limitTimestamp;
}

function updateProgressAmounts(draft: LessonReducerState) {
  if (!draft.session?.data.cards || !draft.session.content) return;
  const index = draft.session.content.index || 0;
  const done = { untouched: 0, learn: 0, review: 0, total: 0 };
  const pending = { untouched: 0, learn: 0, review: 0, total: 0 };

  draft.session.data.cards.forEach(({ state }, i) => {
    const type = LESSON_PROGRESS_STATES[state as keyof typeof LESSON_PROGRESS_STATES];
    if (type) {
      if (i < index) {
        done[type]++;
        done.total++;
      } else {
        pending[type]++;
        pending.total++;
      }
    }
  });
  draft.session.progress = { done, pending };
}

function terminationRequested(draft: LessonReducerState, payload: boolean) {
  if (draft.phase === "closed") return;
  draft.isTerminationRequested = payload;
}

function close(draft: LessonReducerState) {
  const next = structuredClone(lessonReducerDefault);
  draft.phase = next.phase;
  draft.request = next.request;
  draft.setup = next.setup;
  draft.session = next.session;
  draft.loadError = next.loadError;
  draft.isTerminationRequested = next.isTerminationRequested;
  draft.upload = next.upload;
}

type ResultUploadedPayload = {
  index: number;
  status: LessonResultUploadStatus;
};

function resultUploaded(draft: LessonReducerState, payload: ResultUploadedPayload) {
  if (draft.phase === "closed") return;

  const queueIndex = draft.upload.queue.findIndex(({ index }) => index === payload.index);
  if (queueIndex !== -1) {
    const [result] = draft.upload.queue.splice(queueIndex, 1);
    draft.upload.log[payload.index] = payload.status;
    if (payload.status === "error") dropUpcomingCopies(draft, result.card.id);
  }
}

// WHY: learn-ahead's copy of the card builds on the result that failed, and the host refuses a grade that does not
// build on the stored card.
function dropUpcomingCopies(draft: LessonReducerState, cardId: Card["id"]) {
  const { session } = draft;
  if (!session?.content) return;

  const { index } = session.content;
  session.data.cards = session.data.cards.filter(({ id }, i) => i <= index || id !== cardId);
  updateProgressAmounts(draft);
}

function introSecondPassStarted(draft: LessonReducerState) {
  // INVARIANT: only a finished first intro pass whose grades have all reached the intro host moves on;
  // the second pass reads the cards those grades changed.
  if (draft.phase !== "finished" || draft.request?.introPass !== "first") return;
  if (draft.upload.queue.length) return;

  draft.phase = "preparing";
  draft.request.introPass = "second";
  draft.setup = null;
  draft.session = null;
  draft.loadError = null;
  draft.upload = structuredClone(lessonReducerDefault.upload);
}

export type LessonReducerAction = ReducerAction<typeof actions, LessonReducerState>;

export function lessonReducer(state: LessonReducerState, action: LessonReducerAction) {
  return produce(state, (draft) => {
    dispatchReducerAction(draft, actions, action);
  });
}
