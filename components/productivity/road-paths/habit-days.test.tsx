// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Habit } from "@/lib/productivity/habit";

import { HabitCalendar, HabitWeek } from "./habit-days";

// Weekdays only, from the start of December 2026. 2026-12-16 is a Wednesday.
const habit: Habit = { scheduleDays: [1, 2, 3, 4, 5], startDay: "2026-12-01", scheduleSince: null, endDay: null };
const today = "2026-12-16";

function mark(name: RegExp): HTMLElement {
  return screen.getByText(name).closest("li") as HTMLElement;
}

describe("HabitWeek", () => {
  it("ripples its marks in, a row a beat after the one above, and leaves days off still", () => {
    render(<HabitWeek habit={habit} checkIns={["2026-12-14"]} today={today} order={2} />);
    expect(screen.getByRole("list", { name: "This week" }).style.getPropertyValue("--chart-delay")).toBe("240ms");
    const monday = mark(/^Dec 14: done$/);
    expect(monday.className).toContain("chart-pop");
    expect(monday.style.getPropertyValue("--chart-at")).toBe("40ms");
    const sunday = mark(/^Dec 13: day off$/);
    expect(sunday.className).not.toContain("chart-pop");
    expect(sunday.className).toContain("bg-muted/60");
  });

  it("pops the tick of a day ticked off now, not of the days already done", () => {
    const { rerender, container } = render(<HabitWeek habit={habit} checkIns={["2026-12-14"]} today={today} />);
    const ticks = (): SVGElement[] => Array.from(container.querySelectorAll("svg"));
    expect(ticks().some((tick) => tick.classList.contains("chart-pop"))).toBe(false);

    rerender(<HabitWeek habit={habit} checkIns={["2026-12-14", today]} today={today} />);
    const popping = ticks().filter((tick) => tick.classList.contains("chart-pop"));
    expect(popping).toHaveLength(1);
    expect(popping[0].style.getPropertyValue("--chart-at")).toBe("0ms");
    expect(popping[0].closest("li")?.textContent).toMatch(/: done/);
    expect(mark(/^Dec 16: done$/).contains(popping[0])).toBe(true);
  });
});

describe("HabitCalendar", () => {
  it("fills days off as the week strip does, and names them in the legend", () => {
    render(<HabitCalendar habit={habit} checkIns={[]} today={today} />);
    expect(screen.getByText("Day off")).toBeTruthy();
    const saturday = screen.getByText(/^Dec 5: day off$/).closest("li") as HTMLElement;
    expect(saturday.className).toContain("bg-muted/60");
  });

  it("sweeps the month in, day by day", () => {
    render(<HabitCalendar habit={habit} checkIns={[]} today={today} />);
    const first = screen.getAllByText(/: (done|missed|due today|coming up|day off|not tracked)$/)[0].closest("li") as HTMLElement;
    expect(first.className).toContain("chart-pop");
    expect(first.style.getPropertyValue("--chart-at")).toMatch(/^\d+ms$/);
  });
});
