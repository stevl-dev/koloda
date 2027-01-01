import { DEFAULT_LEARNING_SETTINGS } from "@koloda/app";
import {
  addDays,
  emptyStatisticsDay,
  FORECAST_DAYS,
  learningDayDate,
  MATURE_INTERVAL_DAYS,
  reviewCount,
} from "@koloda/srs";
import type {
  Statistics,
  StatisticsCards,
  StatisticsDay,
  StatisticsForecastDay,
  StatisticsHour,
  StatisticsReviewCard,
} from "@koloda/srs";
import { SAMPLE_ALGORITHM } from "./algorithm-samples";
import { SAMPLE_DECK, SAMPLE_NEW_DECK } from "./deck-samples";

// Sample statistics, simulated: each deck's cards are introduced and reviewed day by day,
// so the activity, retention, collection, and forecast tell one story and All decks sums the decks.

type DeckPlan = {
  seed: number;
  cards: number;
  startDaysAgo: number;
  newPerDay: number;
};

const DECK_PLANS: Record<string, DeckPlan> = {
  [SAMPLE_DECK.id]: { seed: 11, cards: 1500, startDaysAgo: 400, newPerDay: 4 },
  [SAMPLE_NEW_DECK.id]: { seed: 29, cards: 300, startDaysAgo: 36, newPerDay: 8 },
};

// WHY: the presets' retention; both sample decks use the FSRS defaults of the sample algorithm.
const DESIRED_RETENTION = 90;
// WHY: today is under way, so part of its due cards are still due and count in the forecast.
const TODAY_DONE_SHARE = 0.45;
const VACATION = { fromDaysAgo: 214, toDaysAgo: 200 };
const SECOND = 1000;

const NEW = 0;
const LEARNING = 1;
const REVIEW = 2;
const RELEARNING = 3;

type SimCard = { state: number; interval: number; due: number; lastReview: number };
type Grade = "again" | "hard" | "good" | "easy";

const GRADE_SUFFIXES = { again: "Again", hard: "Hard", good: "Good", easy: "Easy" } as const satisfies Record<
  Grade,
  string
>;

