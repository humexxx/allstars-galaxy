import { beforeEach, describe, expect, it, vi } from "vitest";

// The routes' services are imported, never reached: the refusal comes first.
vi.mock("@/db", () => ({ db: {}, client: {} }));
vi.mock("@/lib/services/impersonation", () => ({
  getEffectiveContext: vi.fn(async () => ({
    effectiveUserId: "user-1",
    realUser: { id: "user-1" },
    realRole: "user",
    isImpersonating: false,
  })),
}));
vi.mock("@/lib/services/module-access-service", () => ({ isModuleEnabled: vi.fn(async () => true) }));
vi.mock("@/lib/ai/assistant/access", async (original) => ({
  ...(await original<typeof import("@/lib/ai/assistant/access")>()),
  canUseAssistant: vi.fn(async () => true),
  aiLimitReached: vi.fn(async () => true),
}));
vi.mock("@/lib/services/ai-service", () => ({
  getAiSettings: vi.fn(),
  recordAiUsage: vi.fn(),
  getAiSpendSince: vi.fn(),
}));
vi.mock("@/lib/ai/assistant/converse", async (original) => ({
  ...(await original<typeof import("@/lib/ai/assistant/converse")>()),
  assistantClient: vi.fn(),
  converse: vi.fn(),
  warmAssistant: vi.fn(),
}));
vi.mock("@/lib/google/oauth", () => ({ googleConfig: vi.fn(() => ({})) }));
vi.mock("@/lib/services/plan-sheet-service", () => ({ checkPlanSheet: vi.fn() }));

import { aiLimitReached, canUseAssistant } from "@/lib/ai/assistant/access";
import { assistantClient } from "@/lib/ai/assistant/converse";
import { getAiSettings } from "@/lib/services/ai-service";
import { getEffectiveContext } from "@/lib/services/impersonation";
import { isModuleEnabled } from "@/lib/services/module-access-service";
import { checkPlanSheet } from "@/lib/services/plan-sheet-service";

const post = (path: string, body: unknown): Request =>
  new Request(`http://localhost${path}`, { method: "POST", body: JSON.stringify(body) });

const HELLO = { messages: [{ role: "user", content: "Hola" }] };

beforeEach(() => vi.clearAllMocks());

/** Every route that spends the API credit: one left out of the ceiling is the hole in it. */
describe("an account at its daily AI limit", () => {
  it.each([
    ["/api/plans/assistant", () => import("@/app/api/plans/assistant/route"), HELLO],
    ["/api/trading/assistant", () => import("@/app/api/trading/assistant/route"), HELLO],
    ["/api/travel/assistant", () => import("@/app/api/travel/assistant/route"), HELLO],
    ["/api/sports/assistant", () => import("@/app/api/sports/assistant/route"), HELLO],
    ["/api/assistant/warm", () => import("@/app/api/assistant/warm/route"), { assistant: "plans" }],
    [
      "/api/plans/sheet/check",
      () => import("@/app/api/plans/sheet/check/route"),
      { planId: "22222222-2222-4222-8222-222222222222", manual: true },
    ],
  ])("is refused by %s before anything is spent", async (path, load, body) => {
    const { POST } = await load();
    const response = await POST(post(path, body));
    expect(response.status).toBe(429);
    expect(((await response.json()) as { error: string }).error).toMatch(/today's AI limit/);
    expect(assistantClient).not.toHaveBeenCalled();
    expect(getAiSettings).not.toHaveBeenCalled();
    expect(checkPlanSheet).not.toHaveBeenCalled();
  });
});

/** The same routes' other refusals, each before the model or the settings are touched. */
describe("an account that may not use an assistant", () => {
  const ROUTES = [
    ["plans", () => import("@/app/api/plans/assistant/route"), HELLO],
    ["trading", () => import("@/app/api/trading/assistant/route"), HELLO],
    ["travel", () => import("@/app/api/travel/assistant/route"), HELLO],
    ["sports", () => import("@/app/api/sports/assistant/route"), HELLO],
    ["warm", () => import("@/app/api/assistant/warm/route"), { assistant: "plans" }],
  ] as const;

  async function answer(load: (typeof ROUTES)[number][1], body: unknown): Promise<{ status: number; error: string }> {
    const { POST } = await load();
    const response = await POST(post("/api", body));
    expect(assistantClient).not.toHaveBeenCalled();
    expect(getAiSettings).not.toHaveBeenCalled();
    return { status: response.status, error: ((await response.json()) as { error: string }).error };
  }

  it.each(ROUTES)("%s: 401 with no session, whatever the body", async (_name, load) => {
    vi.mocked(getEffectiveContext).mockResolvedValueOnce(null);
    expect(await answer(load, "nonsense")).toEqual({ status: 401, error: "Sign in again" });
  });

  it.each(ROUTES)("%s: 403 with the module off", async (name, load, body) => {
    vi.mocked(isModuleEnabled).mockResolvedValueOnce(false);
    expect(await answer(load, body)).toEqual({
      status: 403,
      error: "This module is not enabled for your account",
    });
    expect(isModuleEnabled).toHaveBeenCalledWith("user-1", name === "warm" ? "plans" : name);
  });

  it.each(ROUTES)("%s: 403 without the assistant, even at the limit", async (name, load, body) => {
    vi.mocked(canUseAssistant).mockResolvedValueOnce(false);
    expect(await answer(load, body)).toEqual({
      status: 403,
      error: name === "warm" ? "The assistant is not available" : `The ${name} assistant is not available`,
    });
  });

  it.each(ROUTES)("%s: 400 to a body it cannot read", async (_name, load) => {
    vi.mocked(aiLimitReached).mockResolvedValueOnce(false);
    expect(await answer(load, { nope: true })).toEqual({ status: 400, error: "Invalid request" });
  });
});
