// @vitest-environment jsdom
import { render, renderHook, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const getTravelMapAction = vi.fn();
vi.mock("@/app/actions/travel", () => ({ getTravelMapAction: () => getTravelMapAction() }));
vi.mock("./trips-map", () => ({ TripsMap: () => <div>the map</div> }));

import { TravelMapView } from "./map-view";
import { useTravelMap } from "./use-travel-map";

const MAP = { trips: {}, countries: {}, regions: {}, unplaced: [] };

beforeEach(() => {
  getTravelMapAction.mockReset();
});

describe("useTravelMap", () => {
  it("asks for nothing until the map is wanted, then once, and keeps the answer when it is not", async () => {
    getTravelMapAction.mockResolvedValue({ success: true, data: MAP });
    const { result, rerender } = renderHook(({ wanted }) => useTravelMap(wanted), { initialProps: { wanted: false } });
    expect(result.current).toEqual({ status: "idle" });
    expect(getTravelMapAction).not.toHaveBeenCalled();

    rerender({ wanted: true });
    expect(result.current).toEqual({ status: "loading" });
    await waitFor(() => expect(result.current).toEqual({ status: "ready", map: MAP }));

    rerender({ wanted: false });
    rerender({ wanted: true });
    expect(result.current).toEqual({ status: "ready", map: MAP });
    expect(getTravelMapAction).toHaveBeenCalledOnce();
  });

  it("keeps an answer that arrives after the reader has left the map", async () => {
    let answer: (value: unknown) => void = () => {};
    getTravelMapAction.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const { result, rerender } = renderHook(({ wanted }) => useTravelMap(wanted), { initialProps: { wanted: true } });
    rerender({ wanted: false });
    answer({ success: true, data: MAP });
    await waitFor(() => expect(result.current.status).toBe("ready"));
  });

  it("reports the action's refusal, and a request that never arrived", async () => {
    getTravelMapAction.mockResolvedValueOnce({ success: false, error: "This module is turned off" });
    const refused = renderHook(() => useTravelMap(true));
    await waitFor(() => expect(refused.result.current).toEqual({ status: "error", error: "This module is turned off" }));

    getTravelMapAction.mockRejectedValueOnce(new Error("offline"));
    const offline = renderHook(() => useTravelMap(true));
    await waitFor(() => expect(offline.result.current.status).toBe("error"));
  });
});

describe("TravelMapView", () => {
  it("holds the map's place while it loads, then draws it", async () => {
    const { rerender } = render(<TravelMapView state={{ status: "loading" }} />);
    expect(screen.getByRole("status", { name: "Loading the map" })).toBeInTheDocument();
    rerender(<TravelMapView state={{ status: "ready", map: MAP }} />);
    expect(await screen.findByText("the map")).toBeInTheDocument();
  });

  it("says so when the map could not be loaded", () => {
    render(<TravelMapView state={{ status: "error", error: "The map could not be loaded." }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("The map could not be loaded.");
  });
});
