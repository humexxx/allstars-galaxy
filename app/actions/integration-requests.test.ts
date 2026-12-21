import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/services/module-access-service", () => ({ requireModuleContext: vi.fn() }));
vi.mock("@/lib/services/auth-server", () => ({ requireAdmin: vi.fn() }));
vi.mock("@/lib/services/integration-requests-service", () => ({
  createIntegrationRequest: vi.fn(),
  listMyIntegrationRequests: vi.fn(),
  listAllIntegrationRequests: vi.fn(),
  setIntegrationRequestStatus: vi.fn(),
}));

import { revalidatePath } from "next/cache";
import { Refusal } from "@/lib/errors/refusal";
import { requireAdmin } from "@/lib/services/auth-server";
import {
  createIntegrationRequest,
  listAllIntegrationRequests,
  listMyIntegrationRequests,
  setIntegrationRequestStatus,
} from "@/lib/services/integration-requests-service";
import { requireModuleContext } from "@/lib/services/module-access-service";

import {
  getIntegrationRequestsAction,
  getMyIntegrationRequestsAction,
  suggestIntegrationAction,
  updateIntegrationRequestStatusAction,
} from "./integration-requests";

const USER = "00000000-0000-4000-8000-000000000001";
const REQUEST_ID = "00000000-0000-4000-8000-0000000000bb";

function signedIn(isImpersonating = false): void {
  vi.mocked(requireModuleContext).mockResolvedValue({
    realUser: { id: "admin" } as never,
    realRole: isImpersonating ? "admin" : "user",
    impersonatedUser: isImpersonating ? { id: USER, email: null, fullName: null } : null,
    effectiveUserId: USER,
    isImpersonating,
  });
}

beforeEach(() => {
  signedIn();
  vi.mocked(requireAdmin).mockResolvedValue({ id: "admin" } as never);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("suggestIntegrationAction", () => {
  it("validates, then stores it for the effective user behind the module gate", async () => {
    vi.mocked(createIntegrationRequest).mockResolvedValueOnce({ id: "r1" } as never);
    const result = await suggestIntegrationAction({ name: " Uber ", purpose: "", url: "" });
    expect(result).toEqual({ success: true, data: { id: "r1" } });
    expect(requireModuleContext).toHaveBeenCalledWith("integrations");
    expect(createIntegrationRequest).toHaveBeenCalledWith(USER, { name: "Uber", purpose: null, url: null });
    expect(revalidatePath).toHaveBeenCalledWith("/portal/integrations");
    expect(revalidatePath).toHaveBeenCalledWith("/portal/admin/integration-requests");
  });

  it("returns the field's message for bad input", async () => {
    expect(await suggestIntegrationAction({ name: "" })).toEqual({
      success: false,
      error: "Enter the service's name",
    });
    expect(createIntegrationRequest).not.toHaveBeenCalled();
  });

  it("will not send one as somebody else while an admin impersonates them", async () => {
    signedIn(true);
    const result = await suggestIntegrationAction({ name: "Uber" });
    expect(result.success).toBe(false);
    expect(createIntegrationRequest).not.toHaveBeenCalled();
  });

  it("passes the daily limit's refusal through", async () => {
    vi.mocked(createIntegrationRequest).mockRejectedValueOnce(new Refusal("Try again tomorrow."));
    expect(await suggestIntegrationAction({ name: "Uber" })).toEqual({ success: false, error: "Try again tomorrow." });
  });

  it("fails closed when the module gate refuses", async () => {
    vi.mocked(requireModuleContext).mockRejectedValueOnce(new Error("Forbidden"));
    expect(await suggestIntegrationAction({ name: "Uber" })).toEqual({ success: false, error: "Action failed" });
    expect(createIntegrationRequest).not.toHaveBeenCalled();
  });
});

describe("getMyIntegrationRequestsAction", () => {
  it("lists the effective user's own", async () => {
    vi.mocked(listMyIntegrationRequests).mockResolvedValueOnce([]);
    expect(await getMyIntegrationRequestsAction()).toEqual({ success: true, data: [] });
    expect(listMyIntegrationRequests).toHaveBeenCalledWith(USER);
  });

  it("is refused while impersonating", async () => {
    signedIn(true);
    expect((await getMyIntegrationRequestsAction()).success).toBe(false);
    expect(listMyIntegrationRequests).not.toHaveBeenCalled();
  });
});

describe("getIntegrationRequestsAction", () => {
  it("lists everything for an admin", async () => {
    vi.mocked(listAllIntegrationRequests).mockResolvedValueOnce([]);
    expect(await getIntegrationRequestsAction()).toEqual({ success: true, data: [] });
    expect(requireAdmin).toHaveBeenCalled();
  });

  it("refuses anyone else", async () => {
    vi.mocked(requireAdmin).mockRejectedValueOnce(new Error("Forbidden: Admin access required"));
    expect((await getIntegrationRequestsAction()).success).toBe(false);
    expect(listAllIntegrationRequests).not.toHaveBeenCalled();
  });
});

describe("updateIntegrationRequestStatusAction", () => {
  it("sets the status for an admin and revalidates both pages", async () => {
    vi.mocked(setIntegrationRequestStatus).mockResolvedValueOnce({ id: REQUEST_ID, status: "planned" } as never);
    const result = await updateIntegrationRequestStatusAction({ id: REQUEST_ID, status: "planned" });
    expect(result.success).toBe(true);
    expect(setIntegrationRequestStatus).toHaveBeenCalledWith({ id: REQUEST_ID, status: "planned" });
    expect(revalidatePath).toHaveBeenCalledWith("/portal/admin/integration-requests");
    expect(revalidatePath).toHaveBeenCalledWith("/portal/integrations");
  });

  it("refuses a non-admin before touching anything", async () => {
    vi.mocked(requireAdmin).mockRejectedValueOnce(new Error("Forbidden: Admin access required"));
    expect((await updateIntegrationRequestStatusAction({ id: REQUEST_ID, status: "done" })).success).toBe(false);
    expect(setIntegrationRequestStatus).not.toHaveBeenCalled();
  });

  it("refuses an unknown status or id", async () => {
    expect(
      await updateIntegrationRequestStatusAction({ id: REQUEST_ID, status: "maybe" as never })
    ).toEqual({ success: false, error: "Invalid input" });
    expect(await updateIntegrationRequestStatusAction({ id: "nope", status: "done" })).toEqual({
      success: false,
      error: "Invalid input",
    });
    expect(setIntegrationRequestStatus).not.toHaveBeenCalled();
  });

  it("says when the suggestion is gone", async () => {
    vi.mocked(setIntegrationRequestStatus).mockResolvedValueOnce(null);
    expect(await updateIntegrationRequestStatusAction({ id: REQUEST_ID, status: "done" })).toEqual({
      success: false,
      error: "Suggestion not found",
    });
  });
});
