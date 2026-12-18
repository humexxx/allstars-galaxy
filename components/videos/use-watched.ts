"use client";

import { useCallback, useSyncExternalStore } from "react";

const KEY = "videos:watched";
/** Enough for months of daily channels; the oldest fall off. */
const KEEP = 500;
const NONE: ReadonlySet<string> = new Set();

let cache: { raw: string | null; ids: ReadonlySet<string> } = { raw: null, ids: NONE };
const listeners = new Set<() => void>();

function read(): ReadonlySet<string> {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return NONE;
  }
  if (raw === cache.raw) return cache.ids;
  let ids: ReadonlySet<string> = NONE;
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) ids = new Set(parsed.filter((id): id is string => typeof id === "string"));
  } catch {
    ids = NONE;
  }
  cache = { raw, ids };
  return ids;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/**
 * The videos opened on this device. Kept in the browser, not the account:
 * YouTube keeps the real history, this only dims what was already played here.
 */
export function useWatched(): { watched: ReadonlySet<string>; markWatched: (id: string) => void } {
  const watched = useSyncExternalStore(subscribe, read, () => NONE);
  const markWatched = useCallback((id: string): void => {
    const ids = [...read()].filter((other) => other !== id);
    ids.push(id);
    try {
      window.localStorage.setItem(KEY, JSON.stringify(ids.slice(-KEEP)));
    } catch {
      return;
    }
    listeners.forEach((listener) => listener());
  }, []);
  return { watched, markWatched };
}
