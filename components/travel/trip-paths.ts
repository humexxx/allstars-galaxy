export const NEW_TRIP_PATH = "/portal/entertainment/travel-planner/new";

export function tripPath(id: string): string {
  return `/portal/entertainment/travel-planner/${id}`;
}

/** The new-trip form with its first day filled in. */
export function newTripWithDate(isoDate: string): string {
  return `${NEW_TRIP_PATH}?startDate=${isoDate}`;
}
