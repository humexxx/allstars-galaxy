// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PHONE_HEADER_SLOT, PhoneHeader } from "./phone-header";

const phone = vi.hoisted(() => ({ value: true }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => phone.value }));

function slot(): HTMLElement {
  const node = document.createElement("div");
  node.id = PHONE_HEADER_SLOT;
  document.body.append(node);
  return node;
}

afterEach(() => {
  document.getElementById(PHONE_HEADER_SLOT)?.remove();
  phone.value = true;
});

describe("PhoneHeader", () => {
  it("puts the way back, the name and the actions in the app's top bar", () => {
    const bar = slot();
    render(
      <PhoneHeader back={{ href: "/portal/finance/plans", label: "Plans" }} title="Main" heading>
        <button type="button">More</button>
      </PhoneHeader>
    );
    expect(bar).toContainElement(screen.getByRole("link", { name: "Back to Plans" }));
    expect(bar).toContainElement(screen.getByRole("heading", { level: 1, name: "Main" }));
    expect(bar).toContainElement(screen.getByRole("button", { name: "More" }));
  });

  it("leaves the bar alone from md up, where the page keeps its own header", () => {
    phone.value = false;
    const bar = slot();
    render(<PhoneHeader back={{ href: "/x", label: "Plans" }} title="Main" />);
    expect(bar).toBeEmptyDOMElement();
  });
});
