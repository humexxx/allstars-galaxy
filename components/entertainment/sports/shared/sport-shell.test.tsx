// @vitest-environment jsdom
import type { ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import { SportHubControls, SportShell } from "./sport-shell";

/**
 * `hub`, when given, is what the sports hub sets at the end of the name row;
 * `menu`, the competitions the title switches to.
 */
function renderShell(
  defaultValue = "overview",
  hub?: ReactNode,
  menu?: ReactNode
): ReturnType<typeof render> {
  const shell = (
    <Tabs defaultValue={defaultValue}>
      <SportShell
        emoji="⚽"
        title="UEFA Champions League"
        subtitle="Europe · Season 2026"
        titleMenu={menu}
        tabs={
          <TabsList variant="line">
            <TabsTrigger value="overview">Overview</TabsTrigger>
            <TabsTrigger value="knockout">Knockout</TabsTrigger>
          </TabsList>
        }
      >
        <TabsContent value="overview">Matches</TabsContent>
        <TabsContent value="knockout">Bracket</TabsContent>
      </SportShell>
    </Tabs>
  );
  return render(
    hub ? <SportHubControls.Provider value={hub}>{shell}</SportHubControls.Provider> : shell
  );
}

/** The sticky row the tablist sits in (through its sideways scroller). */
const tabsRow = (): HTMLElement => screen.getByRole("tablist").closest<HTMLElement>(".sticky")!;

/** The row with the h1, which scrolls away above the tabs row. */
const nameRow = (): HTMLElement => tabsRow().previousElementSibling as HTMLElement;

const HUB = (
  <>
    <button type="button">Manage favorites (2)</button>
    <button type="button">⚽ Football, change sport</button>
  </>
);

const rect = (top: number, bottom: number): DOMRect =>
  ({ top, bottom, left: 0, right: 0, width: 0, height: bottom - top, x: 0, y: top }) as DOMRect;

/** The tabs row reaches `barBottom`; the panel's box starts at `contentTop`. */
function place(barBottom: number, contentTop: number): void {
  const content = screen.getByRole("tabpanel").parentElement!;
  vi.spyOn(tabsRow(), "getBoundingClientRect").mockReturnValue(rect(barBottom - 48, barBottom));
  vi.spyOn(content, "getBoundingClientRect").mockReturnValue(rect(contentTop, contentTop + 2000));
}

const span = (left: number, right: number): DOMRect =>
  ({ left, right, top: 0, bottom: 0, width: right - left, height: 0, x: left, y: 0 }) as DOMRect;

/** A 300px tabs row whose selected tab spans `selected`; anything else is empty. */
function placeSideways(selected: [number, number]): void {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement
  ) {
    if (this.getAttribute("role") === "tab" && this.getAttribute("aria-selected") === "true") {
      return span(...selected);
    }
    if (this.firstElementChild?.getAttribute("role") === "tablist") return span(0, 300);
    return span(0, 0);
  });
}

type ReportScroll = (entries: Partial<IntersectionObserverEntry>[]) => void;

/** Replaces IntersectionObserver; the returned function reports the name row's position. */
function stubScrolledAway(): ReportScroll {
  let report: ReportScroll = () => {};
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: ReportScroll) {
        report = callback;
      }
      observe(): void {}
      disconnect(): void {}
    }
  );
  return (entries) => report(entries);
}

