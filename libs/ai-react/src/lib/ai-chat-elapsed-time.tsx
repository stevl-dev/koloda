import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react";
import { useElapsedSeconds } from "./use-elapsed-seconds";

const period = "flex flex-row gap-0.5";

export type AIChatElapsedTimeDisplayProps = { seconds: number };

export function AIChatElapsedTimeDisplay({ seconds: totalSeconds }: AIChatElapsedTimeDisplayProps) {
  const { _ } = useLingui();

  const sLabel = _(msg`ai.chat.elapsed-time.periods.seconds`);
  const mLabel = _(msg`ai.chat.elapsed-time.periods.minutes`);
  const hLabel = _(msg`ai.chat.elapsed-time.periods.hours`);

  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;

  return (
    <span className="flex flex-row gap-1 text-level-4">
      {h > 0 && (
        <span className={period}>
          <span>{h}</span>
          <span>{hLabel}</span>
        </span>
      )}
      {(h > 0 || m > 0) && (
        <span className={period}>
          <span>{m}</span>
          <span>{mLabel}</span>
        </span>
      )}
      <span className={period}>
        <span>{s}</span>
        <span>{sLabel}</span>
      </span>
    </span>
  );
}

export type AIChatElapsedTimerProps = { startedAt: Date };

export function AIChatElapsedTimer({ startedAt }: AIChatElapsedTimerProps) {
  const seconds = useElapsedSeconds(startedAt) ?? 0;
  return <AIChatElapsedTimeDisplay seconds={seconds} />;
}
