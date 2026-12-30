// @vitest-environment jsdom
import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { DateTimeField, toLocalDateTime } from "./date-time-field";

// Compiled once here: the first import can outlast a findBy on a busy machine.
beforeAll(async () => {
  await import("@/components/ui/calendar");
}, 30_000);

/** Opens the popover and waits for the calendar, which is fetched on demand. */
async function open(name: RegExp | string): Promise<void> {
  fireEvent.click(screen.getByRole("button", { name }));
  await screen.findByRole("grid");
}

describe("toLocalDateTime", () => {
  it("writes the moment on the browser's clock, padded", () => {
    expect(toLocalDateTime(new Date(2026, 0, 5, 9, 7))).toBe("2026-01-05T09:07");
  });
});

describe("DateTimeField", () => {
  it("shows the day and the time on the trigger", () => {
    render(<DateTimeField value="2026-11-10T14:31" onChange={vi.fn()} />);

    expect(screen.getByRole("button", { name: "10 Nov 2026, 2:31 PM" })).toBeInTheDocument();
  });

  it("puts the clear button inside the control and clears to nothing", () => {
    const onChange = vi.fn();
    render(<DateTimeField value="2026-11-10T14:31" onChange={onChange} clearable clearLabel="Clear the close" />);

    const clear = screen.getByRole("button", { name: "Clear the close" });
    expect(clear.closest('[data-slot="input-group"]')).not.toBeNull();
    fireEvent.click(clear);
    expect(onChange).toHaveBeenCalledWith("");
  });

  it("has nothing to clear while empty", () => {
    render(<DateTimeField value="" onChange={vi.fn()} clearable placeholder="Still open" />);

    expect(screen.queryByRole("button", { name: "Clear the date and time" })).toBeNull();
    expect(screen.getByRole("button", { name: "Still open" })).toBeInTheDocument();
  });

  it("stays open on the first day picked, so its time can be set", async () => {
    function Held(): React.ReactElement {
      const [value, setValue] = useState("");
      return <DateTimeField value={value} onChange={setValue} clearable min="2026-11-01" />;
    }
    render(<Held />);
    await open("Pick a day and time");

    fireEvent.click(screen.getByRole("button", { name: /November 12th, 2026/ }));
    expect(screen.getByRole("textbox", { name: "Hour" })).toBeEnabled();
  });

  it("keeps the time when another day is picked", async () => {
    const onChange = vi.fn();
    render(<DateTimeField value="2026-11-10T14:31" onChange={onChange} />);
    await open(/10 Nov 2026/);

    fireEvent.click(screen.getByRole("button", { name: /November 12th, 2026/ }));
    expect(onChange).toHaveBeenCalledWith("2026-11-12T14:31");
  });

  it("gives a day picked first the time it is now", async () => {
    vi.useFakeTimers({ now: new Date(2026, 10, 10, 8, 5), toFake: ["Date"] });
    const onChange = vi.fn();
    render(<DateTimeField value="" onChange={onChange} min="2026-11-01T00:00" />);
    await open("Pick a day and time");

    fireEvent.click(screen.getByRole("button", { name: /November 12th, 2026/ }));
    expect(onChange).toHaveBeenCalledWith("2026-11-12T08:05");
    vi.useRealTimers();
  });

  it("has no time to set until a day is picked", async () => {
    render(<DateTimeField value="" onChange={vi.fn()} />);
    await open("Pick a day and time");

    expect(screen.getByRole("textbox", { name: "Hour" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Minute" })).toBeDisabled();
  });

  it("reads a typed hour on the half of the day already chosen", async () => {
    const onChange = vi.fn();
    render(<DateTimeField value="2026-11-10T14:31" onChange={onChange} />);
    await open(/10 Nov 2026/);

    fireEvent.change(screen.getByRole("textbox", { name: "Hour" }), { target: { value: "9" } });
    expect(onChange).toHaveBeenLastCalledWith("2026-11-10T21:31");

    fireEvent.change(screen.getByRole("textbox", { name: "Hour" }), { target: { value: "12" } });
    expect(onChange).toHaveBeenLastCalledWith("2026-11-10T12:31");
  });

  it("ignores what is not a time yet", async () => {
    const onChange = vi.fn();
    render(<DateTimeField value="2026-11-10T14:31" onChange={onChange} />);
    await open(/10 Nov 2026/);

    fireEvent.change(screen.getByRole("textbox", { name: "Hour" }), { target: { value: "0" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Minute" }), { target: { value: "75" } });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("steps the minute with the arrow keys, wrapping inside the hour", async () => {
    const onChange = vi.fn();
    render(<DateTimeField value="2026-11-10T14:59" onChange={onChange} />);
    await open(/10 Nov 2026/);

    fireEvent.keyDown(screen.getByRole("textbox", { name: "Minute" }), { key: "ArrowUp" });
    expect(onChange).toHaveBeenLastCalledWith("2026-11-10T14:00");
  });

  it("switches between morning and afternoon", async () => {
    const onChange = vi.fn();
    render(<DateTimeField value="2026-11-10T14:31" onChange={onChange} />);
    await open(/10 Nov 2026/);

    fireEvent.click(screen.getByRole("radio", { name: "AM" }));
    expect(onChange).toHaveBeenLastCalledWith("2026-11-10T02:31");
  });

  it("refuses a day before the earliest one", async () => {
    render(<DateTimeField value="" onChange={vi.fn()} min="2026-11-10T14:31" />);
    await open("Pick a day and time");

    expect(screen.getByRole("button", { name: /November 9th, 2026/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: /November 10th, 2026/ })).not.toBeDisabled();
  });

  it("lands on the chosen day, not on the hour, on the first opening and the next", async () => {
    render(<DateTimeField value="2026-11-10T14:31" onChange={vi.fn()} />);
    const focused: (string | null)[] = [];
    const record = (e: FocusEvent): void => {
      focused.push((e.target as HTMLElement).getAttribute("aria-label"));
    };
    document.addEventListener("focusin", record);
    const chosenDay = (): HTMLElement => screen.getByRole("button", { name: /November 10th, 2026/ });

    await open(/10 Nov 2026/);
    await waitFor(() => expect(chosenDay()).toHaveFocus());
    fireEvent.keyDown(chosenDay(), { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("grid")).toBeNull());
    expect(screen.getByRole("button", { name: /10 Nov 2026/ })).toHaveFocus();

    await open(/10 Nov 2026/);
    await waitFor(() => expect(chosenDay()).toHaveFocus());
    document.removeEventListener("focusin", record);
    expect(focused).not.toContain("Hour");
  });
});
