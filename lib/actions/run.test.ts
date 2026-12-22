import { beforeEach, describe, expect, it, vi } from "vitest";

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock("sonner", () => ({ toast }));

import { ActionFailedError, runAction } from "./run";

describe("runAction", () => {
  beforeEach(() => {
    toast.success.mockReset();
    toast.error.mockReset();
  });

  it("toasts success and returns the data", async () => {
    const outcome = await runAction(Promise.resolve({ success: true as const, data: 7 }), {
      success: "Saved",
      failure: "Could not save",
    });
    expect(outcome).toEqual({ ok: true, data: 7 });
    expect(toast.success).toHaveBeenCalledWith("Saved");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("stays quiet on success without a success message", async () => {
    const outcome = await runAction(Promise.resolve({ success: true as const }), { failure: "x" });
    expect(outcome).toEqual({ ok: true, data: undefined });
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("passes the action's message on", async () => {
    const outcome = await runAction(Promise.resolve({ success: true as const, message: "3-day streak" }), {
      failure: "x",
    });
    expect(outcome).toEqual({ ok: true, data: undefined, message: "3-day streak" });
  });

  it("toasts the action's own error on a refusal", async () => {
    const outcome = await runAction(Promise.resolve({ success: false as const, error: "Not yours" }), {
      success: "Saved",
      failure: "Could not save",
    });
    expect(outcome).toEqual({ ok: false });
    expect(toast.error).toHaveBeenCalledWith("Not yours");
    expect(toast.success).not.toHaveBeenCalled();
  });

  it("falls back to the failure message for an empty error", async () => {
    await runAction(Promise.resolve({ success: false as const, error: "" }), { failure: "Could not save" });
    expect(toast.error).toHaveBeenCalledWith("Could not save");
  });

  it("catches a thrown action instead of rejecting", async () => {
    const outcome = await runAction(Promise.reject(new Error("socket hang up")), { failure: "Could not save" });
    expect(outcome).toEqual({ ok: false });
    expect(toast.error).toHaveBeenCalledWith("Could not save");
  });

  it("throws after toasting in throwOnFailure mode", async () => {
    await expect(
      runAction(Promise.resolve({ success: false as const, error: "Not yours" }), {
        failure: "Could not save",
        throwOnFailure: true,
      })
    ).rejects.toEqual(new ActionFailedError("Not yours"));
    expect(toast.error).toHaveBeenCalledTimes(1);

    await expect(
      runAction(Promise.reject(new Error("boom")), { failure: "Could not save", throwOnFailure: true })
    ).rejects.toBeInstanceOf(ActionFailedError);
  });

  it("resolves in throwOnFailure mode when the action succeeds", async () => {
    await expect(
      runAction(Promise.resolve({ success: true as const, data: "id" }), { failure: "x", throwOnFailure: true })
    ).resolves.toEqual({ ok: true, data: "id" });
  });
});
