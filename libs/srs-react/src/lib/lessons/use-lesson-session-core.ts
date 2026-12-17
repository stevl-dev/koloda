import type { Queries } from "@koloda/core-react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue, useSetAtom } from "jotai";
import { useEffect } from "react";
import {
  failLessonDataLoadAtom,
  failLessonPrepareAtom,
  initializeLessonAtom,
  receiveLessonDataAtom,
} from "./lesson-actions";
import { filtersFromRequest, isSetupForRequest } from "./lesson-reducer";
import { lessonIsOpenAtom, lessonPhaseAtom, lessonRequestAtom, lessonSetupAtom } from "./lesson-selectors";
import { useLessonUploader } from "./lesson-uploader";

export type LessonSessionQueries = Pick<
  Queries,
  | "getSettingsQuery"
  | "getTodayReviewTotalsQuery"
  | "getLessonsQuery"
  | "getLessonDataQuery"
  | "submitLessonResultMutation"
>;

// INVARIANT: the session every host runs: its queries, initialize, card load, failures, and result uploads.
// Mount once per host, from the hook that owns the lesson; a second mount duplicates the queries and the uploader.
export function useLessonSessionCore(queries: LessonSessionQueries) {
  const phase = useAtomValue(lessonPhaseAtom);
  const request = useAtomValue(lessonRequestAtom);
  const setup = useAtomValue(lessonSetupAtom);
  const isOpen = useAtomValue(lessonIsOpenAtom);
  const initialize = useSetAtom(initializeLessonAtom);
  const receiveLessonData = useSetAtom(receiveLessonDataAtom);
  const failLessonDataLoad = useSetAtom(failLessonDataLoadAtom);
  const failLessonPrepare = useSetAtom(failLessonPrepareAtom);
  const { getSettingsQuery, getTodayReviewTotalsQuery, getLessonsQuery, getLessonDataQuery } = queries;

  const filters = request ? filtersFromRequest(request) : undefined;
  const {
    data: learningSettings,
    error: learningSettingsError,
    isFetched: hasFetchedLearningSettings,
    isError: hasLearningSettingsError,
    isFetching: isFetchingLearningSettings,
  } = useQuery(getSettingsQuery("learning"));
  const {
    data: todayReviewTotals,
    error: todayReviewTotalsError,
    isError: hasTodayReviewTotalsError,
    isFetching: isFetchingTodayReviewTotals,
  } = useQuery({
    ...getTodayReviewTotalsQuery(),
    enabled: isOpen,
  });
  const {
    data: lessons,
    error: lessonsError,
    isError: hasLessonsError,
    isFetching: isFetchingLessons,
  } = useQuery({
    ...getLessonsQuery(filters),
    enabled: isOpen && !!filters,
  });

  const isLoadingCards = phase === "loading-cards" && !!setup;
  const {
    data: lessonData,
    error: lessonDataError,
    isSuccess: hasLoadedLessonData,
    isError: hasLessonDataError,
    isFetching: isFetchingLessonData,
  } = useQuery({
    ...getLessonDataQuery({
      amounts: setup?.amounts ?? { untouched: 0, learn: 0, review: 0, total: 0 },
      filters: setup?.filters ?? { deckIds: [] },
    }),
    enabled: isLoadingCards,
    // WHY: the session keeps the first successful result, so a cached entry would replay an old
    // snapshot when a lesson reopens with the same amounts and grade over newer progress. The entry
    // goes once its key loses this observer, which every close does by resetting setup.
    gcTime: 0,
  });

  useEffect(() => {
    if (phase !== "preparing") return;
    // WHY: a rejected prepare query never produces data, so initialize waits
    // forever and the dialog stays blank; terminalize the same way a failed card load does.
    // A query that failed after a success keeps its error while it fetches again, so skip it until that fetch ends.
    const prepareError = firstSettledQueryError([
      { isFetching: isFetchingLearningSettings, isError: hasLearningSettingsError, error: learningSettingsError },
      { isFetching: isFetchingLessons, isError: hasLessonsError, error: lessonsError },
      { isFetching: isFetchingTodayReviewTotals, isError: hasTodayReviewTotalsError, error: todayReviewTotalsError },
    ]);
    if (!prepareError) return;
    failLessonPrepare(prepareError);
  }, [
    phase,
    isFetchingLearningSettings,
    hasLearningSettingsError,
    learningSettingsError,
    isFetchingLessons,
    hasLessonsError,
    lessonsError,
    isFetchingTodayReviewTotals,
    hasTodayReviewTotalsError,
    todayReviewTotalsError,
    failLessonPrepare,
  ]);

  // WHY: a tag chosen while configuring needs its own counts; the setup stays on screen until they arrive.
  const isRetagging = phase === "configuring" && !!setup && !!request && !isSetupForRequest(setup, request);
  useEffect(() => {
    if ((phase !== "preparing" && !isRetagging) || !request) return;
    if (!hasFetchedLearningSettings || !lessons || !todayReviewTotals) return;
    // WHY: a reopened dialog first gets cached counts that a card change marked stale, while they
    // refetch. The reducer keeps the first initialize, so wait for the refetch to settle.
    if (isFetchingLearningSettings || isFetchingLessons || isFetchingTodayReviewTotals) return;

    initialize({
      request,
      learnAheadLimit: learningSettings?.content.learnAheadLimit,
      lessons,
      todayReviewTotals,
    });
  }, [
    phase,
    isRetagging,
    request,
    hasFetchedLearningSettings,
    learningSettings,
    lessons,
    todayReviewTotals,
    isFetchingLearningSettings,
    isFetchingLessons,
    isFetchingTodayReviewTotals,
    initialize,
  ]);

  useEffect(() => {
    if (phase !== "loading-cards" || !hasLoadedLessonData) return;
    receiveLessonData(lessonData ?? null);
  }, [phase, lessonData, hasLoadedLessonData, receiveLessonData]);

  useEffect(() => {
    if (phase !== "loading-cards" || !hasLessonDataError || isFetchingLessonData || !lessonDataError) return;
    failLessonDataLoad(lessonDataError);
  }, [phase, hasLessonDataError, isFetchingLessonData, lessonDataError, failLessonDataLoad]);

  useLessonUploader(queries);
}

type SettledQuery = {
  isFetching: boolean;
  isError: boolean;
  error: unknown;
};

function firstSettledQueryError(queries: SettledQuery[]): unknown | null {
  for (const query of queries) {
    if (!query.isFetching && query.isError && query.error) return query.error;
  }
  return null;
}
