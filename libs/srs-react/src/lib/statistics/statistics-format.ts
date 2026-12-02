import { langAtom } from "@koloda/core-react";
import type { StatisticsBucket } from "@koloda/srs";
import { useAtomValue } from "jotai";
import { useMemo } from "react";

// WHY: statistics dates name learning days, not instants; formatting them in UTC keeps each on its own date.
const BUCKET_OPTIONS: Record<StatisticsBucket, Intl.DateTimeFormatOptions> = {
  day: { month: "short", day: "numeric", timeZone: "UTC" },
  week: { month: "short", day: "numeric", timeZone: "UTC" },
  month: { month: "short", year: "numeric", timeZone: "UTC" },
};

const FULL_OPTIONS: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeZone: "UTC" };

export function useStatisticsDateFormat(bucket: StatisticsBucket) {
  const locale = useAtomValue(langAtom);

  return useMemo(() => {
    const short = new Intl.DateTimeFormat(locale, BUCKET_OPTIONS[bucket]);
    const full = new Intl.DateTimeFormat(locale, FULL_OPTIONS);
    return {
      formatBucket: (date: string) => short.format(Date.parse(date)),
      formatDate: (date: string) => full.format(Date.parse(date)),
    };
  }, [locale, bucket]);
}
