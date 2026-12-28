"use client";

import { useState } from "react";

/** Which plans a comparison draws: all of them to begin with. */
export function usePlanSelection(ids: string[]): {
  selected: Set<string>;
  toggle: (id: string) => void;
} {
  const [selected, setSelected] = useState<Set<string>>(new Set(ids));
  // A plan cloned or created after mount arrives through router.refresh(),
  // which reconciles rather than remounts — so it has to be added to the
  // selection here or the copy shows up unchecked, with no line on the chart.
  const [knownIds, setKnownIds] = useState<string[]>(ids);
  if (ids.length !== knownIds.length || ids.some((id, i) => id !== knownIds[i])) {
    const known = new Set(knownIds);
    const added = ids.filter((id) => !known.has(id));
    setKnownIds(ids);
    if (added.length > 0) {
      setSelected((prev) => new Set([...prev, ...added]));
    }
  }

  const toggle = (id: string): void => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return { selected, toggle };
}
