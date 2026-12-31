// @vitest-environment jsdom
import { act, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { PHONE_HEADER_SLOT, PhoneHeader } from "@/components/portal/phone-header";

import { TripBarName } from "./trip-bar-name";

vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => true }));

let report: (entry: { isIntersecting: boolean; top: number }) => void;

/** Only the name's own observer: next/link watches the way back with another. */
class FakeObserver {
  constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
    if (options?.rootMargin !== "-56px 0px 0px 0px") return;
    report = ({ isIntersecting, top }) =>
      callback(
        [{ isIntersecting, boundingClientRect: { top } } as IntersectionObserverEntry],
        this as unknown as IntersectionObserver
      );
  }
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
}

function Page(): React.ReactElement {
  const titleRef = useRef<HTMLHeadingElement>(null);
  return (
    <>
      <PhoneHeader
        back={{ href: "/trips", label: "All trips" }}
        title={<TripBarName titleRef={titleRef}>Orlando</TripBarName>}
        decorative
      />
      <h1 ref={titleRef}>Orlando</h1>
    </>
  );
}

describe("TripBarName", () => {
  let slot: HTMLDivElement;
  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    slot = document.createElement("div");
    slot.id = PHONE_HEADER_SLOT;
    document.body.append(slot);
    render(<Page />);
  });
  afterEach(() => {
    slot.remove();
    vi.unstubAllGlobals();
  });

  const barName = (): HTMLElement => screen.getByText("Orlando", { selector: "span" });

  it("shows the name in the bar only once the banner's has gone under it", () => {
    expect(barName()).toHaveClass("opacity-0");

    act(() => report({ isIntersecting: false, top: 20 }));
    expect(barName()).not.toHaveClass("opacity-0");

    act(() => report({ isIntersecting: true, top: 60 }));
    expect(barName()).toHaveClass("opacity-0");
  });

  it("stays hidden while the banner's name is below the screen", () => {
    act(() => report({ isIntersecting: false, top: 900 }));
    expect(barName()).toHaveClass("opacity-0");
  });

  it("is hidden from a screen reader, which reads the banner's name", () => {
    act(() => report({ isIntersecting: false, top: 20 }));
    expect(barName().closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.getAllByRole("heading", { name: "Orlando" })).toHaveLength(1);
  });
});
