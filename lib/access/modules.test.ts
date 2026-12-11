import { describe, expect, it } from "vitest";

import { PORTAL_NAV, visibleSections } from "@/components/portal/nav-config";

import { APP_MODULES, moduleOfPath, parseDisabledModules } from "./modules";

describe("app modules", () => {
  it("covers every product page in the nav, and nothing else", () => {
    const productUrls = PORTAL_NAV.filter((s) => s.label && !s.adminOnly && !s.disabled).flatMap((s) =>
      s.items.map((i) => i.url)
    );
    expect(APP_MODULES.map((m) => m.url).sort()).toEqual(productUrls.sort());
  });

  it("finds a page's module from any address under it", () => {
    expect(moduleOfPath("/portal/finance/plans/abc?view=table")).toBe("plans");
    expect(moduleOfPath("/portal/entertainment/sports/f1/3")).toBe("sports");
    expect(moduleOfPath("/portal/finance/trading")).toBe("trading");
    expect(moduleOfPath("/portal/wellness/calories")).toBe("wellness");
    expect(moduleOfPath("/portal/integrations/mens-barbershop-san-joaquin")).toBe("integrations");
    expect(moduleOfPath("/portal")).toBeNull();
    expect(moduleOfPath("/portal/plansx")).toBeNull();
  });

  it("drops stored names that are no longer modules", () => {
    expect(parseDisabledModules(["trading", "nutrition", "sports"])).toEqual(["trading", "sports"]);
    expect(parseDisabledModules(null)).toEqual([]);
  });

  it("leaves a turned-off module out of the nav, and a section with nothing left", () => {
    const finance = visibleSections("user", false, ["trading"]).find((s) => s.label === "Finance")!;
    expect(finance.items.map((i) => i.url)).toEqual(["/portal/finance/plans", "/portal/finance/portfolio"]);
    const sections = visibleSections("user", false, ["wellness"]).map((s) => s.label);
    expect(sections).not.toContain("Wellness");
  });
});