const pick = (name: string): void => {
  fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });
};

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SportShell", () => {
  it("leads with the sport's emoji from the registry, unless the view brings its own", () => {
    const { unmount } = render(
      <SportShell sportId="padel" title="Padel">
        <div />
      </SportShell>
    );
    expect(screen.getByText("🏓")).toBeInTheDocument();
    unmount();

    render(
      <SportShell sportId="football" emoji="🏆" title="World Cup">
        <div />
      </SportShell>
    );
    expect(screen.getByText("🏆")).toBeInTheDocument();
    expect(screen.queryByText("⚽")).toBeNull();
  });

  it("names the page: the competition is the one h1", () => {
    renderShell();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("UEFA Champions League");
    expect(screen.getByText("Europe · Season 2026")).toBeInTheDocument();
  });

  it("keeps the tabs in a sticky row of their own, clear of the app header", () => {
    renderShell();
    const row = tabsRow();
    expect(row).toHaveClass("sticky", "top-0", "bg-background", "border-b");
    // What globals.css keys the content's scroll margin on, so focus is not left under the bar.
    expect(row).toHaveAttribute("data-sport-tabs");
    // The name is a row above it, which scrolls away.
    expect(row.contains(screen.getByRole("heading", { level: 1 }))).toBe(false);
  });

  it("lets the tabs scroll sideways inside their row rather than widen the page", () => {
    renderShell();
    const row = tabsRow();
    const scroller = screen.getByRole("tablist").parentElement!;
    expect(row).toHaveClass("min-w-0");
    expect(scroller.parentElement).toBe(row);
    expect(scroller).toHaveClass("min-w-0", "overflow-x-auto", "overflow-y-hidden");
  });

  it("makes the title the competitions' menu, in the heading's own type", () => {
    renderShell("overview", undefined, <DropdownMenuItem>LaLiga</DropdownMenuItem>);
    const heading = screen.getByRole("heading", { level: 1, name: "UEFA Champions League" });
    const title = within(heading).getByRole("button", { name: "UEFA Champions League" });
    expect(title).toHaveAttribute("aria-haspopup", "menu");
    // The stuck bar is the tabs alone.
    expect(within(tabsRow()).queryAllByRole("button")).toHaveLength(0);

    // Radix opens its menu on pointerdown, which jsdom's clicks lack; Enter opens it too.
    fireEvent.keyDown(title, { key: "Enter" });
    expect(within(screen.getByRole("menu")).getByRole("menuitem", { name: "LaLiga" })).toBeInTheDocument();
  });

  it("pulls the heading out by the title button's padding, so the button is never capped short of the name", () => {
    renderShell("overview", undefined, <DropdownMenuItem>LaLiga</DropdownMenuItem>);
    const heading = screen.getByRole("heading", { level: 1 });
    const title = within(heading).getByRole("button");
    expect(heading).toHaveClass("-mx-2");
    expect(title).toHaveClass("px-2", "max-w-full");
    expect(title).not.toHaveClass("-mx-2");
  });

  it("draws the title button's focus ring at full strength", () => {
    renderShell("overview", undefined, <DropdownMenuItem>LaLiga</DropdownMenuItem>);
    const title = within(screen.getByRole("heading", { level: 1 })).getByRole("button");
    expect(title).toHaveClass("focus-visible:ring-2", "focus-visible:ring-ring");
    expect(title).not.toHaveClass("focus-visible:ring-ring/50");
  });

  it("keeps a title with nothing to switch to as plain text", () => {
    renderShell();
    const heading = screen.getByRole("heading", { level: 1 });
    expect(within(heading).queryByRole("button")).toBeNull();
    expect(heading).not.toHaveClass("-mx-2");
  });

  it("sets the hub's favourites and sport picker at the end of the name row", () => {
    renderShell("overview", HUB);
    const favorites = screen.getByRole("button", { name: "Manage favorites (2)" });
    const sport = screen.getByRole("button", { name: "⚽ Football, change sport" });
    const end = nameRow().lastElementChild!;
    expect(end).toHaveClass("flex");
    expect(end).not.toHaveClass("hidden");
    expect(end).toContainElement(favorites);
    expect(end).toContainElement(sport);
    expect(end).not.toContainElement(screen.getByRole("heading", { level: 1 }));
    // Favourites first, then the sport.
    expect(favorites.compareDocumentPosition(sport) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // They scroll away with the name.
    expect(tabsRow()).not.toContainElement(favorites);
    expect(tabsRow()).not.toContainElement(sport);
  });

  it("keeps the hub's controls off a phone on a page under a sport, where the breadcrumb leads back", () => {
    render(
      <SportHubControls.Provider value={HUB}>
        <SportShell sportId="f1" title="Monaco Grand Prix" parent={{ label: "Formula 1", href: "/f1" }}>
          Race
        </SportShell>
      </SportHubControls.Provider>
    );
    const end = screen.getByRole("button", { name: "Manage favorites (2)" }).parentElement!;
    expect(end).toHaveClass("hidden", "@5xl:flex");
    expect(end).not.toHaveClass("flex");
    expect(screen.getByRole("link", { name: "Formula 1" })).toHaveAttribute("href", "/f1");
  });

  it("leaves the name row to the name outside the hub", () => {
    renderShell();
    expect(nameRow().children).toHaveLength(1);
    expect(within(nameRow()).queryAllByRole("button")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /change sport/ })).toBeNull();
  });

  it("puts a small copy of the name in the tabs row once the name has scrolled away", () => {
    let report: (entries: Partial<IntersectionObserverEntry>[]) => void = () => {};
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: (entries: Partial<IntersectionObserverEntry>[]) => void) {
          report = callback;
        }
        observe(): void {}
        disconnect(): void {}
      }
    );
    renderShell();
    const row = tabsRow();
    expect(within(row).queryByText("UEFA Champions League")).toBeNull();

    act(() => report([{ isIntersecting: false, boundingClientRect: rect(-80, -10) }]));
    expect(within(row).getByText("UEFA Champions League")).toBeInTheDocument();
    // Still one h1: the copy is for the eye.
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);

    act(() => report([{ isIntersecting: true, boundingClientRect: rect(120, 180) }]));
    expect(within(row).queryByText("UEFA Champions League")).toBeNull();
    vi.unstubAllGlobals();
  });

  it("starts the first tab's word on the page's edge, except beside the small name", () => {
    const report = stubScrolledAway();
    renderShell();
    const scroller = screen.getByRole("tablist").parentElement!;
    expect(scroller).toHaveClass("-ml-4");

    act(() => report([{ isIntersecting: false, boundingClientRect: rect(-80, -10) }]));
    expect(scroller).not.toHaveClass("-ml-4");
    vi.unstubAllGlobals();
  });

  it("shows only the emoji in the stuck bar on a phone, the name too from @xl", () => {
    const report = stubScrolledAway();
    renderShell();
    act(() => report([{ isIntersecting: false, boundingClientRect: rect(-80, -10) }]));

    const copy = within(tabsRow()).getByText("UEFA Champions League");
    expect(copy).toHaveClass("hidden", "@xl:block");
    expect(within(tabsRow()).getByText("⚽")).not.toHaveClass("hidden");
    vi.unstubAllGlobals();
  });

  it("keeps the name in the stuck bar at every width when there is no emoji", () => {
    const report = stubScrolledAway();
    render(
      <SportShell title="Kuwait Major" tabs={<div role="tablist" />}>
        <div />
      </SportShell>
    );
    act(() => report([{ isIntersecting: false, boundingClientRect: rect(-80, -10) }]));

    expect(within(tabsRow()).getByText("Kuwait Major")).not.toHaveClass("hidden");
    vi.unstubAllGlobals();
  });

  it("slides the tabs row back to the selected tab when the compact name takes its room", () => {
    const report = stubScrolledAway();
    placeSideways([100, 180]);
    renderShell("knockout");
    const scroller = screen.getByRole("tablist").parentElement!;
    expect(scroller.scrollLeft).toBe(0);

    placeSideways([260, 340]);
    act(() => report([{ isIntersecting: false, boundingClientRect: rect(-80, -10) }]));

    expect(scroller.scrollLeft).toBe(40);
    vi.unstubAllGlobals();
  });

  it("puts a new tab's top back under the bar when the bar is stuck", async () => {
    const scrollBy = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    renderShell();
    // Read 400px into the panel: its top is 296px above the bar's foot.
    place(104, -296);

    pick("Knockout");

    await waitFor(() => expect(scrollBy).toHaveBeenCalledWith({ top: -400 }));
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Bracket");
  });

  it("leaves the page where it is when the bar is not stuck", async () => {
    const scrollBy = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    renderShell();
    place(240, 240);

    pick("Knockout");

    await waitFor(() => expect(screen.getByRole("tabpanel")).toHaveTextContent("Bracket"));
    await Promise.resolve();
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it("slides the tabs row, not the page, to a selected tab cut off at its edge", () => {
    const scrollBy = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
    placeSideways([260, 340]);
    renderShell("knockout");
    const scroller = screen.getByRole("tablist").parentElement!;
    expect(scroller.scrollLeft).toBe(40);
    expect(scrollBy).not.toHaveBeenCalled();
  });

  it("slides back to a selected tab that sits before the row's left edge", async () => {
    placeSideways([0, 80]);
    renderShell();
    const scroller = screen.getByRole("tablist").parentElement!;
    scroller.scrollLeft = 120;
    placeSideways([-60, 20]);

    pick("Knockout");

    await waitFor(() => expect(scroller.scrollLeft).toBe(60));
  });

  it("leaves the tabs row alone when the selected tab is in full view", () => {
    placeSideways([100, 180]);
    renderShell("knockout");
    expect(screen.getByRole("tablist").parentElement!.scrollLeft).toBe(0);
  });
});

describe("SportShell under a parent page", () => {
  const under = (siblings?: Parameters<typeof SportShell>[0]["siblings"]): void => {
    render(
      <SportShell
        sportId="f1"
        title="Abu Dhabi Grand Prix"
        parent={{ label: "Formula 1", href: "/sports?sport=f1" }}
        siblings={siblings}
      >
        Race
      </SportShell>
    );
  };

  it("leads the name with a button back to the parent", () => {
    under();
    expect(screen.getByRole("link", { name: "Back to Formula 1" })).toHaveAttribute("href", "/sports?sport=f1");
    expect(screen.queryByRole("navigation", { name: "Previous and next" })).not.toBeInTheDocument();
  });

  it("steps to the pages either side, and switches the arrow off at the end of the series", () => {
    under({ previous: { label: "Las Vegas Grand Prix", href: "/f1/22" } });
    const pager = screen.getByRole("navigation", { name: "Previous and next" });
    expect(within(pager).getByRole("link", { name: "Previous: Las Vegas Grand Prix" })).toHaveAttribute("href", "/f1/22");
    expect(within(pager).getByRole("button", { name: "No next one" })).toBeDisabled();
  });
});
