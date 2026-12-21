import { describe, expect, it } from "vitest";

import {
  catalogEntries,
  getIntegrationDefinition,
  getIntegrationGroup,
  integrationsInGroup,
  INTEGRATIONS,
  searchIntegrations,
} from "./catalog";

describe("integrations catalog", () => {
  it("finds the barbershop by its name or place, ignoring accents and case", () => {
    expect(searchIntegrations("barber").map((i) => i.key)).toEqual(["mens-barbershop-san-joaquin"]);
    expect(searchIntegrations("san joaquin").map((i) => i.key)).toEqual(["mens-barbershop-san-joaquin"]);
    expect(searchIntegrations("SAN JOAQUÍN haircut")).toHaveLength(1);
    expect(searchIntegrations("dentist")).toEqual([]);
  });

  it("lists everything for an empty search", () => {
    expect(searchIntegrations("  ")).toHaveLength(INTEGRATIONS.length);
  });

  it("knows a key and nothing else", () => {
    expect(getIntegrationDefinition("mens-barbershop-san-joaquin")?.provider).toMatchObject({ centerId: "5ab56f0266b0d65bcd57d652" });
    expect(getIntegrationDefinition("papa-johns-cr")?.provider.kind).toBe("papajohns-order");
    expect(getIntegrationDefinition("nope")).toBeNull();
  });
});

describe("groups", () => {
  it("lists the barbershops as one entry holding its shops, and the rest one each, in catalog order", () => {
    const entries = catalogEntries();
    expect(entries.map((e) => (e.type === "group" ? `group:${e.group.key}` : e.definition.key))).toEqual([
      "group:barbershop",
      "papa-johns-cr",
    ]);
    const shops = entries[0].type === "group" ? entries[0].members.map((m) => m.key) : [];
    expect(shops).toEqual(["mens-barbershop-san-joaquin"]);
  });

  it("finds a group by its key, and the shops in it", () => {
    expect(getIntegrationGroup("barbershop")?.name).toBe("Barbershop");
    expect(getIntegrationGroup("mens-barbershop-san-joaquin")).toBeNull();
    expect(integrationsInGroup("barbershop").map((d) => d.key)).toEqual(["mens-barbershop-san-joaquin"]);
  });

  it("gives every shop of a group a place to show on its map", () => {
    for (const shop of integrationsInGroup("barbershop")) {
      expect(shop.place?.plusCode).toMatch(/^[23456789CFGHJMPQRVWX]{4}\+[23456789CFGHJMPQRVWX]{2,3} /);
      expect(shop.place?.phone).toMatch(/^\d{4} \d{4}$/);
    }
  });

  it("finds a shop by its group's name too", () => {
    expect(searchIntegrations("barbershop").map((d) => d.key)).toEqual(["mens-barbershop-san-joaquin"]);
  });
});
