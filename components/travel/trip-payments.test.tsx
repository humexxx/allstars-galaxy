// @vitest-environment jsdom
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { rowBeat, TripPayments, type PaymentsTraveller } from "./trip-payments";
import type { TripContribution } from "@/types/travel";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/actions/travel", () => ({
  addTripContributionAction: vi.fn(),
  deleteTripContributionAction: vi.fn(),
}));

const TRAVELLERS: PaymentsTraveller[] = [
  { id: "j", name: "Jason Hume", isYou: true, owedLow: 2300, owedHigh: 2500 },
  { id: "b", name: "Bruno Fabián", isYou: false, owedLow: 2300, owedHigh: 2500 },
];

const paid = (over: Partial<TripContribution>): TripContribution =>
  ({
    id: "c1",
    tripId: "t1",
    memberId: "b",
    amount: "300.00",
    note: null,
    paidOn: "2026-08-16",
    createdAt: new Date(),
    ...over,
  }) as TripContribution;

const CONTRIBUTIONS = [paid({}), paid({ id: "c2", memberId: "j", amount: "500.00" })];

function renderCard(selected: string | null) {
  return render(
    <TripPayments
      tripId="t1"
      currency="USD"
      travellers={TRAVELLERS}
      contributions={CONTRIBUTIONS}
      selected={selected}
    />
  );
}

describe("a payment in another currency", () => {
  it("reads in the currency it was paid in and counts at the trip's rate", () => {
    render(
      <TripPayments
        tripId="t1"
        currency="USD"
        travellers={TRAVELLERS}
        contributions={[paid({ amount: "113.00", currency: "EUR", exchangeRate: "1.10000000" })]}
        selected="b"
      />
    );

    expect(screen.getByText("€113")).toBeInTheDocument();
    expect(screen.getByText("≈ $124.30")).toBeInTheDocument();
    // The headline is the trip's money.
    expect(screen.getAllByText("$124.30").length).toBeGreaterThan(0);
  });
});

describe("who has paid what", () => {
  it("lists each traveller's standing while nobody is singled out, and selects on a click", () => {
    const onSelect = vi.fn();
    render(
      <TripPayments
        tripId="t1"
        currency="USD"
        travellers={[...TRAVELLERS, { id: "x", name: "Guest", isYou: false, owedLow: 0, owedHigh: 0 }]}
        contributions={CONTRIBUTIONS}
        selected={null}
        onSelect={onSelect}
      />
    );

    const list = screen.getByRole("list", { name: "Paid by traveller" });
    // Somebody who owes nothing and paid nothing has no line.
    expect(within(list).getAllByRole("button")).toHaveLength(2);
    fireEvent.click(within(list).getByRole("button", { name: /Bruno/ }));
    expect(onSelect).toHaveBeenCalledWith("b");
  });

  it("keeps the row that was pressed, and a second press goes back to everybody", () => {
    const onSelect = vi.fn();
    render(
      <TripPayments tripId="t1" currency="USD" travellers={TRAVELLERS} contributions={CONTRIBUTIONS} selected="b" onSelect={onSelect} />
    );

    const row = within(screen.getByRole("list", { name: "Paid by traveller" })).getByRole("button", { name: /Bruno/ });
    expect(row).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(row);
    expect(onSelect).toHaveBeenCalledWith(null);
  });
});

describe("the meters' arrival", () => {
  it("grows each traveller's bar a beat after the total and the row above, then together past six", () => {
    expect(rowBeat(0)).toEqual({ "--chart-at": "120ms" });
    expect(rowBeat(1)).toEqual({ "--chart-at": "240ms" });
    expect(rowBeat(5)).toEqual(rowBeat(9));
  });

  it("fills a settled traveller's bar in the colour of their tick", () => {
    const { container } = render(
      <TripPayments
        tripId="t1"
        currency="USD"
        travellers={TRAVELLERS}
        contributions={[...CONTRIBUTIONS, paid({ id: "c3", memberId: "b", amount: "2000.00" })]}
        selected={null}
      />
    );
    const fills = [...container.querySelectorAll("[data-slot=progress-indicator]")];
    // The total first, then Jason (short), then Bruno (square).
    expect(fills).toHaveLength(3);
    expect(fills[1]).toHaveClass("bg-primary");
    expect(fills[2]).toHaveClass("bg-success");
    expect(fills[2]).not.toHaveClass("bg-primary");
  });

  it("measures the total against the high estimate, tinting the stretch above the low one", () => {
    renderCard(null);
    const bar = screen.getByRole("progressbar", { name: "Paid so far" });
    // $800 of $4,600 ~ $5,000: the track runs to $5,000, the low estimate at 92%.
    expect(bar.style.backgroundImage).toContain("transparent 92%");
    expect(bar.querySelector<HTMLElement>("[data-slot=progress-indicator]")!.style.transform).toBe("translateX(-84%)");
  });
});

