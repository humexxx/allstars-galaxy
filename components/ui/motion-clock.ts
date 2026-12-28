/**
 * The app's motion clock: every chart sweeps in and every figure counts up on
 * these durations and curves.
 *
 * Tuned to the usual guidance for chart entrances: a line draw of about a
 * second at most, a short stagger between series, deceleration rather than a
 * constant speed, and no motion at all under reduced motion. The sweep uses
 * Material 3's standard curve — a soft start, then a long settle — where
 * easeOutQuint jolted off the mark and then crawled; figures count up on
 * easeOutQuart, the counter's customary curve.
 */
export const SWEEP_MS = 900;
export const STAGGER_MS = 120;
export const COUNT_MS = 900;
/** A change of range or filter: the shape moves to its new place, it is not drawn again. */
export const MORPH_MS = 420;

/**
 * CSS `cubic-bezier(x1, y1, x2, y2)` as a function of time (0..1): solves the
 * curve's x for `t` (Newton, falling back to bisection), then reads its y.
 */
export function cubicBezier(
  x1: number,
  y1: number,
  x2: number,
  y2: number
): (t: number) => number {
  const at = (a: number, b: number, s: number): number =>
    3 * a * s * (1 - s) ** 2 + 3 * b * s * s * (1 - s) + s ** 3;
  const slope = (a: number, b: number, s: number): number =>
    3 * a * (1 - s) ** 2 + 6 * (b - a) * s * (1 - s) + 3 * (1 - b) * s * s;
  return (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    let s = t;
    for (let i = 0; i < 8; i++) {
      const dx = at(x1, x2, s) - t;
      if (Math.abs(dx) < 1e-6) return at(y1, y2, s);
      const d = slope(x1, x2, s);
      if (Math.abs(d) < 1e-6) break;
      s -= dx / d;
    }
    let lo = 0;
    let hi = 1;
    s = t;
    for (let i = 0; i < 30; i++) {
      if (at(x1, x2, s) < t) lo = s;
      else hi = s;
      s = (lo + hi) / 2;
    }
    return at(y1, y2, s);
  };
}

/** Material 3's standard easing: the chart's sweep. */
export const sweepEasing = cubicBezier(0.2, 0, 0, 1);

/** easeOutQuart: the count-up's curve. */
export function countEasing(t: number): number {
  return 1 - Math.pow(1 - t, 4);
}

/** The time (0..1) at which an increasing easing reaches `progress`. */
function inverse(easing: (t: number) => number, progress: number): number {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (easing(mid) < progress) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * When a sweep of `durationMs` reaches `share` (0..1) of the chart's width:
 * where a mark on the line (a milestone, the selected period) lands, so it
 * arrives with the stroke instead of before it.
 */
export function sweepReachMs(
  share: number,
  durationMs: number = SWEEP_MS,
  easing: (t: number) => number = sweepEasing
): number {
  const s = Math.min(1, Math.max(0, share));
  if (s <= 0) return 0;
  if (s >= 1) return durationMs;
  return Math.round(durationMs * inverse(easing, s));
}
