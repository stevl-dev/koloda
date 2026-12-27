import { useEffect, useState } from "react";

export function useElapsedSeconds(startedAt: Date | undefined, enabled = true): number | null {
  const startMs = startedAt?.getTime();
  const [seconds, setSeconds] = useState(() =>
    enabled && startMs !== undefined ? Math.max(0, Math.floor((Date.now() - startMs) / 1000)) : null,
  );

  useEffect(() => {
    if (!enabled || startMs === undefined) {
      setSeconds(null);
      return;
    }

    const update = () => {
      setSeconds(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    };
    update();
    const id = setInterval(update, 1000);

    return () => clearInterval(id);
  }, [enabled, startMs]);

  if (!enabled || startMs === undefined) return null;
  return seconds;
}
