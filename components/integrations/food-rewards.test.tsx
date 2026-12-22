// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { FoodRewards } from "./food-rewards";

const reward = (id: number, points: number, name = `Reward ${id}`) => ({ id, name, points, image: null });

describe("FoodRewards", () => {
  it("shows the balance, the next reward, and the rewards split into ready and saving for", () => {
    render(<FoodRewards points={{ total: 50, pending: 12, rewards: [reward(1, 40, "Brownie"), reward(2, 70, "The Works"), reward(3, 110)] }} />);
    expect(screen.getByText("Next: The Works")).toBeInTheDocument();
    expect(screen.getByText("20 to go", { selector: "span" })).toBeInTheDocument();
    const ready = screen.getByRole("region", { name: "Ready to redeem" });
    expect(within(ready).getByText("Brownie")).toBeInTheDocument();
    const saving = screen.getByRole("region", { name: "Saving for" });
    expect(within(saving).getAllByRole("listitem")).toHaveLength(2);
  });

  it("says when the points could not be read", () => {
    render(<FoodRewards points={null} />);
    expect(screen.getByText("Your points could not be read")).toBeInTheDocument();
  });
});
