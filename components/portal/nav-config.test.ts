import { describe, expect, it } from "vitest";

import { DOCK_SLOTS, PORTAL_NAV, dockItems, menuGroups, visibleSections } from "./nav-config";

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

describe("menuGroups", () => {
  it("puts every page a client may open in one run, Integrations and Calories included", () => {
    const groups = menuGroups(sections);
    expect(groups).toHaveLength(1);
    const urls = groups[0].items.map((item) => item.url);
    const expected = PORTAL_NAV.filter((section) => !section.adminOnly).flatMap((section) => section.items.map((item) => item.url));
    expect(urls).toEqual(expected);
    expect(urls).toContain("/portal/integrations");
    expect(urls).toContain("/portal/wellness/calories");
  });

  it("gives the admin pages their own labelled group, after the rest", () => {
    const groups = menuGroups(visibleSections("admin"));
    expect(groups.map((group) => group.label)).toEqual([undefined, "Admin"]);
    expect(groups[1].items.every((item) => item.url.startsWith("/portal/admin") || item.url === "/portal/more-apps")).toBe(true);
  });

  it("drops a page whose module is off for the account", () => {
    const urls = menuGroups(visibleSections("user", false, ["integrations"])).flatMap((group) => group.items.map((item) => item.url));
    expect(urls).not.toContain("/portal/integrations");
  });

  it("marks the pages of a coming-soon area disabled", () => {
    const [group] = menuGroups([{ label: "Soon", disabled: true, items: [{ ...sections[1].items[0] }] }]);
    expect(group.items[0].disabled).toBe(true);
  });
});