describe("TripPayments", () => {
  it("adds up everybody when nobody is selected", () => {
    renderCard(null);

    expect(screen.getByText("$800")).toBeInTheDocument();
    expect(screen.getByText("of $4,600 ~ $5,000")).toBeInTheDocument();
  });

  it("narrows to one traveller's payments when they are selected", () => {
    renderCard("b");

    const rows = screen.getByRole("list", { name: "Payments" });
    expect(within(rows).getAllByText("$300")).toHaveLength(1);
    expect(within(rows).queryByText("$500")).not.toBeInTheDocument();
    expect(screen.getByText("of $2,300 ~ $2,500")).toBeInTheDocument();
  });

  it("shows what a payment leaves outstanding", () => {
    renderCard("b");

    expect(screen.getByText(/\$2,000 still to go/)).toBeInTheDocument();
  });

  it("keeps the paid figure exact while the estimate stays a range", () => {
    // Money either moved or it did not. Rendering what was paid as a range
    // too would suggest the bank statement is also a guess.
    renderCard("b");

    expect(screen.getAllByText("$300").length).toBeGreaterThan(0);
    expect(screen.queryByText(/\$300 – /)).not.toBeInTheDocument();
  });

  it("names who paid only when the list mixes people", () => {
    const mixed = renderCard(null);
    expect(
      within(within(mixed.container).getByRole("list", { name: "Payments" })).getByText("Bruno Fabián")
    ).toBeInTheDocument();
    mixed.unmount();

    const focused = renderCard("b");
    // The rows carry no name: the card already says whose list this is.
    expect(
      within(within(focused.container).getByRole("list", { name: "Payments" })).queryByText("Bruno Fabián")
    ).toBeNull();
  });

  it("logs a payment through the same dialog that corrects one", async () => {
    // Both ask for the same four things. Separate forms made them look like
    // different work and had to be kept in step by hand.
    renderCard("b");

    fireEvent.click(screen.getByRole("button", { name: /Log payment/i }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Amount")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Paid on")).toBeInTheDocument();
    // Nothing to remove yet.
    expect(within(dialog).queryByRole("button", { name: /delete/i })).toBeNull();
  });

  it("does not ask who paid when the card has already answered it", async () => {
    renderCard("b");

    fireEvent.click(screen.getByRole("button", { name: /Log payment/i }));
    expect(within(await screen.findByRole("dialog")).queryByText("Who paid")).toBeNull();
  });

  it("asks who paid when the list is everybody's", async () => {
    renderCard(null);

    fireEvent.click(screen.getByRole("button", { name: /Log payment/i }));
    expect(within(await screen.findByRole("dialog")).getByText("Who paid")).toBeInTheDocument();
  });

  it("says so plainly when a traveller has paid nothing", () => {
    render(
      <TripPayments
        tripId="t1"
        currency="USD"
        travellers={TRAVELLERS}
        contributions={[]}
        selected="j"
      />
    );

    expect(screen.getByText("Nothing from you yet")).toBeInTheDocument();
  });

  it("refuses to take a payment before there is anybody to take it from", () => {
    render(
      <TripPayments
        tripId="t1"
        currency="USD"
        travellers={[]}
        contributions={[]}
        selected={null}
      />
    );

    expect(screen.getByText("No travellers yet")).toBeInTheDocument();
    expect(screen.queryByText("Log payment")).not.toBeInTheDocument();
  });
});

describe("TripPayments records", () => {
  it("makes the whole record the target rather than a hover button", () => {
    // The delete button used to hold space at the right of every row, which
    // is what pushed each amount off the card's edge.
    renderCard(null);

    expect(screen.queryByLabelText("Delete payment")).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Bruno Fabián/ }).length).toBeGreaterThan(0);
  });

  it("opens the record when it is tapped", async () => {
    renderCard("b");

    fireEvent.click(within(screen.getByRole("list", { name: "Payments" })).getByRole("button", { name: /\$300/ }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /delete/i })).toBeInTheDocument();
  });
});

describe("the payment dialog's date", () => {
  it("offers today in the reader's own timezone", async () => {
    // `toISOString()` west of Greenwich in the evening already reads as
    // tomorrow, so a payment logged tonight was dated for a day that has not
    // happened yet.
    renderCard("b");
    fireEvent.click(screen.getByRole("button", { name: /Log payment/i }));

    // The picker shows the day rather than holding a YYYY-MM-DD value, so
    // check the local day and year are what it reads.
    const now = new Date();
    const field = within(await screen.findByRole("dialog")).getByLabelText("Paid on");
    expect(field).toHaveTextContent(new RegExp(`\\b${now.getDate()}\\b`));
    expect(field).toHaveTextContent(String(now.getFullYear()));
  });

  it("associates every label with its control", async () => {
    // getByLabel finding nothing is a screen reader finding nothing.
    renderCard(null);
    fireEvent.click(screen.getByRole("button", { name: /Log payment/i }));
    const dialog = within(await screen.findByRole("dialog"));

    expect(dialog.getByLabelText("Who paid")).toBeInTheDocument();
    expect(dialog.getByLabelText("Amount")).toBeInTheDocument();
    expect(dialog.getByLabelText("Paid on")).toBeInTheDocument();
  });
});
