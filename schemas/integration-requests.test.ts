import { describe, expect, it } from "vitest";

import { suggestIntegrationSchema, updateIntegrationRequestStatusSchema } from "./integration-requests";

const ID = "00000000-0000-4000-8000-000000000001";

describe("suggestIntegrationSchema", () => {
  it("needs only a name, trimmed, and stores the blanks as null", () => {
    expect(suggestIntegrationSchema.parse({ name: "  Uber Eats " })).toEqual({
      name: "Uber Eats",
      purpose: null,
      url: null,
    });
    expect(suggestIntegrationSchema.parse({ name: "Uber", purpose: "  ", url: "" })).toEqual({
      name: "Uber",
      purpose: null,
      url: null,
    });
  });

  it("keeps what it would do and the link", () => {
    expect(
      suggestIntegrationSchema.parse({ name: "Uber", purpose: "Order dinner", url: " https://uber.com " })
    ).toEqual({ name: "Uber", purpose: "Order dinner", url: "https://uber.com" });
  });

  it("refuses a blank or overlong name", () => {
    expect(suggestIntegrationSchema.safeParse({ name: "   " }).error?.issues[0].message).toBe(
      "Enter the service's name"
    );
    expect(suggestIntegrationSchema.safeParse({ name: "x".repeat(81) }).success).toBe(false);
    expect(suggestIntegrationSchema.safeParse({ name: "x".repeat(80) }).success).toBe(true);
  });

  it("refuses a purpose over 500 characters", () => {
    expect(suggestIntegrationSchema.safeParse({ name: "x", purpose: "y".repeat(501) }).success).toBe(false);
    expect(suggestIntegrationSchema.safeParse({ name: "x", purpose: "y".repeat(500) }).success).toBe(true);
  });

  it("takes only an http(s) link", () => {
    for (const url of ["uber.com", "javascript:alert(1)", "ftp://uber.com"]) {
      expect(suggestIntegrationSchema.safeParse({ name: "x", url }).error?.issues[0].message).toBe(
        "Enter a full link, like https://example.com"
      );
    }
  });
});

describe("updateIntegrationRequestStatusSchema", () => {
  it("takes a known status for a uuid", () => {
    expect(updateIntegrationRequestStatusSchema.safeParse({ id: ID, status: "planned" }).success).toBe(true);
    expect(updateIntegrationRequestStatusSchema.safeParse({ id: ID, status: "maybe" }).success).toBe(false);
    expect(updateIntegrationRequestStatusSchema.safeParse({ id: "nope", status: "done" }).success).toBe(false);
  });
});
