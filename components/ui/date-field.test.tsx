// @vitest-environment jsdom
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { DateField } from "./date-field";

// Compiled once here: the first import can outlast a findBy on a busy machine.
beforeAll(async () => {
  await import("@/components/ui/calendar");
}, 30_000);

describe("DateField", () => {
  it("puts the clear button inside the control, not beside it", () => {
    // As a sibling of a `w-full` trigger it was 100% of the row plus a button,
    // which overflowed every dialog it appeared in by exactly that width.
    render(<DateField value="2027-03-24" onChange={vi.fn()} clearable />);

    const clear = screen.getByRole("button", { name: "Clear the date" });
    expect(clear.closest('[data-slot="input-group"]')).not.toBeNull();
  });

  it("never lets the trigger claim the whole row", () => {
    render(<DateField value="2027-03-24" onChange={vi.fn()} clearable />);

    const trigger = screen.getByRole("button", { name: /Mar 24, 2027/ });
    expect(trigger.className).toContain("flex-1");
    expect(trigger.className).not.toContain("w-full");
  });

  it("renders on its own when there is nothing to clear", () => {
    render(<DateField value="" onChange={vi.fn()} clearable placeholder="Not set" />);

    expect(screen.queryByRole("button", { name: "Clear the date" })).toBeNull();
    expect(screen.getByRole("button", { name: "Not set" })).toBeInTheDocument();
  });

  it("shows the month's outline while the calendar loads, then puts focus on the day", async () => {
    render(<DateField value="2027-03-24" onChange={vi.fn()} />);

    fireEvent.click(screen.getByRole("button", { name: /Mar 24, 2027/ }));
    expect(screen.getByRole("status", { name: "Loading the calendar" })).toBeInTheDocument();

    const day = await screen.findByRole("button", { name: /March 24th, 2027/ });
    await waitFor(() => expect(day).toHaveFocus());
    expect(screen.queryByRole("status", { name: "Loading the calendar" })).toBeNull();
  });

  it("gives focus back to the field when the calendar is dismissed", async () => {
    render(<DateField value="2027-03-24" onChange={vi.fn()} />);
    const trigger = screen.getByRole("button", { name: /Mar 24, 2027/ });

    fireEvent.click(trigger);
    const day = await screen.findByRole("button", { name: /March 24th, 2027/ });
    fireEvent.keyDown(day, { key: "Escape" });

    await waitFor(() => expect(trigger).toHaveFocus());
  });
});
