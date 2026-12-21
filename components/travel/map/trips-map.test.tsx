// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { TravelMap, TravelMapTrip } from "@/types/travel";

import { TripsMap } from "./trips-map";

const deleteVisitAction = vi.hoisted(() => vi.fn(async () => ({ success: true as const })));
vi.mock("@/app/actions/travel", () => ({ deleteVisitAction }));

const square = (lon: number, lat: number, size: number): number[][] => [
  [lon, lat],
  [lon, lat + size],
  [lon + size, lat + size],
  [lon + size, lat],
  [lon, lat],
];
const layer = (name: string, shapes: Array<[id: string, name: string, at: [number, number], regions?: 1]>) => ({
  type: "Topology",
  arcs: shapes.map(([, , [lon, lat]]) => square(lon, lat, 6)),
  objects: {
    [name]: {
      type: "GeometryCollection",
      geometries: shapes.map(([id, label, , regions], i) => ({
        type: "Polygon",
        id,
        arcs: [[i]],
        properties: { name: label, ...(regions && { regions }) },
      })),
    },
  },
});

const FILES: Record<string, unknown> = {
  "/geo/world.json": layer("countries", [
    ["PT", "Portugal", [-9, 37], 1],
    ["US", "United States of America", [-100, 35], 1],
    ["IS", "Iceland", [-22, 63]],
    ["BR", "Brazil", [-55, -15], 1],
  ]),
  "/geo/admin1/US.json": layer("regions", [
    ["US-FL", "Florida", [-85, 26]],
    ["US-NC", "North Carolina", [-82, 34]],
    ["US-TX", "Texas", [-102, 28]],
  ]),
};

const trip = (id: string, title: string, state: TravelMapTrip["state"], over: Partial<TravelMapTrip> = {}): TravelMapTrip => ({
  id,
  title,
  startDate: "2027-01-12",
  endDate: "2027-01-16",
  state,
  color: "var(--chart-1)",
  regions: [],
  highlights: [],
  more: 0,
  ...over,
});

const MAP: TravelMap = {
  trips: {
    lisbon: trip("lisbon", "Lisbon in autumn", "past", {
      startDate: "2026-10-26",
      endDate: "2026-10-30",
      highlights: [{ title: "Belém tower", category: "activity", on: "2026-10-27" }],
      more: 3,
    }),
    charlotte: trip("charlotte", "Charlotte & Snowboard", "upcoming", { regions: ["US-NC", "US-FL"] }),
    iceland: trip("iceland", "Northern lights", "upcoming"),
  },
  countries: {
    PT: { name: "Portugal", tripIds: ["lisbon"] },
    US: { name: "United States of America", tripIds: ["charlotte"] },
    IS: { name: "Iceland", tripIds: ["iceland"] },
  },
  regions: {
    "US-NC": { name: "North Carolina", tripIds: ["charlotte"] },
    "US-FL": { name: "Florida", tripIds: ["charlotte"] },
  },
  unplaced: [
    { tripId: "iceland", title: "Northern lights", text: "Alpe d'Huez" },
    { tripId: "charlotte", title: "Charlotte & Snowboard", text: "Alpe d'Huez" },
  ],
};

const fetchMock = vi.fn(async (url: string) =>
  url in FILES ? { ok: true, json: async () => FILES[url] } : { ok: false, status: 404, json: async () => ({}) }
);

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
  // jsdom lays nothing out: the map's box is given the size of its drawing.
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ left: 0, top: 0, width: 960, height: 470 } as DOMRect);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  fetchMock.mockClear();
});

const draw = async (map: TravelMap = MAP): Promise<HTMLElement> => {
  const { container } = render(<TripsMap map={map} />);
  await screen.findByRole("group", { name: "Map of the world" });
  await act(async () => {});
  return container;
};
const country = (container: HTMLElement, code: string): Element => container.querySelector(`[data-country=${code}]`)!;

