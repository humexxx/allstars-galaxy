const share = (part: number, whole: number): number => Math.min(100, Math.max(0, (part / whole) * 100));

/**
 * Where a paid figure sits on a track that runs to the HIGH estimate, and
 * where on that track the low one falls. Against the low one alone, a trip
 * whose quotes all landed high read full and "still to go" at the same time.
 * Both in percent of the track; nothing owed reads as full once anything is paid.
 */
export function paidMeter(paid: number, low: number, high: number): { fill: number; low: number } {
  const top = Math.max(low, high);
  if (!(top > 0)) return { fill: paid > 0 ? 100 : 0, low: 100 };
  return { fill: share(paid, top), low: share(low, top) };
}

/**
 * The stretch from the low estimate to the high one, drawn on the meter's
 * track as a tint of the fill: what is owed for certain against what may be.
 */
export function estimateBand(low: number): React.CSSProperties | undefined {
  if (low >= 100) return undefined;
  return {
    backgroundImage: `linear-gradient(to right, transparent ${low}%, color-mix(in oklab, var(--primary) 22%, transparent) ${low}%)`,
  };
}
