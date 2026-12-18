// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { useWatched } from "./use-watched";

describe("useWatched", () => {
  beforeEach(() => window.localStorage.clear());

  it("starts with nothing watched", () => {
    expect(renderHook(() => useWatched()).result.current.watched.size).toBe(0);
  });

  it("remembers a video across mounts, and tells every reader at once", () => {
    const first = renderHook(() => useWatched());
    const second = renderHook(() => useWatched());
    act(() => first.result.current.markWatched("abc"));
    expect(first.result.current.watched.has("abc")).toBe(true);
    expect(second.result.current.watched.has("abc")).toBe(true);
    expect(renderHook(() => useWatched()).result.current.watched.has("abc")).toBe(true);
  });

  it("reads nothing from a value that is not a list", () => {
    window.localStorage.setItem("videos:watched", "{broken");
    expect(renderHook(() => useWatched()).result.current.watched.size).toBe(0);
  });

  it("keeps the newest five hundred", () => {
    const { result } = renderHook(() => useWatched());
    act(() => {
      for (let n = 0; n < 502; n += 1) result.current.markWatched(`v${n}`);
    });
    expect(result.current.watched.size).toBe(500);
    expect(result.current.watched.has("v0")).toBe(false);
    expect(result.current.watched.has("v501")).toBe(true);
  });
});
