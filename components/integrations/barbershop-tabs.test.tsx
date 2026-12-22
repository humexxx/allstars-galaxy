// @vitest-environment jsdom
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BarbershopTabs, useIntegrationTab } from "./barbershop-tabs";

function OpenOrder(): React.ReactElement {
  const open = useIntegrationTab();
  return <button onClick={() => open("main")}>Fill in</button>;
}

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

  it("shows Current only while there is an order under way, and opens on it when asked", () => {
    const { unmount } = render(
      <BarbershopTabs account={<p>Account</p>} connected main="order" current={<p>On its way</p>} initialTab="current">
        <p>Order card</p>
      </BarbershopTabs>
    );
    expect(screen.getByRole("tab", { name: "Current" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("On its way")).toBeVisible();
    unmount();

    render(
      <BarbershopTabs account={<p>Account</p>} connected main="order" initialTab="current">
        <p>Order card</p>
      </BarbershopTabs>
    );
    expect(screen.queryByRole("tab", { name: "Current" })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Order" })).toHaveAttribute("aria-selected", "true");
  });

  it("lets a control in the side column bring the main tab forward", () => {
    render(
      <BarbershopTabs account={<p>Account</p>} connected main="order" history={<p>History</p>} initialTab="history" aside={<OpenOrder />}>
        <p>Order card</p>
      </BarbershopTabs>
    );
    expect(screen.getByRole("tab", { name: "History" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByRole("button", { name: "Fill in" }));
    expect(screen.getByRole("tab", { name: "Order" })).toHaveAttribute("aria-selected", "true");
  });

  it("keeps the main tab mounted behind the others, so what it draws in the side column stays", () => {
    render(
      <BarbershopTabs account={<p>Account</p>} connected main="order" history={<p>History</p>} initialTab="history">
        <p>Order card</p>
      </BarbershopTabs>
    );
    expect(screen.getByText("Order card")).toBeInTheDocument();
    expect(screen.getByText("Order card").closest("[role=tabpanel]")).toHaveAttribute("data-state", "inactive");
  });

  it("shows the open tab's own side card in place of the shared side column", () => {
    render(
      <BarbershopTabs
        account={<p>Account</p>}
        connected
        main="order"
        history={<p>History</p>}
        initialTab="history"
        aside={<p>Favourites</p>}
        sides={{ history: <p>At a glance</p> }}
      >
        <p>Order card</p>
      </BarbershopTabs>
    );
    expect(screen.getByText("At a glance").parentElement).not.toHaveClass("hidden");
    expect(screen.getByText("Favourites").parentElement).toHaveClass("hidden");
    fireEvent.mouseDown(screen.getByRole("tab", { name: "Order" }));
    expect(screen.getByText("At a glance").parentElement).toHaveClass("hidden");
    expect(screen.getByText("Favourites").parentElement).not.toHaveClass("hidden");
  });
});
