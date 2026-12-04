// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { PublicBundleTrip } from "@/types/travel";

import { PublicBundleView, bundleBill } from "./public-bundle-view";

const trip = (over: Partial<PublicBundleTrip>): PublicBundleTrip => ({
  token: "tok-a",
  title: "Charlotte",
  destination: "Charlotte, North Carolina",
  startDate: "2027-02-10",
  endDate: "2027-02-14",
  coverPhotoUrl: null,
  color: "var(--chart-1)",
  currency: "USD",
  scope: null,
  ...over,
});
const bill = (owedLow: number, owedHigh: number, paid: number) => ({ memberName: "Bruno", owedLow, owedHigh, paid });

describe("bundleBill", () => {
  it("adds the reader's part of every trip", () => {
    expect(bundleBill([trip({ scope: bill(460, 480, 200) }), trip({ token: "tok-b", scope: bill(450, 450, 100) })])).toEqual({
      low: 910,
      high: 930,
      paid: 300,
      currency: "USD",
    });
  });

  it("has no figure when a trip carries no bill, or the trips are in two currencies", () => {
    expect(bundleBill([trip({ scope: bill(1, 1, 0) }), trip({})])).toBeNull();
    expect(bundleBill([trip({ scope: bill(1, 1, 0) }), trip({ scope: bill(1, 1, 0), currency: "EUR" })])).toBeNull();
  });
});

describe("PublicBundleView", () => {
  it("names who it is for, totals their part and links each trip to its own page", () => {
    render(
      <PublicBundleView
        bundle={{
          memberName: "Bruno",
          inviteeEmail: null,
          trips: [
            trip({ scope: bill(460, 480, 200) }),
            trip({ token: "tok-b", title: "Orlando", startDate: "2027-03-05", endDate: "2027-03-09", scope: bill(450, 450, 450) }),
          ],
        }}
        token="SET"
      />
    );
    expect(screen.getByRole("heading", { level: 1, name: "Bruno's trips" })).toBeTruthy();
    expect(screen.getByText("Bruno's part, both trips")).toBeTruthy();
    expect(screen.getByText("$260 still to go")).toBeTruthy();
    const links = screen.getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["/trips/tok-a?set=SET", "/trips/tok-b?set=SET"]);
    expect(links[1].textContent).toContain("Paid");
  });

  it("shows plans alone on a link without money", () => {
    render(<PublicBundleView bundle={{ memberName: null, inviteeEmail: null, trips: [trip({}), trip({ token: "tok-b", title: "Orlando" })] }} token="SET" />);
    expect(screen.getByRole("heading", { level: 1, name: "Trips shared with you" })).toBeTruthy();
    expect(screen.queryByText(/still to go|part/)).toBeNull();
  });
});