describe("TripsMap", () => {
  it("fills a country by its trips: visited once one has begun, upcoming while planned, neither without", async () => {
    const container = await draw();
    expect(country(container, "PT")).toHaveAttribute("data-state", "visited");
    expect(country(container, "US")).toHaveAttribute("data-state", "upcoming");
    expect(country(container, "BR")).not.toHaveAttribute("data-state");
    expect(screen.getByRole("button", { name: "Portugal: visited, 1 trip" })).toBe(country(container, "PT"));
    // The legend counts each.
    const legend = container.querySelector("ul")!;
    expect(legend).toHaveTextContent("Visited1");
    expect(legend).toHaveTextContent("Upcoming2");
  });

  it("tells a country's trips and the start of the itinerary when the pointer rests on it", async () => {
    const container = await draw();
    fireEvent.pointerMove(country(container, "PT"), { clientX: 400, clientY: 200, pointerType: "mouse" });
    const tip = screen.getByRole("tooltip");
    expect(tip).toHaveTextContent("Portugal");
    expect(tip).toHaveTextContent("Lisbon in autumn");
    expect(tip).toHaveTextContent("Oct 26 – 30, 2026");
    expect(tip).toHaveTextContent("Belém tower");
    expect(tip).toHaveTextContent("and 3 more on the itinerary");
    expect(tip).toHaveTextContent("Click to see its regions");

    fireEvent.pointerMove(country(container, "BR"), { clientX: 300, clientY: 300, pointerType: "mouse" });
    expect(screen.getByRole("tooltip")).toHaveTextContent("No trips here yet");

    fireEvent.pointerLeave(screen.getByRole("group", { name: "Map of the world" }));
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("opens no tooltip under a finger, and one for the keyboard's focus", async () => {
    const container = await draw();
    fireEvent.pointerMove(country(container, "PT"), { clientX: 400, clientY: 200, pointerType: "touch" });
    expect(screen.queryByRole("tooltip")).toBeNull();
    fireEvent.focus(country(container, "IS"));
    expect(screen.getByRole("tooltip")).toHaveTextContent("Northern lights");
    fireEvent.blur(country(container, "IS"));
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("opens a country into its regions, filled the same way, with its trips under the map", async () => {
    const container = await draw();
    fireEvent.click(country(container, "US"));
    await screen.findByRole("group", { name: "Map of United States of America" });
    await act(async () => {});

    expect(fetchMock).toHaveBeenCalledWith("/geo/admin1/US.json");
    expect(container.querySelector("[data-region=US-NC]")).toHaveAttribute("data-state", "upcoming");
    expect(container.querySelector("[data-region=US-TX]")).not.toHaveAttribute("data-state");
    // The country gives way to its regions.
    expect(country(container, "US")).toHaveClass("opacity-0");

    const link = screen.getByRole("link", { name: /Charlotte & Snowboard/ });
    expect(link).toHaveAttribute("href", "/portal/entertainment/travel-planner/charlotte");
    expect(link).toHaveTextContent("Upcoming · Jan 12 – 16, 2027");
    expect(link).toHaveTextContent("North Carolina · Florida");

    fireEvent.pointerMove(container.querySelector("[data-region=US-FL]")!, { clientX: 500, clientY: 300, pointerType: "mouse" });
    expect(screen.getByRole("tooltip")).toHaveTextContent("Florida");
    expect(screen.getByRole("tooltip")).not.toHaveTextContent("Click to see its regions");
  });

  it("steps back to the world from the button, from Escape and from the sea", async () => {
    const container = await draw();
    const back = [
      () => fireEvent.click(screen.getByRole("button", { name: "World" })),
      () => fireEvent.keyDown(window, { key: "Escape" }),
      () => fireEvent.click(container.querySelector("rect")!),
    ];
    for (const leave of back) {
      fireEvent.click(country(container, "US"));
      await screen.findByRole("group", { name: "Map of United States of America" });
      leave();
      expect(screen.getByRole("group", { name: "Map of the world" })).toBeInTheDocument();
    }
  });

  it("opens a country from the keyboard, and one without regions asks for none", async () => {
    const container = await draw();
    fireEvent.keyDown(country(container, "IS"), { key: "Enter" });
    await screen.findByRole("group", { name: "Map of Iceland" });
    await act(async () => {});
    expect(fetchMock).not.toHaveBeenCalledWith("/geo/admin1/IS.json");
    expect(screen.getByRole("heading", { name: /Iceland/ })).toBeInTheDocument();
  });

  it("lists the countries under the world by state, each a way in, and what could not be placed once", async () => {
    await draw();
    const visited = screen.getByRole("heading", { name: "Visited" }).closest("section")!;
    expect(within(visited).getAllByRole("button").map((b) => b.textContent)).toEqual(["🇵🇹Portugal, 1 trip"]);
    const upcoming = screen.getByRole("heading", { name: "Upcoming" }).closest("section")!;
    expect(within(upcoming).getAllByRole("button")).toHaveLength(2);
    expect(screen.getByText(/Not on the map: Alpe d'Huez\. Add/)).toBeInTheDocument();

    fireEvent.click(within(upcoming).getByRole("button", { name: /Iceland/ }));
    expect(await screen.findByRole("group", { name: "Map of Iceland" })).toBeInTheDocument();
  });

  it("says how to get on the map when no trip is placed", async () => {
    await draw({ trips: {}, countries: {}, regions: {}, unplaced: [] });
    expect(screen.getByText(/None of your trips is on the map yet/)).toBeInTheDocument();
  });

  it("counts a logged visit as having been there, and lets it be taken back", async () => {
    const changed = vi.fn();
    const visit = { id: "v1", place: "Reykjavik", startedOn: "2019-03-04", endedOn: null, note: "Northern lights, the first time" };
    render(
      <TripsMap
        map={{ ...MAP, visits: { v1: visit }, countries: { ...MAP.countries, IS: { ...MAP.countries.IS, visitIds: ["v1"] } } }}
        onChanged={changed}
      />
    );
    await screen.findByRole("group", { name: "Map of the world" });
    await act(async () => {});
    // Its only trip is still ahead, but somebody has been.
    const iceland = document.querySelector("[data-country=IS]")!;
    expect(iceland).toHaveAttribute("data-state", "visited");
    expect(iceland).toHaveAttribute("aria-label", "Iceland: visited, 1 trip · 1 visit");

    fireEvent.click(iceland);
    await screen.findByRole("group", { name: "Map of Iceland" });
    expect(screen.getByText("Northern lights, the first time")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Remove Reykjavik from your map" }));
    });
    expect(deleteVisitAction).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "Remove" }));
    });
    expect(deleteVisitAction).toHaveBeenCalledWith("v1");
    expect(changed).toHaveBeenCalledOnce();
  });

  it("zooms from the buttons and comes back with reset", async () => {
    const container = await draw();
    const moved = (): string => (container.querySelector("svg > g") as SVGGElement).style.transform;
    expect(screen.getByRole("button", { name: "Zoom out" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Zoom in" }));
    expect(moved()).toContain("scale(1.6)");
    fireEvent.click(screen.getByRole("button", { name: "Reset the view" }));
    expect(moved()).toContain("scale(1)");
    expect(screen.queryByRole("button", { name: "Reset the view" })).not.toBeInTheDocument();
  });

  it("says the map could not be drawn when its shapes do not arrive", async () => {
    // A fresh module: the world's shapes are otherwise already held from the tests above.
    vi.resetModules();
    fetchMock.mockResolvedValueOnce({ ok: false, status: 503, json: async () => ({}) });
    const { TripsMap: Fresh } = await import("./trips-map");
    render(<Fresh map={MAP} />);
    expect(await screen.findByText(/The map could not be drawn/)).toBeInTheDocument();
  });

  it("stands the land in while the shapes load, then fades the countries in over it", async () => {
    vi.resetModules();
    let arrive: () => void = () => {};
    fetchMock.mockImplementationOnce(
      (url: string) =>
        new Promise((resolve) => {
          arrive = () => resolve({ ok: true, json: async () => FILES[url] });
        })
    );
    const { TripsMap: Fresh } = await import("./trips-map");
    const { container } = render(<Fresh map={MAP} />);
    expect(screen.getByRole("status")).toHaveTextContent("Drawing the map…");
    expect(container.querySelector("[data-skeleton-wave]")).toBeInTheDocument();
    expect(container.querySelector("[data-country]")).not.toBeInTheDocument();

    await act(async () => arrive());
    await screen.findByRole("button", { name: "Portugal: visited, 1 trip" });
    expect(country(container, "PT").closest("g.chart-fade")).not.toBeNull();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect((country(container, "US") as SVGElement).style.transitionDelay).toMatch(/^\d+ms, 0ms$/);
  });

  it("draws the places a waiting proposal would log, without counting them as visited yet", async () => {
    const proposed = [
      { id: "v1", action: "add" as const, title: "Rio de Janeiro, Brazil", detail: "Feb 22 – Mar 1, 2025", places: [{ country: "BR", region: "BR-RJ" }] },
      { id: "v2", action: "add" as const, title: "Porto, Portugal", places: [{ country: "PT", region: null }] },
    ];
    const { container, rerender } = render(<TripsMap map={MAP} proposed={proposed} />);
    await screen.findByRole("group", { name: "Map of the world" });
    await act(async () => {});

    // A country new to the map is proposed, not visited; one already on it keeps its state.
    expect(country(container, "BR")).toHaveAttribute("data-pending", "add");
    expect(country(container, "BR")).not.toHaveAttribute("data-state");
    expect(screen.getByRole("button", { name: "Brazil: proposed" })).toBe(country(container, "BR"));
    expect(screen.getByRole("button", { name: "Portugal: visited, 1 trip, more proposed" })).toBe(country(container, "PT"));
    const legend = container.querySelector("ul")!;
    expect(legend).toHaveTextContent("Visited1");
    expect(legend).toHaveTextContent("Proposed");

    const list = screen.getByRole("region", { name: "Places the assistant proposes" });
    expect(within(list).getByText("Rio de Janeiro, Brazil")).toBeInTheDocument();
    expect(within(list).getByText("Feb 22 – Mar 1, 2025")).toBeInTheDocument();
    expect(list).toHaveTextContent("Nothing is saved until you press Apply.");

    rerender(<TripsMap map={MAP} proposed={proposed} settling />);
    expect(screen.getByRole("heading", { name: "Added to your map" })).toBeInTheDocument();
    expect(container.querySelector("ul")).toHaveTextContent("Added");
  });

  it("marks a place as going only when nothing else keeps it on the map", async () => {
    const visited: TravelMap = {
      ...MAP,
      visits: { k: { id: "k", place: "Rio", startedOn: null, endedOn: null, note: null } },
      countries: { ...MAP.countries, BR: { name: "Brazil", tripIds: [], visitIds: ["k"] }, PT: { ...MAP.countries.PT, visitIds: ["k"] } },
    };
    const gone = [{ id: "k", action: "remove" as const, title: "Rio", places: [{ country: "BR", region: null }, { country: "PT", region: null }] }];
    const { container } = render(<TripsMap map={visited} proposed={gone} />);
    await screen.findByRole("group", { name: "Map of the world" });
    await act(async () => {});
    expect(country(container, "BR")).toHaveAttribute("data-pending", "remove");
    expect(country(container, "PT")).not.toHaveAttribute("data-pending");
  });
});
