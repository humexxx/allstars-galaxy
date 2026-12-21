// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FinancialHealthDonut } from "./financial-health-donut";

describe("FinancialHealthDonut", () => {
  it("names and colours the period by its band", () => {
    render(<FinancialHealthDonut obligations={10_475} income={21_000} />);
    const gauge = screen.getByRole("img", { name: "Healthy, 50% obligations to income" });
    expect(gauge.querySelectorAll("circle")[1].getAttribute("stroke")).toBe("var(--health-healthy)");
  });

  it("calls spending past income underwater", () => {
    render(<FinancialHealthDonut obligations={2_500} income={2_000} />);
    expect(screen.getByRole("img", { name: "Underwater, 125% obligations to income" })).toBeTruthy();
  });

  it("stays neutral without income", () => {
    render(<FinancialHealthDonut obligations={500} income={0} />);
    expect(screen.getByRole("img", { name: "No income, no income obligations to income" })).toBeTruthy();
  });
});

describe("FinancialHealthDonut's shape", () => {
  // Drawn at its value, as under reduced motion, to read the finished ring.
  const drawnStill = (): void => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("reduce"),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  };
  afterEach(() => vi.unstubAllGlobals());

  it("draws no stray cap while the ring is empty", () => {
    render(<FinancialHealthDonut obligations={0} income={2_000} />);
    const fill = screen.getByRole("img").querySelectorAll("circle")[1];
    expect(fill.getAttribute("stroke-linecap")).toBe("butt");
  });

  it("draws a second lap past 100%, so overspending shows in the shape", () => {
    drawnStill();
    render(<FinancialHealthDonut obligations={2_500} income={2_000} />);
    const circles = screen.getByRole("img").querySelectorAll("circle");
    expect(circles).toHaveLength(3);
    const lap = 2 * Math.PI * 44;
    expect(Number(circles[2].getAttribute("stroke-dashoffset"))).toBeCloseTo(lap * 0.75, 3);
    expect(Number(circles[1].getAttribute("stroke-opacity"))).toBeLessThan(1);
  });

  it("keeps to one lap at or under 100%", () => {
    drawnStill();
    render(<FinancialHealthDonut obligations={2_000} income={2_000} />);
    const circles = screen.getByRole("img").querySelectorAll("circle");
    expect(circles).toHaveLength(2);
    expect(circles[1].getAttribute("stroke-opacity")).toBe("1");
    expect(circles[1].getAttribute("stroke-linecap")).toBe("round");
  });
});