// WHY: a seeded generator, not Math.random, so the catalog shows the same charts on every load.
function mulberry32(seed: number) {
  let value = seed;
  return () => {
    value = (value + 0x6d2b79f5) | 0;
    let mixed = Math.imul(value ^ (value >>> 15), 1 | value);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function pickGrade(roll: number, again: number, hard: number, good: number): Grade {
  if (roll < again) return "again";
  if (roll < again + hard) return "hard";
  if (roll < again + hard + good) return "good";
  return "easy";
}

const TODAY = learningDayDate(new Date(), DEFAULT_LEARNING_SETTINGS.dayStartsAt);
const SPAN = Math.max(...Object.values(DECK_PLANS).map(({ startDaysAgo }) => startDaysAgo));

// WHY: one calendar for all decks, since the user studies every deck on the days they study at all.
const STUDY_DAYS = (() => {
  const random = mulberry32(7);
  return Array.from({ length: SPAN + 1 }, (_, index) => {
    const daysAgo = SPAN - index;
    const weekday = new Date(addDays(TODAY, -daysAgo)).getUTCDay();
    const skipChance = weekday === 0 || weekday === 6 ? 0.3 : 0.07;
    const isVacation = daysAgo <= VACATION.fromDaysAgo && daysAgo >= VACATION.toDaysAgo;
    return daysAgo === 0 || (!isVacation && random() >= skipChance);
  });
})();

function simulateDeck({ seed, cards: cardCount, startDaysAgo, newPerDay }: DeckPlan) {
  const random = mulberry32(seed);
  const cards: SimCard[] = Array.from({ length: cardCount }, () => ({
    state: NEW,
    interval: 0,
    due: 0,
    lastReview: 0,
  }));
  const days: StatisticsDay[] = [];
  let introduced = 0;

  for (let t = SPAN - startDaysAgo; t <= SPAN; t++) {
    if (!STUDY_DAYS[t]) continue;
    const isToday = t === SPAN;
    const day = emptyStatisticsDay(addDays(TODAY, t - SPAN));

    const count = (state: "new" | "learning" | "relearning" | "review", grade: Grade, seconds: number) => {
      day[state] += 1;
      day[grade] += 1;
      day[`${state}${GRADE_SUFFIXES[grade]}`] += 1;
      const spent = (grade === "again" ? seconds + 4 : seconds) * (0.6 + random() * 0.8);
      day.time += Math.round(spent * SECOND);
    };

    const schedule = (card: SimCard, interval: number) => {
      card.state = REVIEW;
      card.interval = Math.max(1, Math.round(interval * (0.95 + random() * 0.1)));
      card.due = t + card.interval;
    };

    const relearn = (card: SimCard) => {
      const grade = pickGrade(random(), 0.15, 0, 0.85);
      count("relearning", grade, 11);
      if (grade === "again") card.due = t + 1;
      else schedule(card, card.interval);
    };

    const due = cards.filter((card) => card.state !== NEW && card.due <= t).sort((a, b) => a.due - b.due);
    const studied = isToday ? due.slice(0, Math.round(due.length * TODAY_DONE_SHARE)) : due;

    for (const card of studied) {
      if (card.state === LEARNING) {
        const grade = pickGrade(random(), 0.12, 0.1, 0.68);
        count("learning", grade, 9);
        if (grade === "good") schedule(card, 3);
        else if (grade === "easy") schedule(card, 6);
        else card.due = t + 1;
      } else if (card.state === RELEARNING) {
        relearn(card);
      } else {
        const elapsed = t - card.lastReview;
        // WHY: recall falls as a card goes overdue, so the vacation shows as a dip in retention.
        const isRecalled = random() < 0.9 ** (elapsed / card.interval) + 0.01;
        if (isRecalled) {
          const grade = pickGrade(random(), 0, 0.1, 0.76);
          count("review", grade, 6.5);
          const factor = grade === "hard" ? 1.2 : grade === "good" ? 2.4 : 3.3;
          schedule(card, Math.min(400, Math.max(card.interval + 1, elapsed * factor)));
        } else {
          count("review", "again", 6.5);
          card.state = RELEARNING;
          card.interval = Math.max(1, Math.round(card.interval * 0.25));
          // WHY: today's lapses wait for their relearning step, so the collection shows cards in relearning.
          if (isToday) card.due = t;
          else relearn(card);
        }
      }
      card.lastReview = t;
    }

    const newToday = Math.min(isToday ? Math.round(newPerDay / 2) : newPerDay, cardCount - introduced);
    for (const card of cards.slice(introduced, introduced + newToday)) {
      const grade = pickGrade(random(), 0.22, 0.08, 0.6);
      count("new", grade, 15);
      card.state = LEARNING;
      card.due = t + 1;
      card.lastReview = t;
      if (grade === "again") count("learning", "good", 9);
      if (grade === "easy") schedule(card, 4);
    }
    introduced += newToday;

    if (day.new + day.learning + day.relearning + day.review > 0) days.push(day);
  }

  const collection: StatisticsCards = {
    new: 0,
    learning: 0,
    relearning: 0,
    review: 0,
    young: 0,
    mature: 0,
    suspended: 0,
  };
  const forecast = Array.from({ length: FORECAST_DAYS }, () => 0);
  // WHY: a generator of its own, so the memory states leave the reviews above as they were.
  const memoryRandom = mulberry32(seed + 1);
  const reviewCards: StatisticsReviewCard[] = [];
  let overdue = 0;
  for (const card of cards) {
    if (card.state === NEW) collection.new += 1;
    if (card.state === LEARNING) collection.learning += 1;
    if (card.state === RELEARNING) collection.relearning += 1;
    if (card.state === REVIEW) {
      collection.review += 1;
      if (card.interval >= MATURE_INTERVAL_DAYS) collection.mature += 1;
      else collection.young += 1;
      const stability = card.interval * (0.8 + memoryRandom() * 0.5);
      reviewCards.push({
        scheduledDays: card.interval,
        stability,
        stabilityFast: stability * 0.3,
        difficulty: 1 + memoryRandom() * 9,
        lastReviewedAt: new Date(Date.parse(addDays(TODAY, card.lastReview - SPAN))),
        algorithmId: SAMPLE_ALGORITHM.id,
      });
    }
    const index = Math.max(0, card.due - SPAN);
    if (card.state !== NEW && index < FORECAST_DAYS) forecast[index] += 1;
    if (card.state !== NEW && card.due < SPAN) overdue += 1;
  }

  return { days, cards: collection, forecast, overdue, reviewCards };
}

const DECK_SIMULATIONS = new Map(Object.entries(DECK_PLANS).map(([deckId, plan]) => [deckId, simulateDeck(plan)]));

function toForecastDays(counts: readonly number[]): StatisticsForecastDay[] {
  return counts.map((count, index) => ({ date: addDays(TODAY, index), count })).filter(({ count }) => count > 0);
}

function sumDecks() {
  const byDate = new Map<string, StatisticsDay>();
  const cards: StatisticsCards = { new: 0, learning: 0, relearning: 0, review: 0, young: 0, mature: 0, suspended: 0 };
  const forecast = Array.from({ length: FORECAST_DAYS }, () => 0);
  const reviewCards: StatisticsReviewCard[] = [];
  let overdue = 0;

  for (const simulation of DECK_SIMULATIONS.values()) {
    reviewCards.push(...simulation.reviewCards);
    overdue += simulation.overdue;
    for (const day of simulation.days) {
      const sum = byDate.get(day.date);
      if (!sum) {
        byDate.set(day.date, { ...day });
        continue;
      }
      for (const key of Object.keys(day) as (keyof StatisticsDay)[]) {
        if (key !== "date") sum[key] += day[key];
      }
    }
    for (const key of Object.keys(cards) as (keyof StatisticsCards)[]) cards[key] += simulation.cards[key];
    simulation.forecast.forEach((count, index) => {
      forecast[index] += count;
    });
  }

  const days = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  return { days, cards, forecast, overdue, reviewCards };
}

// WHY: the user studies mostly in the morning and the evening, and lapses more late at night.
// Each hour's share of a day's reviews, and of its lapses; the shares of each kind add up to 1.
const STUDY_HOURS = [
  { hour: 7, reviews: 0.25, again: 0.15 },
  { hour: 8, reviews: 0.15, again: 0.1 },
  { hour: 13, reviews: 0.1, again: 0.1 },
  { hour: 20, reviews: 0.3, again: 0.3 },
  { hour: 22, reviews: 0.2, again: 0.35 },
];

function toHours(days: readonly StatisticsDay[]): StatisticsHour[] {
  return days.flatMap((day) => {
    let reviewsLeft = reviewCount(day);
    let reviewLeft = day.review;
    let againLeft = day.reviewAgain;
    return STUDY_HOURS.map(({ hour, reviews: reviewShare, again: againShare }, index) => {
      const isLast = index === STUDY_HOURS.length - 1;
      const reviews = isLast ? reviewsLeft : Math.min(reviewsLeft, Math.round(reviewCount(day) * reviewShare));
      const review = Math.min(reviewLeft, reviews, isLast ? reviewLeft : Math.round(day.review * reviewShare));
      const reviewAgain = Math.min(againLeft, review, isLast ? againLeft : Math.round(day.reviewAgain * againShare));
      reviewsLeft -= reviews;
      reviewLeft -= review;
      againLeft -= reviewAgain;
      return { date: day.date, hour, reviews, review, reviewAgain };
    }).filter(({ reviews }) => reviews > 0);
  });
}

const SAMPLE_ALGORITHMS = [{ id: SAMPLE_ALGORITHM.id, weights: SAMPLE_ALGORITHM.content.weights }];

const ALL_DECKS = sumDecks();

export function sampleStatistics(deckId?: string): Statistics {
  const simulation = deckId ? DECK_SIMULATIONS.get(deckId) : ALL_DECKS;
  if (!simulation) {
    return {
      today: TODAY,
      days: [],
      hours: [],
      added: [],
      cards: { new: 0, learning: 0, relearning: 0, review: 0, young: 0, mature: 0, suspended: 0 },
      forecast: [],
      desiredRetention: DESIRED_RETENTION,
      overdue: 0,
      reviewCards: [],
      algorithms: [],
    };
  }

  return {
    today: TODAY,
    days: simulation.days,
    hours: toHours(simulation.days),
    added: simulation.days
      .filter(({ new: introduced }) => introduced > 0)
      .map(({ date, new: count }) => ({ date, count })),
    cards: simulation.cards,
    forecast: toForecastDays(simulation.forecast),
    desiredRetention: deckId ? DESIRED_RETENTION : null,
    overdue: simulation.overdue,
    reviewCards: simulation.reviewCards,
    algorithms: simulation.reviewCards.length === 0 ? [] : SAMPLE_ALGORITHMS,
  };
}
