// @vitest-environment jsdom
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { visibleSections } from "@/components/portal/nav-config";

let pathname = "/portal";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

import { AreaTabs } from "./area-tabs";

const sections = visibleSections("user");

describe("AreaTabs", () => {
  it("lists the pages of the area the reader is in, the current one marked", () => {
    pathname = "/portal/finance/trading";
    render(<AreaTabs sections={sections} />);
    const nav = screen.getByRole("navigation", { name: "Finance" });
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Trading Journal" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Plans" })).not.toHaveAttribute("aria-current");
  });

  it("keeps a page's tab current on its sub-routes", () => {
    pathname = "/portal/finance/plans/abc";
    render(<AreaTabs sections={sections} />);
    expect(screen.getByRole("link", { name: "Plans" })).toHaveAttribute("aria-current", "page");
  });

  it("draws nothing on a page that belongs to no area", () => {
    pathname = "/portal";
    const { container } = render(<AreaTabs sections={sections} />);
    expect(container).toBeEmptyDOMElement();
  });
});
