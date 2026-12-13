/** The cache keeps an entry five minutes; inside this, it is still warm. */
const WARM_FOR_MS = 4 * 60 * 1000;
const warmedAt = new Map<string, number>();

/**
 * Whether this prefix needs warming, claiming it if so. The entry is the same
 * for every user, so one warm-up serves everybody who opens that chat.
 */
export function claimWarmUp(kind: string, key: string, now: number): boolean {
  const entry = `${kind}:${key}`;
  const last = warmedAt.get(entry);
  if (last !== undefined && now - last < WARM_FOR_MS) return false;
  warmedAt.set(entry, now);
  return true;
}

/** A warm-up that failed gives its claim back, so the next open tries again. */
export function releaseWarmUp(kind: string, key: string): void {
  warmedAt.delete(`${kind}:${key}`);
}
