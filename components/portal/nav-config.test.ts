import { describe, expect, it } from "vitest";

import { DOCK_SLOTS, dockItems, visibleSections } from "./nav-config";

const sections = visibleSections("user");

describe("dockItems", () => {
  it("fills the dock with the first page of each area on the dashboard", () => {
    const items = dockItems(sections, "/portal");
    expect(items).toHaveLength(DOCK_SLOTS);
    expect(new Set(items.map((item) => item.url)).size).toBe(DOCK_SLOTS);
  });

  it("puts the current area's pages first", () => {
    const urls = dockItems(sections, "/portal/finance/trading").map((item) => item.url);
    expect(urls.every((url) => url.startsWith("/portal/finance/"))).toBe(true);
    expect(urls).toContain("/portal/finance/trading");
  });

  it("keeps the current page when its area is shorter than the dock", () => {
    const urls = dockItems(sections, "/portal/productivity/board").map((item) => item.url);
    expect(urls.slice(0, 2).every((url) => url.startsWith("/portal/productivity/"))).toBe(true);
    expect(urls).toHaveLength(DOCK_SLOTS);
  });

  it("never offers an admin page as filler", () => {
    const urls = dockItems(visibleSections("admin"), "/portal").map((item) => item.url);
    expect(urls.some((url) => url.startsWith("/portal/admin"))).toBe(false);
  });
});
