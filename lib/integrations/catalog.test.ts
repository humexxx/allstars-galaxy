import { describe, expect, it } from "vitest";

import { getIntegrationDefinition, INTEGRATIONS, searchIntegrations } from "./catalog";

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
