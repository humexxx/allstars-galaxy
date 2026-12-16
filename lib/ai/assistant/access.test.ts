import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/services/module-access-service", () => ({ getEnabledFeatures: vi.fn(async () => []) }));

vi.mock("@/lib/services/ai-service", () => ({ getAiSpendSince: vi.fn(async () => 0) }));

import { DAILY_AI_LIMIT_USD } from "@/lib/ai/models";
import { getAiSpendSince } from "@/lib/services/ai-service";
import { getEnabledFeatures } from "@/lib/services/module-access-service";

import { aiLimitReached, aiLimitResponse, canUseAssistant } from "./access";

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

describe("aiLimitReached", () => {
  const now = new Date("2026-12-16T12:00:00Z");

  it("holds a granted account to the last 24 hours' spend", async () => {
    vi.mocked(getAiSpendSince).mockResolvedValueOnce(DAILY_AI_LIMIT_USD - 0.01);
    expect(await aiLimitReached(ctx("user"), now)).toBe(false);
    expect(getAiSpendSince).toHaveBeenCalledWith("u-1", new Date("2026-12-15T12:00:00Z"));

    vi.mocked(getAiSpendSince).mockResolvedValueOnce(DAILY_AI_LIMIT_USD);
    expect(await aiLimitReached(ctx("provider"), now)).toBe(true);
  });

  it("does not hold an admin to it", async () => {
    vi.mocked(getAiSpendSince).mockResolvedValue(DAILY_AI_LIMIT_USD * 10);
    expect(await aiLimitReached(ctx("admin"), now)).toBe(false);
    expect(getAiSpendSince).not.toHaveBeenCalled();
  });

  it("answers 429 with what to do", async () => {
    const response = aiLimitResponse();
    expect(response.status).toBe(429);
    expect(((await response.json()) as { error: string }).error).toMatch(/today's AI limit/);
  });
});
