import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const getClaims = vi.fn();
vi.mock("@supabase/ssr", () => ({
  createServerClient: vi.fn(() => ({ auth: { getClaims } })),
}));

import { config, proxy } from "./proxy";
import { decodeSessionUser, SESSION_USER_HEADER } from "@/lib/auth/session-header";

const forwarded = (response: Response): string | null =>
  response.headers.get(`x-middleware-request-${SESSION_USER_HEADER}`);

afterEach(() => {
  getClaims.mockReset();
});

describe("proxy", () => {
  it("hands the verified user on with the request", async () => {
    getClaims.mockResolvedValue({ data: { claims: { sub: "u1", email: "a@b.test", user_metadata: {} } }, error: null });
    const response = await proxy(new NextRequest("http://localhost/portal"));
    expect(decodeSessionUser(forwarded(response))).toEqual({ id: "u1", email: "a@b.test", user_metadata: {} });
  });

  it("drops a hand-off the browser forged and sends a signed-out reader to log in", async () => {
    getClaims.mockResolvedValue({ data: null, error: null });
    const forged = new NextRequest("http://localhost/portal", {
      headers: { [SESSION_USER_HEADER]: encodeURIComponent(JSON.stringify({ id: "admin" })) },
    });
    const response = await proxy(forged);
    expect(response.headers.get("location")).toBe("http://localhost/login");
    expect(forwarded(response)).toBeNull();
  });

  it("forwards no hand-off for a signed-out reader on a public page, forged or not", async () => {
    getClaims.mockResolvedValue({ data: null, error: null });
    const forged = new NextRequest("http://localhost/", {
      headers: { [SESSION_USER_HEADER]: encodeURIComponent(JSON.stringify({ id: "admin" })) },
    });
    const response = await proxy(forged);
    expect(forwarded(response)).toBeNull();
  });

  it("drops a forged hand-off on a /public path without asking who is signed in", async () => {
    getClaims.mockClear();
    for (const path of ["/images/x", "/f1/teams/x", "/geo/world.json", "/favicon.ico", "/favicon.icoX", "/_next/image"]) {
      const forged = new NextRequest(`http://localhost${path}`, {
        method: "POST",
        headers: { [SESSION_USER_HEADER]: encodeURIComponent(JSON.stringify({ id: "admin" })) },
      });
      expect(forwarded(await proxy(forged)), path).toBeNull();
    }
    expect(getClaims).not.toHaveBeenCalled();
  });
});

describe("proxy matcher", () => {
  const runs = (path: string): boolean => config.matcher.some((m) => new RegExp(`^${m}$`).test(path));

  it("runs on every route a page or action can answer, whatever it ends in", () => {
    for (const path of ["/portal", "/portal/plans/x.png", "/trips/abc.jpg", "/api/sports/assistant", "/news/f1/1.webp"]) {
      expect(runs(path), path).toBe(true);
    }
  });

  it("skips only Next's built assets, and runs wherever a forged header could ride in", () => {
    expect(runs("/_next/static/a.js")).toBe(false);
    for (const path of [
      "/images/landing/a.png",
      "/f1/teams/x.png",
      "/favicon.ico",
      "/favicon.icoX",
      "/favicon-dark.svg/anything",
      "/_next/image",
      "/_next/imageX",
      "/_next/staticX",
    ]) {
      expect(runs(path), path).toBe(true);
    }
  });
});
