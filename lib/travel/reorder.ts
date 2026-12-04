import { arrayMove } from "@dnd-kit/sortable";

/**
 * A day's order after one of its rows is dropped on another.
 *
 * `shown` is what the reader was dragging among, which is not always the whole
 * day: with one traveller picked, the rows they are not part of are off the
 * page. Those keep the slots they had, and the shown rows are re-dealt into the
 * slots the shown rows held — so sorting your own day never shuffles a row you
 * could not see. Returns null when nothing moves.
 */
export function reorderDay(
  day: readonly string[],
  shown: readonly string[],
  moved: string,
  onto: string
): string[] | null {
  const from = shown.indexOf(moved);
  const to = shown.indexOf(onto);
  if (from < 0 || to < 0 || from === to) return null;
  const next = arrayMove([...shown], from, to);
  const visible = new Set(shown);
  let slot = 0;
  return day.map((id) => (visible.has(id) ? next[slot++] : id));
}

/** `items` with one day's rows re-dealt into `order`, every other row where it was. */
export function withDayOrder<T extends { id: string }>(items: readonly T[], order: readonly string[]): T[] {
  const byId = new Map(items.map((item) => [item.id, item]));
  const inDay = new Set(order);
  let slot = 0;
  return items.map((item) => (inDay.has(item.id) ? (byId.get(order[slot++]) ?? item) : item));
}
