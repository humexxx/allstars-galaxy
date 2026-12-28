// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useDeferredMount } from "./use-deferred-mount";

afterEach(() => vi.useRealTimers());

describe("useDeferredMount", () => {
  it("mounts on the first open and stays mounted once closed", () => {
    const load = vi.fn(async () => ({}));
    const { result, rerender } = renderHook(({ open }) => useDeferredMount(load, open), {
      initialProps: { open: false },
    });
    expect(result.current.mounted).toBe(false);

    rerender({ open: true });
    expect(result.current.mounted).toBe(true);
    rerender({ open: false });
    expect(result.current.mounted).toBe(true);
  });

  it("mounts closed once the code is fetched, when the page is idle", async () => {
    vi.useFakeTimers();
    const load = vi.fn(async () => ({}));
    const { result } = renderHook(() => useDeferredMount(load, false));
    expect(load).not.toHaveBeenCalled();

    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(load).toHaveBeenCalledTimes(1);
    expect(result.current.mounted).toBe(true);
  });

  it("keeps quiet and unmounted when fetching ahead fails", async () => {
    const load = vi.fn(() => Promise.reject(new Error("offline")));
    const { result } = renderHook(() => useDeferredMount(load, false));

    await act(() => result.current.warm());
    expect(result.current.mounted).toBe(false);
  });
});
