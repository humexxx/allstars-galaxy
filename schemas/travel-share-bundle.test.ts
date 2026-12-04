import { describe, expect, it } from "vitest";

import { createTripShareBundleSchema, shareTokenSchema } from "./travel";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";

describe("createTripShareBundleSchema", () => {
  it("takes two trips or more, each named once", () => {
    const ok = { trips: [{ tripId: A, memberId: null }, { tripId: B, memberId: A }] };
    expect(createTripShareBundleSchema.safeParse(ok).success).toBe(true);
    expect(createTripShareBundleSchema.safeParse({ trips: [ok.trips[0]] }).success).toBe(false);
    expect(createTripShareBundleSchema.safeParse({ trips: [ok.trips[0], ok.trips[0]] }).success).toBe(false);
    expect(
      createTripShareBundleSchema.safeParse({ trips: Array.from({ length: 9 }, () => ok.trips[0]) }).success
    ).toBe(false);
  });

  it("refuses an expiry that has passed", () => {
    const trips = [{ tripId: A, memberId: null }, { tripId: B, memberId: null }];
    expect(createTripShareBundleSchema.safeParse({ trips, expiresAt: new Date(Date.now() - 1000) }).success).toBe(false);
    expect(createTripShareBundleSchema.safeParse({ trips, expiresAt: null }).success).toBe(true);
  });
});

describe("shareTokenSchema", () => {
  it("is the shape a generated token has, and nothing else", () => {
    expect(shareTokenSchema.safeParse("AhU_5C_XbC1qEimEHWJXt1KG9EwpV9Cv").success).toBe(true);
    expect(shareTokenSchema.safeParse("nope").success).toBe(false);
    expect(shareTokenSchema.safeParse("AhU_5C_XbC1qEimEHWJXt1KG9EwpV9C/").success).toBe(false);
  });
});
