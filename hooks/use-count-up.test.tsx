// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CountUp } from "@/components/ui/count-up";

import { countAt } from "./use-count-up";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("countAt", () => {
  it("starts at the figure it counts from and lands on the new one", () => {
    expect(countAt(10, 50, 0, 900)).toBe(10);
    expect(countAt(10, 50, 900, 900)).toBe(50);
    expect(countAt(10, 50, 5000, 900)).toBe(50);
  });

  it("holds before its delay is over", () => {
    expect(countAt(0, 100, -200, 900)).toBe(0);
  });

  it("decelerates: past halfway at half the time", () => {
    expect(countAt(0, 100, 450, 900)).toBeGreaterThan(50);
  });

  it("follows the curve it is given", () => {
    expect(countAt(0, 100, 450, 900, (t) => t)).toBe(50);
  });

  it("lands at once when there is no time to count in", () => {
    expect(countAt(0, 100, 0, 0)).toBe(100);
  });
});

describe("CountUp", () => {
  it("is simply the figure under reduced motion", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: query.includes("reduce"),
      media: query,
      addEventListener: (): void => {},
      removeEventListener: (): void => {},
    }));
    render(
      <p data-testid="figure">
        <CountUp value={1234} />
      </p>
    );
    expect(screen.getByTestId("figure").innerHTML).toBe("1,234");
  });

  it("formats the figure it lands on", () => {
    render(
      <p data-testid="figure">
        <CountUp value={42} format={(n) => `${Math.round(n)}%`} />
      </p>
    );
    expect(screen.getByTestId("figure").textContent).toContain("42%");
  });
});
