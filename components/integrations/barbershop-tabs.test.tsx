// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BarbershopTabs } from "./barbershop-tabs";

describe("BarbershopTabs", () => {
  it("opens on Account, the only tab that opens, while the account is not connected", () => {
    render(
      <BarbershopTabs account={<p>Account card</p>} connected={false} history={<p>History</p>}>
        <p>Book card</p>
      </BarbershopTabs>
    );
    expect(screen.getByRole("tab", { name: "Account" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Book" })).toBeDisabled();
    expect(screen.getByRole("tab", { name: "History" })).toBeDisabled();
    expect(screen.getByText("Account card")).toBeVisible();
  });

  it("opens on the main tab once connected, with Account beside it", () => {
    render(
      <BarbershopTabs account={<p>Account card</p>} connected history={<p>History</p>} main="order">
        <p>Order card</p>
      </BarbershopTabs>
    );
    expect(screen.getByRole("tab", { name: "Order" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Account" })).toBeEnabled();
    expect(screen.getByText("Order card")).toBeVisible();
  });

  it("has no tabs before the integration is added", () => {
    render(
      <BarbershopTabs aside={<p>Map</p>}>
        <p>Add it</p>
      </BarbershopTabs>
    );
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.getByText("Map")).toBeInTheDocument();
  });
});
