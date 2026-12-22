import { getLearnedTodayProgress } from "@koloda/app";
import { queriesAtom, useNumberFormatter } from "@koloda/core-react";
import { LESSON_TYPE_LABELS } from "@koloda/srs";
import type { LessonType } from "@koloda/srs";
import { Layout, QueryState } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { useAtomValue } from "jotai";
import { tv } from "tailwind-variants";
import { progressBarTrack } from "./progress-bar-track";

const learnedTodayAmount = tv({
  base: "leading-none font-bold tracking-tight",
  variants: {
    content: {
      title: "max-wd:hidden wd:text-lg leading-6",
      value: "text-xl leading-none",
      limit: "text-level-3 leading-none",
    },
    type: {
      total: "",
      review: "text-lesson-type-green",
      learn: "text-lesson-type-red",
      untouched: "text-lesson-type-blue",
    },
    isInfinity: { true: "pb-0.5 text-2xl font-medium" },
  },
});

const learnedTodayProgressBar = tv({
  base: "h-full rounded-full shadow-progress-bar-fill",
  variants: {
    type: {
      total: "bg-progress-bar-fill",
      review: "bg-fg-lesson-type-green",
      learn: "bg-fg-lesson-type-red",
      untouched: "bg-fg-lesson-type-blue",
    },
  },
});

const learnedTodayProgressPercentage = tv({
  base: "text-level-3 min-w-10 text-right text-sm",
  variants: { isInfinity: { true: "pr-2" } },
});

export function LearnedToday() {
  const { _ } = useLingui();
  const formatNumber = useNumberFormatter();
  const { getTodayReviewTotalsQuery } = useAtomValue(queriesAtom);
  const query = useQuery({
    ...getTodayReviewTotalsQuery(),
    // WHY: the totals start over with the learning day, which no write invalidates; the lesson counts' interval.
    refetchInterval: 60_000,
  });

  return (
    <>
      <Layout.Header variants={{ type: "sidebar" }}>
        <Layout.H1>{_(msg`learned-today.title`)}</Layout.H1>
      </Layout.Header>
      <Layout.Container tabIndex={-1}>
        <QueryState query={query}>
          {(data) => (
            <div className="flex flex-col">
              {(["untouched", "learn", "review", "total"] as LessonType[]).map((type) => {
                const limit = type === "total" ? data.dailyLimits.total : data.dailyLimits[type].value;
                const isInfinity = limit == null;
                const progress = getLearnedTodayProgress(limit, data.reviewTotals[type], formatNumber);

                return (
                  <div className="flex flex-col gap-2 leading-6 border-b-2 border-main py-2 px-4" key={type}>
                    <div className="flex flex-row items-center justify-between gap-1">
                      <div className={learnedTodayAmount({ content: "title", type })}>
                        {_(LESSON_TYPE_LABELS[type])}
                      </div>
                      <div className="flex flex-row items-center gap-1">
                        <span className={learnedTodayAmount({ content: "value", type })}>
                          {`${data.reviewTotals[type]}`}
                        </span>
                        <span className="text-level-4 font-normal text-xs leading-8">/</span>
                        <span className={learnedTodayAmount({ content: "limit", isInfinity })}>
                          {isInfinity ? "∞" : `${limit}`}
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-row items-center gap-2">
                      <div className={progressBarTrack}>
                        <div className={learnedTodayProgressBar({ type })} style={{ width: `${progress.width}%` }} />
                      </div>
                      <span className={learnedTodayProgressPercentage({ isInfinity })}>{progress.label}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </QueryState>
      </Layout.Container>
    </>
  );
}
