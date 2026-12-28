import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ refresh: vi.fn(), revalidatePath: vi.fn() }));

vi.mock("@/lib/services/impersonation", () => ({ logImpersonatedMutation: vi.fn() }));

vi.mock("@/lib/services/module-access-service", () => ({ requireModuleContext: vi.fn() }));

vi.mock("@/lib/services/integrations-service", () => ({
  addIntegration: vi.fn(),
  removeIntegration: vi.fn(),
  connectIntegration: vi.fn(),
  requestIntegrationCode: vi.fn(),
  confirmIntegrationCode: vi.fn(),
  disconnectIntegration: vi.fn(),
  getBookingDay: vi.fn(),
  bookAppointment: vi.fn(),
  forgetAppointment: vi.fn(),
  cancelAppointment: vi.fn(),
}));

vi.mock("@/lib/services/food-order-service", () => ({
  getFoodOrderSetup: vi.fn(),
  saveFoodOrderSettings: vi.fn(),
  quoteFoodOrder: vi.fn(),
  placeFoodOrder: vi.fn(),
}));

import { refresh, revalidatePath } from "next/cache";
import { Refusal } from "@/lib/errors/refusal";
import { requireModuleContext } from "@/lib/services/module-access-service";
import {
  addIntegration,
  bookAppointment,
  cancelAppointment,
  forgetAppointment,
  confirmIntegrationCode,
  connectIntegration,
  getBookingDay,
  removeIntegration,
  requestIntegrationCode,
} from "@/lib/services/integrations-service";

import { placeFoodOrder, saveFoodOrderSettings } from "@/lib/services/food-order-service";

import {
  placeFoodOrderAction,
  saveFoodOrderSettingsAction,
  addIntegrationAction,
  bookAppointmentAction,
  cancelAppointmentAction,
  forgetAppointmentAction,
  confirmIntegrationCodeAction,
  connectIntegrationAction,
  getBookingDayAction,
  requestIntegrationCodeAction,
  removeIntegrationAction,
} from "./integrations";

const USER = "00000000-0000-4000-8000-000000000001";
const KEY = "mens-barbershop-san-joaquin";
const SERVICE = "5fea1401aa1ee36a799f99bb";

function signedIn(isImpersonating = false): void {
  vi.mocked(requireModuleContext).mockResolvedValue({
    realUser: { id: "admin" } as never,
    realRole: isImpersonating ? "admin" : "user",
    impersonatedUser: isImpersonating ? { id: USER, email: null, fullName: null } : null,
    effectiveUserId: USER,
    isImpersonating,
  });
}

beforeEach(() => signedIn());
afterEach(() => vi.clearAllMocks());

