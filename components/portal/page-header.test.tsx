// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PageHeader } from "./page-header";
import { PHONE_HEADER_SLOT } from "./phone-header";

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

describe("PageHeader on a phone", () => {
  it("names a page with no way back in the app's top bar, with no back link", () => {
    const bar = slot();
    render(<PageHeader title="Travel Planner" />);
    const inBar = screen.getAllByRole("heading", { level: 1, name: "Travel Planner" }).filter((h) => bar.contains(h));
    expect(inBar).toHaveLength(1);
    expect(bar.querySelector("[data-phone-back]")).toBeNull();
  });

  it("hides its own title there, and keeps a description", () => {
    slot();
    const { container } = render(<PageHeader title="Calories" description="What you burn in a day" />);
    expect(container.querySelector("header h1")).toHaveClass("max-md:hidden");
    expect(screen.getByText("What you burn in a day")).toBeInTheDocument();
  });

  it("leaves the bar to a page that has a way back", () => {
    const bar = slot();
    const { container } = render(<PageHeader title="New plan" back={{ href: "/portal/finance/plans", label: "Plans" }} />);
    expect(bar).toBeEmptyDOMElement();
    expect(container.querySelector("header h1")).not.toHaveClass("max-md:hidden");
  });

  it("puts nothing in the bar from md up", () => {
    phone.value = false;
    const bar = slot();
    render(<PageHeader title="Plans" />);
    expect(bar).toBeEmptyDOMElement();
  });
});
