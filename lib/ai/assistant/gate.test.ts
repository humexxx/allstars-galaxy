import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/services/impersonation", () => ({ getEffectiveContext: vi.fn() }));
vi.mock("@/lib/services/module-access-service", () => ({ isModuleEnabled: vi.fn() }));
vi.mock("./access", () => ({
  canUseAssistant: vi.fn(),
  aiLimitReached: vi.fn(),
  aiLimitResponse: () => new Response(null, { status: 429 }),
}));

import { getEffectiveContext } from "@/lib/services/impersonation";
import { isModuleEnabled } from "@/lib/services/module-access-service";

import { aiLimitReached, canUseAssistant } from "./access";
import { openAssistant } from "./gate";

const ctx = { effectiveUserId: "client-1", realUser: { id: "admin-1" }, realRole: "admin" } as never;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(getEffectiveContext).mockResolvedValue(ctx);
  vi.mocked(isModuleEnabled).mockResolvedValue(true);
  vi.mocked(canUseAssistant).mockResolvedValue(true);
  vi.mocked(aiLimitReached).mockResolvedValue(false);
});

async function refusal(): Promise<{ status: number; error?: string }> {
  const gate = await openAssistant("plans", "plans assistant");
  if (gate.ok) throw new Error("let in");
  const text = await gate.response.text();
  return { status: gate.response.status, ...(text ? (JSON.parse(text) as { error: string }) : {}) };
}

describe("openAssistant", () => {
  it("lets an allowed account in, the module judged on the effective user", async () => {
    expect(await openAssistant("plans", "plans assistant")).toEqual({ ok: true, ctx });
    expect(isModuleEnabled).toHaveBeenCalledWith("client-1", "plans");
    expect(canUseAssistant).toHaveBeenCalledWith(ctx);
    expect(aiLimitReached).toHaveBeenCalledWith(ctx);
  });

  it("asks nothing for a request with no session", async () => {
    vi.mocked(getEffectiveContext).mockResolvedValue(null);
    expect(await refusal()).toEqual({ status: 401, error: "Sign in again" });
    expect(isModuleEnabled).not.toHaveBeenCalled();
  });

  it("answers the first refusal of module, access and spend", async () => {
    vi.mocked(aiLimitReached).mockResolvedValue(true);
    expect((await refusal()).status).toBe(429);
    vi.mocked(canUseAssistant).mockResolvedValue(false);
    expect(await refusal()).toEqual({ status: 403, error: "The plans assistant is not available" });
    vi.mocked(isModuleEnabled).mockResolvedValue(false);
    expect(await refusal()).toEqual({ status: 403, error: "This module is not enabled for your account" });
  });

  it.each([
    ["module", isModuleEnabled],
    ["access", canUseAssistant],
    ["spend", aiLimitReached],
  ])("rejects when the %s read fails, never lets in", async (_name, read) => {
    vi.mocked(read as typeof canUseAssistant).mockRejectedValue(new Error("db down"));
    await expect(openAssistant("plans", "plans assistant")).rejects.toThrow("db down");
  });
});
