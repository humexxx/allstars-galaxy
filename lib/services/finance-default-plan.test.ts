import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./finance-plan-service", () => ({ ensureDefaultPlan: vi.fn() }));
vi.mock("./impersonation", () => ({ logImpersonatedMutation: vi.fn(async () => undefined) }));

import { ensureDefaultPlanLogged } from "./finance-default-plan";
import { ensureDefaultPlan } from "./finance-plan-service";
import { logImpersonatedMutation } from "./impersonation";

const TODAY = new Date("2026-12-03T00:00:00Z");

describe("ensureDefaultPlanLogged", () => {
  beforeEach(() => vi.clearAllMocks());

  it("logs the plan it made, for the impersonation log to keep when there is a session", async () => {
    vi.mocked(ensureDefaultPlan).mockResolvedValueOnce({ id: "p1", name: "My plan" } as never);
    expect(await ensureDefaultPlanLogged("u1", TODAY)).toMatchObject({ id: "p1" });
    expect(logImpersonatedMutation).toHaveBeenCalledWith(
      expect.objectContaining({ action: "financePlan.createDefault", entityTable: "finance_plans", entityId: "p1" })
    );
  });

  it("logs nothing when the account already had a plan, and survives a log that fails", async () => {
    vi.mocked(ensureDefaultPlan).mockResolvedValueOnce(null);
    expect(await ensureDefaultPlanLogged("u1", TODAY)).toBeNull();
    expect(logImpersonatedMutation).not.toHaveBeenCalled();

    vi.mocked(ensureDefaultPlan).mockResolvedValueOnce({ id: "p2", name: "My plan" } as never);
    vi.mocked(logImpersonatedMutation).mockRejectedValueOnce(new Error("down"));
    vi.spyOn(console, "warn").mockImplementationOnce(() => undefined);
    expect(await ensureDefaultPlanLogged("u1", TODAY)).toMatchObject({ id: "p2" });
  });
});
