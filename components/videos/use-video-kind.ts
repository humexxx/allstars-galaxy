"use client";

import { useCallback, useSyncExternalStore } from "react";

export const VIDEO_KINDS = [
  ["videos", "Videos"],
  ["shorts", "Shorts"],
  ["all", "All"],
] as const;
export type VideoKind = (typeof VIDEO_KINDS)[number][0];

const KEY = "videos:kind";
const DEFAULT: VideoKind = "videos";
const listeners = new Set<() => void>();

function read(): VideoKind {
  try {
    const stored = window.localStorage.getItem(KEY);
    return VIDEO_KINDS.some(([kind]) => kind === stored) ? (stored as VideoKind) : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** Whether the feed shows full videos, Shorts or both: this device's choice, remembered. */
export function useVideoKind(): [VideoKind, (kind: VideoKind) => void] {
  const kind = useSyncExternalStore(subscribe, read, () => DEFAULT);
  const setKind = useCallback((next: VideoKind): void => {
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      return;
    }
    listeners.forEach((listener) => listener());
  }, []);
  return [kind, setKind];
}
