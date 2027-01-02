/** The number a typed text stands for, or null while it is none. */
export function numberFieldValue(text: string, max: number | undefined): number | null {
  const next = Number.parseInt(text, 10);
  // WHY: a cleared field parses to NaN and keeps the last number, as desktop's number field does; the
  // number pad lets a pasted sign through, so the value is held to its range here.
  if (Number.isNaN(next)) return null;
  return Math.max(0, max === undefined ? next : Math.min(next, max));
}
