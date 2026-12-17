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

import { assistantClient } from "@/lib/ai/assistant/converse";
import { getAiSettings } from "@/lib/services/ai-service";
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
