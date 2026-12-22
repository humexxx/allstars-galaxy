// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { TripItemWithStops, TripWithRelations } from "@/types/travel";
import type { TripPreview } from "@/types/travel-assistant";

import { TripItinerary } from "../trip-itinerary";
import { PendingMarks, PendingProposalProvider, type PendingProposal } from "./pending-preview";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/actions/travel", () => ({
  addTripItemAction: vi.fn(),
  deleteTripItemAction: vi.fn(),
  updateTripItemAction: vi.fn(),
}));

const item = (over: Partial<TripItemWithStops>): TripItemWithStops =>
  ({
    id: "x", title: "Something", category: "activity", price: null, priceMax: null,
    priceUnit: "total", scheduledOn: "2027-01-18", endsOn: null, fromCode: null, toCode: null,
    roundTrip: false, link: null, videoUrl: null, notes: null, stops: [], photos: [],
    payerIds: [], attendeeIds: [], ...over,
  }) as TripItemWithStops;

const PARK = item({ id: "park", title: "Islands of Adventure", price: "120.00" });
const DINNER = item({ id: "dinner", title: "Toothsome", category: "food", price: "90.00", scheduledOn: "2027-01-17" });
const DINNER_WAS = { ...DINNER, price: "60.00", scheduledOn: "2027-01-16" };
const TOUR = item({ id: "tour", title: "Swamp tour", price: "200.00" });

const trip = (items: TripItemWithStops[]): TripWithRelations =>
  ({ id: "t1", currency: "USD", startDate: "2027-01-16", endDate: "2027-01-24", items, members: [] }) as unknown as TripWithRelations;

const preview: TripPreview = {
  tripId: "t1",
  trip: trip([PARK, DINNER]),
  isNew: false,
  marks: { park: "add", dinner: "change", tour: "remove" },
  fields: { dinner: ["price", "scheduledOn"] },
  itemsBefore: { dinner: DINNER_WAS },
  removed: { items: [TOUR], members: [], photos: [], payments: [] },
  before: null,
};

describe("a previewed proposal on the itinerary", () => {
  it("lights up what is new, shows what changed and crosses out what goes", () => {
    render(
      <PendingMarks preview={preview}>
        <TripItinerary trip={trip([PARK, DINNER])} />
      </PendingMarks>
    );

    const row = (title: string): HTMLElement => screen.getByText(title).closest("li")!;
    expect(within(row("Islands of Adventure")).getByText("New")).toBeInTheDocument();

    const dinner = row("Toothsome");
    expect(within(dinner).getByText("Changes")).toBeInTheDocument();
    expect(within(dinner).getByText("$60")).toHaveClass("line-through");
    expect(within(dinner).getByText("moved from Jan 16")).toBeInTheDocument();

    const tour = row("Swamp tour");
    expect(within(tour).getByText("Removing")).toBeInTheDocument();
    expect(screen.getByText("Swamp tour")).toHaveClass("line-through");

    // Three rows wait on the user: the new one, the changed one, the going one.
    expect(screen.getByText("3 pending")).toBeInTheDocument();
    // The 18th's subtotal counts the park, not the tour that is going.
    const subtotal = screen.getByText("Monday, Jan 18").closest("section")!.querySelector("h3 + span");
    expect(subtotal).toHaveTextContent("$120");
  });

  it("says what was done while an applied proposal settles into the page", () => {
    Element.prototype.scrollIntoView = vi.fn();
    const proposal = { id: "p1", previews: [preview], settling: true } as unknown as PendingProposal;
    render(
      <PendingProposalProvider value={proposal}>
        <PendingMarks preview={preview}>
          <TripItinerary trip={trip([PARK, DINNER])} />
        </PendingMarks>
      </PendingProposalProvider>
    );

    const row = (title: string): HTMLElement => screen.getByText(title).closest("li")!;
    expect(within(row("Islands of Adventure")).getByText("Added")).toBeInTheDocument();
    expect(within(row("Toothsome")).getByText("Updated")).toBeInTheDocument();
    expect(within(row("Swamp tour")).getByText("Removed")).toBeInTheDocument();
    expect(row("Swamp tour")).toHaveAttribute("data-pending-row", "remove");
    expect(screen.getByText("3 applied")).toBeInTheDocument();
    expect(screen.queryByText("3 pending")).not.toBeInTheDocument();
  });

  it("only fades what goes, without closing its room, under reduced motion", () => {
    Element.prototype.scrollIntoView = vi.fn();
    const animate = vi.fn(() => ({ cancel: vi.fn() }) as unknown as Animation);
    const original = HTMLElement.prototype.animate;
    HTMLElement.prototype.animate = animate;
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({ matches: query.includes("reduce"), media: query, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as MediaQueryList
    );
    try {
      const proposal = { id: "p1", previews: [preview], settling: true } as unknown as PendingProposal;
      render(
        <PendingProposalProvider value={proposal}>
          <PendingMarks preview={preview}>
            <TripItinerary trip={trip([PARK, DINNER])} />
          </PendingMarks>
        </PendingProposalProvider>
      );
      expect(animate).toHaveBeenCalled();
      for (const [frames] of animate.mock.calls as unknown as [Keyframe[]][]) {
        for (const frame of frames) expect(Object.keys(frame)).toEqual(["opacity"]);
      }
    } finally {
      HTMLElement.prototype.animate = original;
      vi.restoreAllMocks();
    }
  });

  it("brings the first pending row into view when a proposal lands", () => {
    const scroll = vi.fn();
    Element.prototype.scrollIntoView = scroll;
    const proposal = { id: "p1", previews: [preview] } as unknown as PendingProposal;
    render(
      <PendingProposalProvider value={proposal}>
        <PendingMarks preview={preview}>
          <TripItinerary trip={trip([PARK, DINNER])} />
        </PendingMarks>
      </PendingProposalProvider>
    );
    expect(scroll).toHaveBeenCalledTimes(1);
    expect(scroll.mock.contexts[0]).toBe(document.querySelector("[data-pending]"));
    expect(scroll).toHaveBeenCalledWith({ behavior: "smooth", block: "center" });
  });

  it("draws the trip as it is when nothing is waiting", () => {
    render(<TripItinerary trip={trip([PARK])} />);
    expect(screen.queryByText("New")).toBeNull();
    expect(screen.queryByText(/pending/)).toBeNull();
  });

  it("keeps an added row's element when it is saved under its real id", () => {
    const { rerender } = render(
      <PendingMarks preview={preview}>
        <TripItinerary trip={trip([PARK, DINNER])} />
      </PendingMarks>
    );
    const previewed = screen.getByText("Islands of Adventure").closest("li")!;

    // Applied: the preview lets go, and the park comes back with the id the database gave it.
    rerender(
      <PendingMarks preview={null}>
        <TripItinerary trip={trip([{ ...PARK, id: "park-saved" }, DINNER])} />
      </PendingMarks>
    );

    expect(screen.getByText("Islands of Adventure").closest("li")).toBe(previewed);
    expect(previewed).not.toHaveAttribute("data-pending-row");
  });

  it("marks a day the proposal empties, so its heading goes with its last row", () => {
    render(
      <PendingMarks preview={{ ...preview, trip: trip([DINNER]), marks: { tour: "remove" } }}>
        <TripItinerary trip={trip([DINNER])} />
      </PendingMarks>
    );

    expect(screen.getByText("Monday, Jan 18").closest("section")).toHaveAttribute("data-pending-leaving");
    expect(screen.getByText("Sunday, Jan 17").closest("section")).not.toHaveAttribute("data-pending-leaving");
  });
});
