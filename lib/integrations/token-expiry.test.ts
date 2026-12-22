import { describe, expect, it } from "vitest";

import { tokenExpiresAt } from "./token-expiry";

const jwt = (claims: unknown): string =>
  ["header", Buffer.from(JSON.stringify(claims)).toString("base64url"), "signature"].join(".");

describe("tokenExpiresAt", () => {
  it("reads the expiry a JWT carries, in milliseconds", () => {
    expect(tokenExpiresAt(jwt({ exp: 1_800_000_000, sub: "u" }))).toBe(1_800_000_000_000);
  });

  it("has none for a token that is not a JWT or names no expiry", () => {
    expect(tokenExpiresAt("t")).toBeNull();
    expect(tokenExpiresAt("a.not-json.c")).toBeNull();
    expect(tokenExpiresAt(jwt({ sub: "u" }))).toBeNull();
    expect(tokenExpiresAt(jwt({ exp: "soon" }))).toBeNull();
  });
});
