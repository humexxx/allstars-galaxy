/**
 * The sport and league last opened on the sports page, kept in a cookie so the
 * page reopens there rather than on the first favourite. It names its account,
 * so an admin looking at somebody else's page never reopens on that view.
 */
export const LAST_SPORT_COOKIE = "sports-last";

export type LastSportView = { viewer: string; sport: string; league: string | null };

export function encodeLastSportView(view: LastSportView): string {
  return [view.viewer, view.sport, view.league ?? ""].map(encodeURIComponent).join("|");
}

export function parseLastSportView(value: string | undefined): LastSportView | null {
  if (!value) return null;
  const parts = value.split("|");
  if (parts.length !== 3) return null;
  try {
    const [viewer, sport, league] = parts.map(decodeURIComponent);
    return viewer && sport ? { viewer, sport, league: league || null } : null;
  } catch {
    return null;
  }
}
