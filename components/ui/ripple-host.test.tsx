// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { RippleHost } from "./ripple-host";

const ripples: { onfinish: (() => void) | null; cancel: () => void }[] = [];

beforeEach(() => {
  ripples.length = 0;
  // jsdom has no Web Animations.
  Element.prototype.animate = vi.fn(() => {
    const ripple = { onfinish: null, cancel: vi.fn() };
    ripples.push(ripple);
    return ripple as unknown as Animation;
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function setup(disabled = false): HTMLElement {
  render(
    <>
      <RippleHost />
      <button type="button" className="state-layer" disabled={disabled}>
        <span>Save</span>
      </button>
      <p>Plain</p>
    </>
  );
  return screen.getByRole("button");
}

describe("RippleHost", () => {
  it("marks the pressed control, even when its label took the press, and clears it when the ripple ends", () => {
    const button = setup();
    fireEvent.pointerDown(screen.getByText("Save"), { button: 0, clientX: 12, clientY: 8 });
    expect(button.hasAttribute("data-ripple")).toBe(true);
    expect(button.style.getPropertyValue("--ripple-x")).toBe("12px");

    ripples[0].onfinish?.();
    expect(button.hasAttribute("data-ripple")).toBe(false);
  });

  it("starts over on a second press", () => {
    const button = setup();
    fireEvent.pointerDown(button, { button: 0 });
    fireEvent.pointerDown(button, { button: 0 });
    expect(ripples[0].cancel).toHaveBeenCalled();
    expect(button.hasAttribute("data-ripple")).toBe(true);
  });

  it("leaves a disabled control and the rest of the page alone", () => {
    const button = setup(true);
    fireEvent.pointerDown(button, { button: 0 });
    fireEvent.pointerDown(screen.getByText("Plain"), { button: 0 });
    expect(document.querySelector("[data-ripple]")).toBeNull();
  });

  it("does not ripple for a reader who asked for less motion", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const button = setup();
    fireEvent.pointerDown(button, { button: 0 });
    expect(button.hasAttribute("data-ripple")).toBe(false);
  });
});
