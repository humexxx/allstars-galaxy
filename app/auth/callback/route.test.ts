import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const exchangeCodeForSession = vi.fn();
const signOut = vi.fn();
vi.mock("@/lib/supabase-server", () => ({
  createClient: async () => ({ auth: { exchangeCodeForSession, signOut } }),
}));
vi.mock("@/lib/auth/signups", () => ({ NEW_ACCOUNT_WINDOW_MS: 60_000, signupsAllowed: vi.fn() }));
vi.mock("@/lib/services/app-state-service", () => ({
  forgetRefusedSignup: vi.fn(async () => undefined),
  rememberRefusedSignup: vi.fn(async () => undefined),
  wasRefusedSignup: vi.fn(),
}));

import { signupsAllowed } from "@/lib/auth/signups";
import { forgetRefusedSignup, rememberRefusedSignup, wasRefusedSignup } from "@/lib/services/app-state-service";

import { GET } from "./route";

const callback = (query = "code=abc"): NextRequest => new NextRequest(`http://localhost/auth/callback?${query}`);
const account = (ageMs: number) => ({
  data: { user: { id: "user-1", created_at: new Date(Date.now() - ageMs).toISOString() } },
  error: null,
});
const location = async (query?: string): Promise<string> => (await GET(callback(query))).headers.get("location") ?? "";

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(signupsAllowed).mockReturnValue(false);
  vi.mocked(wasRefusedSignup).mockResolvedValue(false);
});

describe("GET /auth/callback with signups closed", () => {
  it("turns away the account this sign-in just created, and remembers it", async () => {
    exchangeCodeForSession.mockResolvedValue(account(2_000));
    expect(await location()).toContain("/login?error=");
    expect(signOut).toHaveBeenCalledWith({ scope: "local" });
    expect(rememberRefusedSignup).toHaveBeenCalledWith("user-1");
  });

  it("turns the same account away again once it is no longer new", async () => {
    exchangeCodeForSession.mockResolvedValue(account(10 * 60_000));
    vi.mocked(wasRefusedSignup).mockResolvedValue(true);
    expect(await location()).toContain("/login?error=");
    expect(signOut).toHaveBeenCalled();
    expect(rememberRefusedSignup).not.toHaveBeenCalled();
  });

  it("lets an account from before in", async () => {
    exchangeCodeForSession.mockResolvedValue(account(90 * 24 * 60 * 60_000));
    expect(await location()).toBe("http://localhost/portal");
    expect(signOut).not.toHaveBeenCalled();
  });
});

describe("GET /auth/callback when the marker's database does not answer", () => {
  it("still signs the new account out", async () => {
    exchangeCodeForSession.mockResolvedValue(account(2_000));
    vi.mocked(rememberRefusedSignup).mockRejectedValueOnce(new Error("ENOTFOUND"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await location()).toContain("/login?error=");
    expect(signOut).toHaveBeenCalled();
  });

  it("lets an older account in rather than failing the sign-in", async () => {
    exchangeCodeForSession.mockResolvedValue(account(10 * 60_000));
    vi.mocked(wasRefusedSignup).mockRejectedValueOnce(new Error("ENOTFOUND"));
    expect(await location()).toBe("http://localhost/portal");
  });
});

describe("GET /auth/callback", () => {
  it("forgets a refusal once the account is let in with signups open", async () => {
    // Opened for one person, then closed again: that person must still get in.
    vi.mocked(signupsAllowed).mockReturnValue(true);
    exchangeCodeForSession.mockResolvedValue(account(10 * 60_000));
    expect(await location()).toBe("http://localhost/portal");
    expect(forgetRefusedSignup).toHaveBeenCalledWith("user-1");
    expect(wasRefusedSignup).not.toHaveBeenCalled();
  });


  it("asks nothing about refusals while signups are open", async () => {
    vi.mocked(signupsAllowed).mockReturnValue(true);
    exchangeCodeForSession.mockResolvedValue(account(2_000));
    expect(await location()).toBe("http://localhost/portal");
    expect(wasRefusedSignup).not.toHaveBeenCalled();
  });

  it("follows a path on this origin only", async () => {
    vi.mocked(signupsAllowed).mockReturnValue(true);
    exchangeCodeForSession.mockResolvedValue(account(90 * 24 * 60 * 60_000));
    expect(await location("code=abc&next=/portal/finance/plans")).toBe("http://localhost/portal/finance/plans");
    expect(await location("code=abc&next=@evil.com")).toBe("http://localhost/portal");
  });

  it("sends a provider's error to the login page without exchanging anything", async () => {
    expect(await location("error_description=denied")).toContain("/login?error=denied");
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });
});
