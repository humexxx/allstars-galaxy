// @vitest-environment jsdom
import { useState } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TravellerBar, type TravellerView } from "./traveller-bar";

const TRAVELLERS: TravellerView[] = [
  { id: "j", name: "Jason Hume", owedLow: 2300, owedHigh: 2500, isYou: true },
  { id: "b", name: "Bruno Fabián", owedLow: 2300, owedHigh: 2500 },
];

/** The bar is controlled; the parent owns the selection because it also
 *  re-costs the itinerary. This stands in for that parent. */
function Harness({ travellers = TRAVELLERS }: { travellers?: TravellerView[] }) {
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <TravellerBar
      travellers={travellers}
      total={4600}
      totalHigh={5000}
      currency="USD"
      selected={selected}
      onSelect={setSelected}
    />
  );
}

describe("TravellerBar", () => {
  it("shows the trip total by default", () => {
    // The total is the anchor: it is the one figure that does not move when a
    // different face is clicked.
    render(<Harness />);

    expect(screen.getByText("$4,600 ~ $5,000")).toBeInTheDocument();
    expect(screen.getByText("trip total")).toBeInTheDocument();
  });

  it("swaps to a traveller's share when they are selected", () => {
    render(<Harness />);

    fireEvent.click(screen.getByRole("button", { name: /Bruno Fabián/ }));
    expect(screen.getByText("$2,300 ~ $2,500")).toBeInTheDocument();
    expect(screen.getByText("Bruno Fabián pays")).toBeInTheDocument();
  });

  it("keeps a person's share a range too", () => {
    // A trip made of estimates cannot give anybody an exact bill. Showing the
    // low end alone made a $2,300–$2,500 share read as settled.
    render(<Harness />);

    fireEvent.click(screen.getByRole("button", { name: /Bruno Fabián/ }));
    expect(screen.queryByText("$2,300")).not.toBeInTheDocument();
  });

  it("says 'you pay' rather than naming the signed-in traveller", () => {
    render(<Harness />);

    fireEvent.click(screen.getByRole("button", { name: /Jason Hume \(you\)/ }));
    expect(screen.getByText("you pay")).toBeInTheDocument();
  });

  it("offers an explicit way back to the total", () => {
    // Clicking the selected face again also works, but nothing said so.
    render(<Harness />);

    fireEvent.click(screen.getByRole("button", { name: /Bruno Fabián/ }));
    fireEvent.click(screen.getByText("All"));
    expect(screen.getByText("trip total")).toBeInTheDocument();
  });

  it("deselects when the same traveller is clicked twice", () => {
    render(<Harness />);

    const bruno = screen.getByRole("button", { name: /Bruno Fabián/ });
    fireEvent.click(bruno);
    fireEvent.click(bruno);
    expect(screen.getByText("trip total")).toBeInTheDocument();
  });

  it("names each traveller, since two initials cannot", () => {
    // "Jason Hume" and "Jafet" both render as one chip of initials, and on a
    // phone a native `title` never appears at all.
    render(<Harness />);

    expect(
      screen.getByRole("button", { name: "Jason Hume (you)" })
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Bruno Fabián" })).toBeInTheDocument();
  });

  it("shows only the total when the trip has nobody: travellers are added from Edit", () => {
    render(<Harness travellers={[]} />);

    expect(screen.getByText("trip total")).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
