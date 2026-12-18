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
    expect(bar).toHaveTextContent("Travel Planner");
    expect(bar.querySelector("[data-phone-back]")).toBeNull();
  });

  it("keeps one heading, the page's own, read but not seen there", () => {
    const bar = slot();
    const { container } = render(<PageHeader title="Calories" description="What you burn in a day" />);
    const headings = screen.getAllByRole("heading", { level: 1, name: "Calories" });
    expect(headings).toHaveLength(1);
    expect(container).toContainElement(headings[0]);
    expect(headings[0].parentElement).toHaveClass("max-md:sr-only");
    expect(bar.querySelector("[aria-hidden]")).toHaveTextContent("Calories");
    expect(screen.getByText("What you burn in a day")).toBeInTheDocument();
  });

  it("takes the badge up with the title", () => {
    const bar = slot();
    render(<PageHeader title="Portfolio" badge={<span>Default</span>} />);
    expect(bar).toHaveTextContent("Default");
  });

  it("leaves the bar to a page that has a way back", () => {
    const bar = slot();
    const { container } = render(<PageHeader title="New plan" back={{ href: "/portal/finance/plans", label: "Plans" }} />);
    expect(bar).toBeEmptyDOMElement();
    expect(container.querySelector("header h1")?.parentElement).not.toHaveClass("max-md:sr-only");
  });

  it("puts nothing in the bar from md up", () => {
    phone.value = false;
    const bar = slot();
    render(<PageHeader title="Plans" />);
    expect(bar).toBeEmptyDOMElement();
  });
});
