// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const getTravelMapAction = vi.fn(async () => ({ success: true, data: { trips: {}, countries: {}, regions: {}, unplaced: [] } }));
vi.mock("@/app/actions/travel", () => ({ getTravelMapAction: () => getTravelMapAction() }));
vi.mock("./map/trips-map", () => ({
  TripsMap: ({ proposed = [] }: { proposed?: { title: string }[] }) => <div>the map{proposed.map((p) => ` · ${p.title}`)}</div>,
}));

import type { Trip } from "@/types/travel";

import { PendingProposalProvider, type PendingProposal } from "./assistant/pending-preview";
import { barBeat, TripsCalendar } from "./trips-calendar";
import { columnBeat, relativeDays, TripsOverview } from "./trips-overview";

const today = "2026-09-30";

describe("relativeDays", () => {
  it("counts down to a trip that has not started", () => {
    expect(relativeDays({ startDate: "2026-10-01", endDate: null }, today)).toBe("Tomorrow");
    expect(relativeDays({ startDate: "2026-10-09", endDate: "2026-10-12" }, today)).toBe(
      "In 9 days"
    );
    expect(relativeDays({ startDate: "2026-12-27", endDate: "2027-01-09" }, today)).toBe(
      "In 3 mo"
    );
  });

  it("says when a trip under way ends, not how long ago it began", () => {
    // It read "2 days ago" — as if the week in the forest were already over.
    expect(relativeDays({ startDate: "2026-09-28", endDate: "2026-10-03" }, today)).toBe(
      "Ends in 3 days"
    );
    expect(relativeDays({ startDate: "2026-09-28", endDate: "2026-10-01" }, today)).toBe(
      "Ends tomorrow"
    );
    expect(relativeDays({ startDate: "2026-09-28", endDate: "2026-09-30" }, today)).toBe(
      "Ends today"
    );
    expect(relativeDays({ startDate: "2026-09-30", endDate: "2026-10-04" }, today)).toBe(
      "Starts today"
    );
  });

  it("counts a past trip from its last day", () => {
    expect(relativeDays({ startDate: "2026-09-20", endDate: "2026-09-29" }, today)).toBe(
      "Yesterday"
    );
    // Mar 22 is 192 days back; from the start it read "200 days ago".
    expect(relativeDays({ startDate: "2026-03-14", endDate: "2026-03-22" }, today)).toBe(
      "6 mo ago"
    );
  });
});

const trip = (over: Partial<Trip>): Trip =>
  ({
    id: "t", title: "Trip", destination: null, color: "var(--chart-1)",
    coverPhotoUrl: null, startDate: "2027-01-12", endDate: null, ...over,
  }) as Trip;

// The owner's January: Charlotte ends on the Saturday Orlando starts.
const CHARLOTTE = trip({
  id: "c", title: "Charlotte & Snowboard", startDate: "2027-01-12", endDate: "2027-01-16",
});
const ORLANDO = trip({
  id: "o", title: "Orlando", startDate: "2027-01-16", endDate: "2027-01-24",
});

const bars = (container: HTMLElement, title: string) =>
  [...container.querySelectorAll<HTMLElement>("[data-slot=trip-bar]")].filter(
    (b) => b.textContent === title
  );

describe("TripsCalendar", () => {
  const draw = () => render(<TripsCalendar trips={[CHARLOTTE, ORLANDO]} today="2027-01-05" />);

  it("grows the bars in from the month's top-left day to its bottom-right one", () => {
    expect(barBeat(0, 0)).toBe(0);
    expect(barBeat(0, 6)).toBe(120);
    expect(barBeat(2, 3)).toBe(180);
    const { container } = draw();
    const [first, second, third] = bars(container, "Orlando");
    expect(first).toHaveClass("chart-grow");
    // Sat 16 is the third week's last day; the weeks it runs on into grow with it.
    expect([first, second, third].map((b) => b.style.getPropertyValue("--chart-at"))).toEqual(["240ms", "240ms", "240ms"]);
  });

  it("draws a trip as one bar a week, not a block a day", () => {
    const { container } = draw();
    // Tue 12 to Sat 16 is one week: one bar, five days long.
    const [charlotte, ...more] = bars(container, "Charlotte & Snowboard");
    expect(more).toHaveLength(0);
    expect(charlotte.style.gridColumn).toBe("3 / span 5");
    // Sat 16 to Sun 24 crosses two week boundaries: three bars, 1 + 7 + 1.
    expect(bars(container, "Orlando").map((b) => b.style.gridColumn)).toEqual([
      "7 / span 1",
      "1 / span 7",
      "1 / span 1",
    ]);
  });

  it("stacks trips that share a day, and grows that week to fit", () => {
    const { container } = draw();
    const [first] = bars(container, "Orlando");
    expect(bars(container, "Charlotte & Snowboard")[0].style.gridRow).toBe("1");
    expect(first.style.gridRow).toBe("2");

    const weeks = [...container.querySelectorAll<HTMLElement>("[data-slot=calendar-week]")];
    expect(weeks.map((w) => w.style.minHeight)).toEqual([
      "64px", "64px", "74px", "64px", "64px", "64px",
    ]);
  });

  it("squares the ends where a week cuts a trip", () => {
    const { container } = draw();
    const [out, through, back] = bars(container, "Orlando");
    expect(out.className).toContain("rounded-l-sm");
    expect(out.className).toContain("rounded-r-none");
    expect(through.className).toContain("rounded-l-none");
    expect(through.className).toContain("rounded-r-none");
    expect(back.className).toContain("rounded-l-none");
    expect(back.className).toContain("rounded-r-sm");
  });

  it("announces a trip once, however many weeks it crosses", () => {
    draw();
    // One link per trip in the tab order; the other bars repeat it.
    expect(screen.getAllByRole("link", { name: /^Orlando,/ })).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Orlando, Jan 16 – 24, 2027" })).toHaveAttribute(
      "href",
      "/portal/entertainment/travel-planner/o"
    );
  });

  it("has no New trip button of its own", () => {
    draw();
    expect(screen.queryByRole("link", { name: "New trip" })).toBeNull();
    // Each day of the month still is one.
    expect(screen.getByRole("link", { name: "New trip on Jan 20, 2027" })).toHaveAttribute(
      "href",
      "/portal/entertainment/travel-planner/new?startDate=2027-01-20"
    );
  });
});

