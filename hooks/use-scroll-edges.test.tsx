// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { useRef } from "react";
import { describe, expect, it, vi } from "vitest";

import { useScrollEdges } from "./use-scroll-edges";

vi.stubGlobal(
  "ResizeObserver",
  class {
    observe(): void {}
    disconnect(): void {}
  }
);

function Row(): React.ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useScrollEdges(ref);
  return <div ref={ref} data-testid="row" />;
}

function sized(el: HTMLElement, scrollWidth: number, clientWidth: number): void {
  Object.defineProperty(el, "scrollWidth", { configurable: true, value: scrollWidth });
  Object.defineProperty(el, "clientWidth", { configurable: true, value: clientWidth });
}

describe("useScrollEdges", () => {
  it("marks the edge that has more past it, and follows the scroll", () => {
    const row = render(<Row />).getByTestId("row");
    sized(row, 900, 300);
    row.dispatchEvent(new Event("scroll"));
    expect(row.hasAttribute("data-overflow-end")).toBe(true);
    expect(row.hasAttribute("data-overflow-start")).toBe(false);

    row.scrollLeft = 600;
    row.dispatchEvent(new Event("scroll"));
    expect(row.hasAttribute("data-overflow-end")).toBe(false);
    expect(row.hasAttribute("data-overflow-start")).toBe(true);
  });

  it("marks neither on a row that fits", () => {
    const row = render(<Row />).getByTestId("row");
    expect(row.hasAttribute("data-overflow-end")).toBe(false);
    expect(row.hasAttribute("data-overflow-start")).toBe(false);
  });
});
