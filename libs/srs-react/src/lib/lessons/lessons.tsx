import { dateFnsLocale } from "@koloda/app";
import { langAtom, queriesAtom } from "@koloda/core-react";
import type { LessonsResult } from "@koloda/srs";
import { QueryState, useIsWide } from "@koloda/ui";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceStrict } from "date-fns";
import { useAtomValue } from "jotai";
import type { ReactNode } from "react";
import { Lesson as CurrentLesson } from "./lesson";
import { LessonsList } from "./lessons-list";
import { LessonsTable } from "./lessons-table";

type LessonsProps = {
  // WHY: the design system app swaps in its own lesson modal; the product passes nothing.
  lesson?: ReactNode;
};

export function Lessons({ lesson = <CurrentLesson /> }: LessonsProps) {
  const isMobile = !useIsWide();
  const { getLessonsQuery } = useAtomValue(queriesAtom);
  const query = useQuery({
    ...getLessonsQuery(),
    // WHY: the counts are cards ready now, so they change with the clock, which no mutation invalidates.
    refetchInterval: 60_000,
  });

  return (
    <div className="w-full wd:max-w-180 mx-auto p-4">
      {lesson}
      <QueryState query={query}>
        {(data) => (
          <>
            <LessonsNextDue data={data} />
            {isMobile ? <LessonsList data={data} /> : <LessonsTable data={data} />}
          </>
        )}
      </QueryState>
    </div>
  );
}

type LessonsNextDueProps = {
  data: LessonsResult;
};

function LessonsNextDue({ data }: LessonsNextDueProps) {
  const { _ } = useLingui();
  const lang = useAtomValue(langAtom);

  if (data.total.total || !data.nextDueAt) return null;

  const distance = formatDistanceStrict(data.nextDueAt, Date.now(), { locale: dateFnsLocale(lang) });
  return <p className="mb-4 text-center text-level-2">{_(msg`lessons.next-due ${distance}`)}</p>;
}