describe("TripsOverview", () => {
  it("says on a trip's card how much of it is paid", () => {
    render(
      <TripsOverview
        trips={[CHARLOTTE, ORLANDO]}
        today="2027-01-05"
        progress={{ [CHARLOTTE.id]: { low: 4000, high: 4500, paid: 1000 } }}
      />
    );
    const bar = screen.getByRole("progressbar", { name: "Paid so far" });
    expect(bar).toBeInTheDocument();
    expect(bar.parentElement).toHaveTextContent(/1[,.]?000.*paid.*4[,.]?000/);
    // A trip with nothing priced carries no bar.
    expect(screen.getAllByRole("progressbar")).toHaveLength(1);
  });

  it("grows a row of cards' bars left to right, at two columns and at three", () => {
    expect(columnBeat(0)).toEqual({ "--at-2": "0ms", "--at-3": "0ms" });
    expect(columnBeat(4)).toEqual({ "--at-2": "0ms", "--at-3": "120ms" });
    expect(columnBeat(5)).toEqual({ "--at-2": "120ms", "--at-3": "240ms" });
  });

  it("puts the List / Calendar switch and the one New trip in the header", () => {
    render(<TripsOverview trips={[CHARLOTTE, ORLANDO]} today="2027-01-05" />);
    const header = screen.getByRole("banner");
    expect(header).toHaveTextContent("Travel Planner");
    expect(header).toContainElement(screen.getByRole("tab", { name: "Calendar" }));
    expect(header).toContainElement(screen.getByRole("tab", { name: "Map" }));
    expect(screen.getAllByRole("link", { name: "New trip" })).toHaveLength(1);
  });

  it("asks for the map only when its tab is opened, and once however often it is", async () => {
    render(<TripsOverview trips={[CHARLOTTE, ORLANDO]} today="2027-01-05" />);
    expect(getTravelMapAction).not.toHaveBeenCalled();
    // Radix's tabs change on mouse down, not on click.
    const open = (name: string): boolean => fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
    open("Map");
    expect(await screen.findByText("the map")).toBeInTheDocument();
    open("List");
    open("Map");
    expect(await screen.findByText("the map")).toBeInTheDocument();
    expect(getTravelMapAction).toHaveBeenCalledOnce();
  });

  it("offers on each view what is done there, and nothing else", async () => {
    render(<TripsOverview trips={[CHARLOTTE, ORLANDO]} today="2027-01-05" />);
    const open = (name: string): boolean => fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
    const actions = (): string[] =>
      ["Share trips", "New trip", "Log a visit"].filter(
        (name) => screen.queryByRole("button", { name }) ?? screen.queryByRole("link", { name })
      );
    expect(actions()).toEqual(["Share trips", "New trip"]);
    open("Calendar");
    expect(actions()).toEqual(["New trip"]);
    open("Map");
    expect(await screen.findByText("the map")).toBeInTheDocument();
    expect(actions()).toEqual(["Log a visit"]);
  });

  it("opens Log a visit on the first press, from the empty page and from the map", async () => {
    const { unmount } = render(<TripsOverview trips={[]} today={today} />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Log a visit" }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    unmount();

    render(<TripsOverview trips={[CHARLOTTE]} today={today} />);
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Map" }), { button: 0 });
    const button = screen.getByRole("button", { name: "Log a visit" });
    fireEvent.click(button);
    const dialog = await screen.findByRole("dialog");
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(button).toHaveFocus());
    fireEvent.click(button);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("offers New trip once when there are no trips yet", () => {
    render(<TripsOverview trips={[]} today="2027-01-05" />);
    expect(screen.getByText("No trips yet")).toBeInTheDocument();
    expect(screen.queryByRole("tab")).toBeNull();
    expect(screen.getAllByRole("link", { name: "New trip" })).toHaveLength(1);
  });
});

describe("a proposal that logs places already visited", () => {
  const pending = (id: string): PendingProposal => ({
    id,
    summary: "Kyoto on the map",
    previews: [],
    visits: [{ id: "v1", action: "add", title: "Kyoto, Japan", places: [{ country: "JP", region: null }] }],
    count: 1,
    applying: false,
    settling: false,
    apply: vi.fn(),
    discard: vi.fn(),
  });

  it("opens the map with them on it, once: the reader may go back to the list", async () => {
    const { rerender } = render(
      <PendingProposalProvider value={pending("p1")}>
        <TripsOverview trips={[trip({ id: "a", title: "Orlando" })]} today={today} />
      </PendingProposalProvider>
    );
    expect(await screen.findByText("the map · Kyoto, Japan")).toBeInTheDocument();

    fireEvent.mouseDown(screen.getByRole("tab", { name: "List" }));
    rerender(
      <PendingProposalProvider value={pending("p1")}>
        <TripsOverview trips={[trip({ id: "a", title: "Orlando" })]} today={today} />
      </PendingProposalProvider>
    );
    expect(screen.getByRole("tab", { name: "List" })).toHaveAttribute("aria-selected", "true");
  });

  it("has a map to show them on even with no trip and no visit yet", async () => {
    render(
      <PendingProposalProvider value={pending("p2")}>
        <TripsOverview trips={[]} today={today} />
      </PendingProposalProvider>
    );
    expect(await screen.findByText("the map · Kyoto, Japan")).toBeInTheDocument();
  });
});

vi.mock("./trips-share-dialog", () => ({
  preloadTripsShare: vi.fn(async () => undefined),
  TripsShareDialog: ({ tripIds, open }: { tripIds: string[]; open: boolean }) => (open ? <div>sharing {tripIds.join("+")}</div> : null),
}));

describe("picking trips to share together", () => {
  const TRIPS = [
    trip({ id: "a", title: "Charlotte", startDate: "2027-02-10" }),
    trip({ id: "b", title: "Orlando", startDate: "2027-03-05" }),
  ];

  it("is not offered with one trip: its own page shares it", () => {
    render(<TripsOverview trips={[TRIPS[0]]} today={today} />);
    expect(screen.queryByRole("button", { name: "Share trips" })).toBeNull();
  });

  it("turns the cards into things to pick, and waits for a second before sharing", () => {
    render(<TripsOverview trips={TRIPS} today={today} />);
    expect(screen.getAllByRole("link", { name: /Charlotte|Orlando/ })).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: "Share trips" }));

    const boxes = screen.getAllByRole("checkbox");
    expect(boxes.map((box) => box.getAttribute("aria-checked"))).toEqual(["false", "false"]);
    expect(screen.queryByRole("link", { name: /Charlotte/ })).toBeNull();
    const share = screen.getByRole("button", { name: "Share" }) as HTMLButtonElement;
    expect(share.disabled).toBe(true);

    fireEvent.click(boxes[0]);
    expect(screen.getByRole("status").textContent).toBe("1picked · one more");
    expect(share.disabled).toBe(true);
    fireEvent.click(boxes[1]);
    expect(screen.getByRole("status").textContent).toBe("2picked");
    expect(share.disabled).toBe(false);
    expect(screen.getByRole("banner")).toContainElement(share);
    fireEvent.click(share);
    expect(screen.getByText("sharing a+b")).toBeTruthy();
    fireEvent.click(boxes[0]);
    expect(boxes[0].getAttribute("aria-checked")).toBe("false");
  });

  it("keeps each card in place, so its bar does not fill again", () => {
    render(
      <TripsOverview
        trips={[CHARLOTTE, ORLANDO]}
        today="2027-01-05"
        progress={{ c: { paid: 100, low: 200, high: 300 } }}
      />
    );
    const bar = screen.getByRole("progressbar", { name: "Paid so far" });
    fireEvent.click(screen.getByRole("button", { name: "Share trips" }));
    expect(bar).toBeInTheDocument();
    const box = screen.getByRole("checkbox", { name: /Charlotte/ });
    fireEvent.keyDown(box, { key: " " });
    expect(box).toHaveAttribute("aria-checked", "true");
    // Picking never follows the link underneath.
    expect(fireEvent.click(box)).toBe(false);
    expect(box).toHaveAttribute("aria-checked", "false");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(bar).toBeInTheDocument();
  });

  it("goes back to the list on Cancel and on Escape", () => {
    render(<TripsOverview trips={TRIPS} today={today} />);
    fireEvent.click(screen.getByRole("button", { name: "Share trips" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Share trips" }));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.getAllByRole("link", { name: /Charlotte|Orlando/ })).toHaveLength(2);
  });
});