describe("addIntegrationAction", () => {
  it("adds it for the effective user behind the module gate", async () => {
    vi.mocked(addIntegration).mockResolvedValueOnce({ id: "r1" } as never);
    const result = await addIntegrationAction(KEY);
    expect(result.success).toBe(true);
    expect(requireModuleContext).toHaveBeenCalledWith("integrations");
    expect(addIntegration).toHaveBeenCalledWith(USER, KEY);
    expect(refresh).toHaveBeenCalledTimes(1);
    // Revalidating the dashboard would expire every sports feed it reads.
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("refuses a key the catalog does not have", async () => {
    expect(await addIntegrationAction("nope")).toEqual({ success: false, error: "That integration does not exist" });
    expect(refresh).not.toHaveBeenCalled();
    expect(addIntegration).not.toHaveBeenCalled();
  });
});

describe("connectIntegrationAction", () => {
  it("validates, then connects for the effective user", async () => {
    vi.mocked(connectIntegration).mockResolvedValueOnce({ id: "r1" } as never);
    const result = await connectIntegrationAction({ key: KEY, email: "j@example.com", password: "pw" });
    expect(result.success).toBe(true);
    expect(connectIntegration).toHaveBeenCalledWith(USER, { key: KEY, email: "j@example.com", password: "pw" });
  });

  it("returns the field's message for a bad email", async () => {
    const result = await connectIntegrationAction({ key: KEY, email: "nope", password: "pw" } as never);
    expect(result).toEqual({ success: false, error: "Enter the email you book with" });
  });

  it("passes the shop's refusal through to the user", async () => {
    vi.mocked(connectIntegration).mockRejectedValueOnce(new Refusal("did not accept"));
    expect(await connectIntegrationAction({ key: KEY, email: "j@example.com", password: "x" })).toEqual({
      success: false,
      error: "did not accept",
    });
  });

  it("will not take somebody's password while an admin impersonates them", async () => {
    signedIn(true);
    const result = await connectIntegrationAction({ key: KEY, email: "j@example.com", password: "pw" });
    expect(result.success).toBe(false);
    expect(connectIntegration).not.toHaveBeenCalled();
  });
});

describe("forgetAppointmentAction", () => {
  it("forgets it for the effective user", async () => {
    const result = await forgetAppointmentAction({ key: KEY, day: "2026-12-14", hour: "10:00" });
    expect(result).toEqual({ success: true });
    expect(forgetAppointment).toHaveBeenCalledWith(USER, { key: KEY, day: "2026-12-14", hour: "10:00" });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(vi.mocked(revalidatePath).mock.calls).toEqual([["/portal/productivity/board"]]);
  });

  it("refuses a day that is not a day", async () => {
    expect((await forgetAppointmentAction({ key: KEY, day: "tomorrow", hour: "10:00" })).success).toBe(false);
    expect(forgetAppointment).not.toHaveBeenCalled();
  });
});

describe("bookAppointmentAction", () => {
  const input = { key: KEY, serviceId: SERVICE, employeeId: null, day: "2026-12-14", hour: "10:00" } as const;

  it("books for the effective user", async () => {
    vi.mocked(bookAppointment).mockResolvedValueOnce({ bookingId: "b1" } as never);
    const result = await bookAppointmentAction({ ...input });
    expect(result).toEqual({ success: true, data: { bookingId: "b1" } });
    expect(bookAppointment).toHaveBeenCalledWith(USER, { ...input });
  });

  it("refuses a malformed time", async () => {
    const result = await bookAppointmentAction({ ...input, hour: "25:00" });
    expect(result.success).toBe(false);
    expect(bookAppointment).not.toHaveBeenCalled();
  });

  it("never books as somebody being impersonated", async () => {
    signedIn(true);
    expect((await bookAppointmentAction({ ...input })).success).toBe(false);
    expect(bookAppointment).not.toHaveBeenCalled();
  });

  it("hides an unexpected failure behind the generic message", async () => {
    vi.mocked(bookAppointment).mockRejectedValueOnce(new Error("socket hang up"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await bookAppointmentAction({ ...input })).toEqual({ success: false, error: "Action failed" });
  });
});

describe("getBookingDayAction", () => {
  it("refuses an id that is not the shop's", async () => {
    const result = await getBookingDayAction({ key: KEY, serviceId: "x", day: "2026-12-14" } as never);
    expect(result.success).toBe(false);
    expect(getBookingDay).not.toHaveBeenCalled();
  });
});

describe("removeIntegrationAction", () => {
  it("removes it for the effective user", async () => {
    expect((await removeIntegrationAction(KEY)).success).toBe(true);
    expect(removeIntegration).toHaveBeenCalledWith(USER, KEY);
  });
});

describe("food order actions", () => {
  const FOOD = "papa-johns-cr";

  it("places the order for the effective user at the total they confirmed", async () => {
    vi.mocked(placeFoodOrder).mockResolvedValueOnce({ orderId: "1", total: 10880, address: "Casa", payment: "cash", paymentLinked: null });
    const result = await placeFoodOrderAction({ key: FOOD, expectedTotal: 10880 });
    expect(result.success).toBe(true);
    expect(placeFoodOrder).toHaveBeenCalledWith(USER, { key: FOOD, expectedTotal: 10880 });
  });

  it("refuses a SINPE ID that is not one, before anything is sent", async () => {
    const result = await placeFoodOrderAction({ key: FOOD, expectedTotal: 10880, sinpeId: { kind: "fisica", number: "123" } });
    expect(result).toEqual({ success: false, error: "That is not a valid Cédula física number" });
    expect(placeFoodOrder).not.toHaveBeenCalled();
  });

  it("passes the SINPE ID written the way Papa John's matches it", async () => {
    vi.mocked(placeFoodOrder).mockResolvedValueOnce({ orderId: "1", total: 10880, address: "Casa", payment: "sinpe", paymentLinked: true });
    await placeFoodOrderAction({ key: FOOD, expectedTotal: 10880, sinpeId: { kind: "fisica", number: "1 2345 6789" } });
    expect(placeFoodOrder).toHaveBeenCalledWith(USER, {
      key: FOOD,
      expectedTotal: 10880,
      sinpeId: { kind: "fisica", number: "01-2345-6789" },
    });
  });

  it("never orders as somebody being impersonated", async () => {
    signedIn(true);
    const result = await placeFoodOrderAction({ key: FOOD, expectedTotal: 10880 });
    expect(result.success).toBe(false);
    expect(placeFoodOrder).not.toHaveBeenCalled();
  });

  it("validates the saved order", async () => {
    const result = await saveFoodOrderSettingsAction({
      key: FOOD,
      addressId: 7,
      lines: [{ type: "PizzaVariant", id: 185, quantity: 0 }],
      payment: "cash",
    });
    expect(result.success).toBe(false);
    expect(saveFoodOrderSettings).not.toHaveBeenCalled();
  });
});

describe("connecting with an emailed code", () => {
  const FOOD = "papa-johns-cr";

  it("asks for the code for the effective user and hands back only the sealed challenge", async () => {
    signedIn();
    vi.mocked(requestIntegrationCode).mockResolvedValueOnce({ challenge: "sealed" });
    const result = await requestIntegrationCodeAction({ key: FOOD, email: "j@example.com" });
    expect(result).toEqual({ success: true, data: { challenge: "sealed" } });
    expect(requestIntegrationCode).toHaveBeenCalledWith(USER, { key: FOOD, email: "j@example.com" });
  });

  it("confirms with the code as typed, spaces aside", async () => {
    signedIn();
    vi.mocked(confirmIntegrationCode).mockResolvedValueOnce({ status: "connected", integration: { id: "r1" } as never });
    const result = await confirmIntegrationCodeAction({ key: FOOD, code: " 123 456 ", challenge: "sealed" });
    expect(result.success).toBe(true);
    expect(confirmIntegrationCode).toHaveBeenCalledWith(USER, { key: FOOD, code: "123456", challenge: "sealed" });
  });

  it("refuses a code that is not one, and both steps while an admin impersonates", async () => {
    signedIn();
    expect((await confirmIntegrationCodeAction({ key: FOOD, code: "no!", challenge: "sealed" })).success).toBe(false);
    signedIn(true);
    expect((await requestIntegrationCodeAction({ key: FOOD, email: "j@example.com" })).success).toBe(false);
    expect((await confirmIntegrationCodeAction({ key: FOOD, code: "123456", challenge: "sealed" })).success).toBe(false);
    expect(requestIntegrationCode).not.toHaveBeenCalled();
    expect(confirmIntegrationCode).not.toHaveBeenCalled();
  });
});

describe("cancelAppointmentAction", () => {
  it("cancels for the effective user, and never while an admin impersonates", async () => {
    signedIn();
    expect(await cancelAppointmentAction({ key: KEY, day: "2026-12-14", hour: "10:00" })).toEqual({ success: true });
    expect(cancelAppointment).toHaveBeenCalledWith(USER, { key: KEY, day: "2026-12-14", hour: "10:00" });
    vi.mocked(cancelAppointment).mockClear();
    signedIn(true);
    expect((await cancelAppointmentAction({ key: KEY, day: "2026-12-14", hour: "10:00" })).success).toBe(false);
    expect(cancelAppointment).not.toHaveBeenCalled();
  });
});
