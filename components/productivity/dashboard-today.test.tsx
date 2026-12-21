// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SWEEP_MS } from "@/components/finance/dashboard-motion";

vi.mock("@/app/actions/board", () => ({
  createBoardTaskAction: vi.fn(),
  setBoardTaskDoneAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const { DayRing } = await import("./dashboard-today");

function arc(container: HTMLElement): SVGCircleElement {
  return container.querySelector('[data-slot="day-ring-arc"]') as SVGCircleElement;
}

describe("DayRing", () => {
  it("draws its arc round from an empty ring", () => {
    const { container } = render(<DayRing done={1} total={4} />);
    const circle = arc(container);
    expect(circle.classList.contains("chart-arc")).toBe(true);
    const length = Number(circle.getAttribute("stroke-dasharray"));
    expect(Number(circle.style.getPropertyValue("--chart-arc"))).toBeCloseTo(length);
    expect(Number(circle.getAttribute("stroke-dashoffset"))).toBeCloseTo(length * 0.75);
  });

  it("paints no dot when nothing is done yet", () => {
    const { container, rerender } = render(<DayRing done={0} total={3} />);
    expect(arc(container).getAttribute("stroke-linecap")).toBe("butt");
    rerender(<DayRing done={1} total={3} />);
    expect(arc(container).getAttribute("stroke-linecap")).toBe("round");
  });

  it("pops the tick as an arriving ring closes", () => {
    const { container } = render(<DayRing done={2} total={2} />);
    const tick = container.querySelector("svg.chart-pop") as SVGElement;
    expect(tick.style.getPropertyValue("--chart-at")).toBe(`${SWEEP_MS}ms`);
  });
});
