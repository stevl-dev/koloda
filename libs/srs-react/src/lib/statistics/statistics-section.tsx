import type { PropsWithChildren } from "react";

type StatisticsSectionProps = PropsWithChildren & { title: string };

export function StatisticsSection({ title, children }: StatisticsSectionProps) {
  return (
    <section className="flex flex-col gap-4 min-w-0" aria-label={title}>
      <h2 className="text-level-1 text-lg/6 font-semibold">{title}</h2>
      {children}
    </section>
  );
}

type StatisticsFigureProps = { label: string; value: string; unit?: string };

export function StatisticsFigure({ label, value, unit }: StatisticsFigureProps) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-level-3 text-sm">{label}</span>
      <span className="flex flex-row items-baseline gap-1">
        <span className="numbers-text text-level-1">{value}</span>
        {unit && <span className="text-level-3 text-sm">{unit}</span>}
      </span>
    </div>
  );
}
