// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => true }));

import { CalorieCalculator } from "./calorie-calculator";

const ANSWERS = { units: "metric", sex: "male", age: "35", heightCm: "180", weightKg: "84", activity: "light", goal: "maintain", pace: "0.5" };

let see: (inView: boolean, top: number) => void;

beforeEach(() => {
  window.localStorage.clear();
  const callbacks = new Set<IntersectionObserverCallback>();
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(private readonly callback: IntersectionObserverCallback) {
        callbacks.add(callback);
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {
        callbacks.delete(this.callback);
      }
    }
  );
  see = (isIntersecting, top) =>
    act(() =>
      callbacks.forEach((callback) =>
        callback([{ isIntersecting, boundingClientRect: { top } } as IntersectionObserverEntry], {} as IntersectionObserver)
      )
    );
});
afterEach(() => vi.unstubAllGlobals());

const pill = (): HTMLElement | null => screen.queryByRole("link", { name: /^Daily target: [\d,]+ kcal a day/ });

describe("CalorieCalculator on a phone", () => {
  it("floats the remembered answer until the result is in sight, and leaves the form first", async () => {
    window.localStorage.setItem("wellness:calories:v1", JSON.stringify(ANSWERS));
    render(<CalorieCalculator />);
    const target = await screen.findByTestId("calorie-target");
    expect(screen.getByLabelText("Age").compareDocumentPosition(target)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    see(false, 1200);
    expect(pill()).toHaveAttribute("href", "#calories-result");
    expect(target.closest("#calories-result")).not.toBeNull();
    see(true, 300);
    expect(pill()).toBeNull();
    see(false, -900);
    expect(pill()).toBeNull();
  });

  it("drops the figure while a field is half typed", async () => {
    window.localStorage.setItem("wellness:calories:v1", JSON.stringify(ANSWERS));
    render(<CalorieCalculator />);
    await screen.findByTestId("calorie-target");
    see(false, 1200);
    fireEvent.change(screen.getByLabelText("Weight"), { target: { value: "7" } });
    expect(await screen.findByText("Your daily calories show up here")).toBeInTheDocument();
    expect(pill()).toBeNull();
  });
});
