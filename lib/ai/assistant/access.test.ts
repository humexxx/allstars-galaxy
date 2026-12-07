import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/services/module-access-service", () => ({ getEnabledFeatures: vi.fn(async () => []) }));

import { getEnabledFeatures } from "@/lib/services/module-access-service";

import { canUseAssistant } from "./access";

const ctx = (realRole: "admin" | "provider" | "user") =>
  ({ realRole, realUser: { id: "u-1" } }) as Parameters<typeof canUseAssistant>[0];

beforeEach(() => vi.stubEnv("ANTHROPIC_API_KEY", "test-key"));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("canUseAssistant", () => {
  it("is on for an admin without asking what was granted", async () => {
    expect(await canUseAssistant(ctx("admin"))).toBe(true);
    expect(getEnabledFeatures).not.toHaveBeenCalled();
  });

  it("is off for an account nobody granted it to", async () => {
    expect(await canUseAssistant(ctx("user"))).toBe(false);
    expect(await canUseAssistant(ctx("provider"))).toBe(false);
  });

  it("is on for the account an admin granted it to", async () => {
    vi.mocked(getEnabledFeatures).mockResolvedValue(["ai"]);
    expect(await canUseAssistant(ctx("user"))).toBe(true);
    expect(getEnabledFeatures).toHaveBeenCalledWith("u-1");
  });

  it("is off for everyone on a server with no API key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.mocked(getEnabledFeatures).mockResolvedValue(["ai"]);
    expect(await canUseAssistant(ctx("admin"))).toBe(false);
    expect(await canUseAssistant(ctx("user"))).toBe(false);
  });
});
