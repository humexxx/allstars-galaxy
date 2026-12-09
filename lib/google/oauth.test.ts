import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { googleAuthUrl, googleConfig, googlePickerConfig, openToken, sealToken } from "./oauth";
import { safeReturnTo, withResult } from "./oauth-state";

describe("google sign-in", () => {
  beforeEach(() => {
    vi.stubEnv("GOOGLE_PICKER_API_KEY", "");
    vi.stubEnv("GOOGLE_CLIENT_ID", "client-id");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "client-secret");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("is off until both halves of the client are set", () => {
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "");
    expect(googleConfig()).toBeNull();
  });

  it("asks only to read spreadsheets, offline, back to this origin", () => {
    const url = new URL(googleAuthUrl("https://app.example", "abc"));
    expect(url.origin).toBe("https://accounts.google.com");
    expect(url.searchParams.get("redirect_uri")).toBe("https://app.example/api/google/callback");
    expect(url.searchParams.get("scope")).toBe(
      "openid email https://www.googleapis.com/auth/spreadsheets.readonly"
    );
    expect(url.searchParams.get("access_type")).toBe("offline");
    expect(url.searchParams.get("state")).toBe("abc");
  });

  it("asks only for the files the user picks once the picker is set up", () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "885690487226-abc.apps.googleusercontent.com");
    vi.stubEnv("GOOGLE_PICKER_API_KEY", "browser-key");
    expect(googlePickerConfig()).toEqual({ apiKey: "browser-key", appId: "885690487226" });
    expect(new URL(googleAuthUrl("https://app.example", "abc")).searchParams.get("scope")).toBe(
      "openid email https://www.googleapis.com/auth/drive.file"
    );
  });

  it("stores a refresh token sealed, and opens it again", () => {
    const sealed = sealToken("1//refresh-token");
    expect(sealed).not.toContain("refresh-token");
    expect(openToken(sealed)).toBe("1//refresh-token");
    expect(sealToken("1//refresh-token")).not.toBe(sealed);
  });

  it("refuses a sealed token that was tampered with or sealed under another secret", () => {
    const sealed = sealToken("1//refresh-token");
    const [iv, tag, body] = sealed.split(".");
    expect(() => openToken([iv, tag, `${body}AA`].join("."))).toThrow("Connect your Google account again.");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "rotated");
    expect(() => openToken(sealed)).toThrow("Connect your Google account again.");
  });
});

describe("where the sign-in returns to", () => {
  it("keeps a portal path and falls back for anything else", () => {
    expect(safeReturnTo("/portal/finance/plans/abc?tab=settings")).toBe("/portal/finance/plans/abc?tab=settings");
    expect(safeReturnTo("https://evil.example")).toBe("/portal/finance/plans");
    expect(safeReturnTo("//evil.example")).toBe("/portal/finance/plans");
    expect(safeReturnTo("/portal/../../evil")).toBe("/portal/finance/plans");
    expect(safeReturnTo(null)).toBe("/portal/finance/plans");
  });

  it("appends the result to a path with or without a query", () => {
    expect(withResult("/portal/x?tab=settings", "connected")).toBe("/portal/x?tab=settings&google=connected");
    expect(withResult("/portal/x", "denied")).toBe("/portal/x?google=denied");
  });
});
