// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { ChangeTimeline, rowTiming, stripTicks } from "./change-timeline";

describe("ChangeTimeline", () => {
  it("draws where things were and where they go on one strip of days", () => {
    const { container, getByText } = render(
      <ChangeTimeline
        lines={[
          // The cruise moves ahead of the hotel: ten days in all.
          {
            action: "change",
            subject: "item",
            tripTitle: "Orlando",
            title: "Cruise",
            before: { from: "2027-01-17", to: "2027-01-24" },
            after: { from: "2027-01-15", to: "2027-01-22" },
          },
          { action: "remove", subject: "item", tripTitle: "Orlando", title: "Hotel", before: { from: "2027-01-15", to: "2027-01-16" } },
          { action: "add", subject: "member", tripTitle: "Orlando", title: "Ana" },
        ]}
      />
    );
    expect(getByText("Jan 15, 2027")).toBeInTheDocument();
    expect(getByText("Jan 24, 2027")).toBeInTheDocument();
    // The member has no days, so it is not on the strip.
    const tracks = container.querySelectorAll<HTMLElement>(".relative.h-3");
    expect(tracks).toHaveLength(2);
    const [was, now] = tracks[0].querySelectorAll<HTMLElement>("span");
    expect([was.style.left, was.style.width]).toEqual(["20%", "80%"]);
    expect([now.style.left, now.style.width]).toEqual(["0%", "80%"]);
  });

  it("places one new day within the trip's own days", () => {
    const { container } = render(
      <ChangeTimeline
        lines={[
          {
            action: "add",
            subject: "item",
            tripTitle: "Orlando",
            title: "Islands of Adventure",
            tripSpan: { from: "2027-01-16", to: "2027-01-24" },
            after: { from: "2027-01-18", to: "2027-01-18" },
          },
        ]}
      />
    );
    const bar = container.querySelector<HTMLElement>(".relative.h-3 span")!;
    // The 18th is the third of nine days.
    expect(bar.style.left).toBe(`${(2 / 9) * 100}%`);
    expect(bar.style.width).toBe(`${(1 / 9) * 100}%`);
  });

  it("leaves out what stays on its days: a rename has nothing to show on a calendar", () => {
    const days = { from: "2027-01-12", to: "2027-01-16" };
    const { container } = render(
      <ChangeTimeline
        lines={[{ action: "change", subject: "trip", tripTitle: "Orlando", title: "Orlando 2027", before: days, after: days }]}
      />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("draws nothing for a proposal that moves no days", () => {
    const { container } = render(
      <ChangeTimeline lines={[{ action: "add", subject: "photo", tripTitle: "Orlando", title: "Photo" }]} />
    );
    expect(container).toBeEmptyDOMElement();
  });
});

describe("the strip's scale", () => {
  const day = (iso: string): number => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);

  it("marks every day on a strip of two weeks or less", () => {
    expect(stripTicks(day("2027-01-15"), 4)).toEqual([25, 50, 75]);
  });

  it("marks each Monday on a longer one", () => {
    // Jan 1, 2027 is a Friday: the Mondays are the 4th, 11th, 18th and 25th.
    const ticks = stripTicks(day("2027-01-01"), 31);
    expect(ticks).toEqual([3, 10, 17, 24].map((d) => (d / 31) * 100));
  });

  it("draws the marks behind the bars", () => {
    const { container } = render(
      <ChangeTimeline
        lines={[
          {
            action: "change",
            subject: "item",
            tripTitle: "Orlando",
            title: "Cruise",
            before: { from: "2027-01-15", to: "2027-01-16" },
            after: { from: "2027-01-17", to: "2027-01-18" },
          },
        ]}
      />
    );
    expect(container.querySelectorAll(".relative.h-3 i")).toHaveLength(3);
  });
});

describe("a row's timing", () => {
  it("shows the old place first and grows the new one after it", () => {
    expect(rowTiming(0, true)).toEqual({ before: 0, after: 150 });
    expect(rowTiming(2, true)).toEqual({ before: 180, after: 330 });
  });

  it("keeps the old beat for a bar with no old place to leave", () => {
    expect(rowTiming(1, false)).toEqual({ before: 90, after: 180 });
  });

  it("stops staggering past twelve rows", () => {
    expect(rowTiming(40, true).before).toBe(12 * 90);
  });
});
