// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { FoodHistorySummary, FoodNextReward, FoodStoreCard, ordersToNextReward, summarizeFoodOrders } from "./food-side-cards";
import type { FoodPoints, PastFoodOrder } from "@/types/integrations";

const NOW = new Date("2026-12-21T18:00:00Z");
const order = (id: string, createdAt: string, items: PastFoodOrder["items"]): PastFoodOrder => ({
  id,
  createdAt,
  total: 10_000,
  status: "fulfilled",
  items,
});
const ORDERS = [
  order("1", "2025-11-02T20:00:00Z", [{ name: "Pepperoni", quantity: 1 }]),
  order("2", "2026-03-10T20:00:00Z", [{ name: "Hawaiana", quantity: 2 }]),
  order("3", "2026-12-19T00:26:00Z", [{ name: "Hawaiana", quantity: 1 }, { name: "Pepperoni", quantity: 1 }]),
];
const POINTS: FoodPoints = {
  total: 30,
  pending: 0,
  rewards: [
    { id: 1, name: "Pizza", points: 70, image: null },
    { id: 2, name: "Brownie", points: 40, image: null },
    { id: 3, name: "Sauce", points: 20, image: null },
  ],
};

describe("summarizeFoodOrders", () => {
  it("counts this year's orders, the item ordered most and the days since the last", () => {
    expect(summarizeFoodOrders(ORDERS, NOW)).toEqual({
      year: 2026,
      thisYear: 2,
      favourite: { name: "Hawaiana", times: 3 },
      daysSinceLast: 2,
    });
  });

  it("has nothing to say without orders", () => {
    expect(summarizeFoodOrders([], NOW)).toEqual({ year: 2026, thisYear: 0, favourite: null, daysSinceLast: null });
  });

  it("counts calendar days on the reader's clock, not 24-hour blocks", () => {
    // 18 Dec 6:26 PM in Costa Rica to 21 Dec noon: three days, though under 72 hours.
    expect(summarizeFoodOrders(ORDERS, NOW, "America/Costa_Rica").daysSinceLast).toBe(3);
    // 11 PM to 1 AM the next morning is yesterday, not today.
    const late = [order("4", "2026-12-21T05:00:00Z", [{ name: "Pepperoni", quantity: 1 }])];
    expect(summarizeFoodOrders(late, new Date("2026-12-21T07:00:00Z"), "America/Costa_Rica").daysSinceLast).toBe(1);
  });

  it("takes the year from the reader's day", () => {
    // 1 Jan 2027 at 1 AM UTC is still New Year's Eve in Costa Rica.
    const eve = new Date("2027-01-01T01:00:00Z");
    expect(summarizeFoodOrders(ORDERS, eve, "America/Costa_Rica")).toMatchObject({ year: 2026, thisYear: 2 });
    expect(summarizeFoodOrders(ORDERS, eve)).toMatchObject({ year: 2027, thisYear: 0 });
  });
});

describe("ordersToNextReward", () => {
  it("picks the cheapest reward not yet reached and rounds the orders up", () => {
    expect(ordersToNextReward(POINTS, 4)).toMatchObject({ reward: { name: "Brownie" }, left: 10, orders: 3 });
  });

  it("cannot count orders without the usual order's points", () => {
    expect(ordersToNextReward(POINTS, null).orders).toBeNull();
  });

  it("has no next reward once every one is reached", () => {
    expect(ordersToNextReward({ ...POINTS, total: 100 }, 12).reward).toBeNull();
  });
});

describe("side cards", () => {
  it("shows the store with its hours and a number to call", () => {
    render(
      <FoodStoreCard
        now={new Date("2026-12-18T21:00:00Z")}
        store={{
          name: "Papa Johns San Joaquín",
          open: true,
          waitMinutes: 30,
          cash: true,
          card: false,
          sinpe: true,
          phone: "+506 22589999",
          address: "Plaza Acacia, Heredia",
          latitude: 9.998,
          longitude: -84.144,
          hours: [{ day: "friday", opens: "11:00", closes: "22:00" }],
        }}
      />
    );
    expect(screen.getByText("Delivers today 11 AM – 10 PM")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Call the store/ })).toHaveAttribute("href", "tel:+50622589999");
  });

  it("sums up the history", () => {
    render(<FoodHistorySummary orders={ORDERS} now={NOW} shownAtMost={20} />);
    expect(screen.getByText("Orders in 2026")).toBeInTheDocument();
    expect(screen.getByText("Hawaiana")).toBeInTheDocument();
    expect(screen.getByText("2 days ago")).toBeInTheDocument();
  });

  it("dates the last order on the same day it prints beside it", () => {
    render(<FoodHistorySummary orders={ORDERS} now={NOW} shownAtMost={20} timeZone="America/Costa_Rica" />);
    expect(screen.getByText("3 days ago")).toBeInTheDocument();
    expect(screen.getByText("Dec 18, 2026")).toBeInTheDocument();
  });

  it("asks for the usual order before counting orders to the next reward", () => {
    render(<FoodNextReward points={POINTS} usualPoints={null} />);
    expect(screen.getByText("10 points to go")).toBeInTheDocument();
    expect(screen.getByText(/Save your usual order/)).toBeInTheDocument();
  });

  it("counts the orders to the next reward", () => {
    render(<FoodNextReward points={POINTS} usualPoints={12} />);
    expect(screen.getByText("About 1 order")).toBeInTheDocument();
  });
});
