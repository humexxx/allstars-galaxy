// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { Progress } from "./progress";
import { useDrawOnView } from "./use-draw-on-view";

type Callback = (entries: { isIntersecting: boolean }[]) => void;
let observed: Callback | null = null;
const disconnect = vi.fn();

function stubObserver(): void {
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: Callback) {
        observed = callback;
      }
      observe(): void {
        observed_targets += 1;
      }
      disconnect = disconnect;
    }
  );
}

let observed_targets = 0;

function Late({ show }: { show: boolean }): React.ReactElement {
  const { ref, waiting } = useDrawOnView();
  return (
    <div data-testid="late" data-waiting={String(waiting)}>
      {show && <div ref={ref} />}
    </div>
  );
}

function Probe(): React.ReactElement {
  const { ref, waiting } = useDrawOnView();
  return <div ref={ref} data-testid="probe" data-waiting={String(waiting)} />;
}

afterEach(() => {
  observed = null;
  observed_targets = 0;
  disconnect.mockClear();
  vi.unstubAllGlobals();
});

describe("useDrawOnView", () => {
  it("does not wait where nothing can observe it", () => {
    render(<Probe />);
    expect(screen.getByTestId("probe")).toHaveAttribute("data-waiting", "false");
  });

  it("waits below the fold, then arrives once seen and never waits again", () => {
    stubObserver();
    render(<Probe />);
    act(() => observed!([{ isIntersecting: false }]));
    expect(screen.getByTestId("probe")).toHaveAttribute("data-waiting", "true");
    act(() => observed!([{ isIntersecting: true }]));
    expect(screen.getByTestId("probe")).toHaveAttribute("data-waiting", "false");
    expect(disconnect).toHaveBeenCalled();
  });
});

describe("useDrawOnView, an element that mounts later", () => {
  it("starts watching the element when it appears, as a chart does once its data arrives", () => {
    stubObserver();
    const { rerender } = render(<Late show={false} />);
    expect(observed_targets).toBe(0);
    rerender(<Late show />);
    expect(observed_targets).toBe(1);
    act(() => observed!([{ isIntersecting: false }]));
    expect(screen.getByTestId("late")).toHaveAttribute("data-waiting", "true");
    act(() => observed!([{ isIntersecting: true }]));
    expect(screen.getByTestId("late")).toHaveAttribute("data-waiting", "false");
  });
});

describe("Progress", () => {
  it("holds its fill below the fold and fills on the charts' clock, never past full", () => {
    stubObserver();
    const { container } = render(<Progress value={140} indicatorClassName="bg-destructive" />);
    act(() => observed!([{ isIntersecting: false }]));
    const root = container.querySelector('[data-slot="progress"]')!;
    const fill = container.querySelector('[data-slot="progress-indicator"]') as HTMLElement;
    expect(root).toHaveAttribute("data-draw", "wait");
    expect(fill.className).toContain("chart-fill");
    expect(fill.className).toContain("bg-destructive");
    expect(fill.style.transform).toBe("translateX(-0%)");
  });
});
