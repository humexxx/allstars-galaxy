import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/services/integrations-service", () => ({
  listUserIntegrationsCached: vi.fn(),
  bookingWindow: () => ({ first: "2026-12-20", last: "2027-02-18" }),
}));
vi.mock("@/app/actions/integrations", () => ({ cancelAppointmentAction: vi.fn() }));
vi.mock("@/lib/services/food-order-service", () => ({ getActiveFoodOrder: vi.fn() }));
vi.mock("@/lib/utils/request-today", () => ({ getRequestTimeZone: vi.fn(async () => "America/Costa_Rica") }));

import { Refusal } from "@/lib/errors/refusal";
import { getActiveFoodOrder } from "@/lib/services/food-order-service";
import { listUserIntegrationsCached } from "@/lib/services/integrations-service";
import type { UserIntegration } from "@/types/integrations";

import { DashboardHaircutCard, DashboardPizzaCard, daysAway } from "./dashboard-integrations-card";

const integration = (key: UserIntegration["key"], over: Partial<UserIntegration> = {}): UserIntegration => ({
  id: key,
  key,
  accountEmail: "j@example.com",
  connected: true,
  lastBookedAt: null,
  upcoming: [],
  createdAt: "2026-12-01T00:00:00.000Z",
  ...over,
});

const APPOINTMENT = { bookingId: "b", serviceName: "CORTE Y BARBA", employeeName: "MINOR", day: "2026-12-23", hour: "16:45", price: 11500, taskId: null };

describe("DashboardHaircutCard", () => {
  it("is drawn only when a haircut is booked", async () => {
    vi.mocked(listUserIntegrationsCached).mockResolvedValueOnce([integration("mens-barbershop-san-joaquin")]);
    expect(await DashboardHaircutCard({ userId: "u", impersonating: false })).toBeNull();
    vi.mocked(listUserIntegrationsCached).mockResolvedValueOnce([integration("mens-barbershop-san-joaquin", { upcoming: [APPOINTMENT] })]);
    expect(await DashboardHaircutCard({ userId: "u", impersonating: false })).not.toBeNull();
  });
});

describe("DashboardPizzaCard", () => {
  it("is drawn only while an order is under way, and never asks while an admin looks", async () => {
    vi.mocked(listUserIntegrationsCached).mockResolvedValue([integration("papa-johns-cr")]);
    vi.mocked(getActiveFoodOrder).mockResolvedValueOnce(null);
    expect(await DashboardPizzaCard({ userId: "u", impersonating: false })).toBeNull();

    vi.mocked(getActiveFoodOrder).mockResolvedValueOnce({ id: "1", createdAt: "2026-12-21T00:26:00.000Z", stage: "cooking", delayed: false, items: [], total: 12870, expectedAt: null, trackingUrl: null });
    const card = await DashboardPizzaCard({ userId: "u", impersonating: false });
    expect(card).not.toBeNull();
    // Opening it lands on the Current tab of the integration's page.
    expect(JSON.stringify(card?.props)).toContain("/portal/integrations/papa-johns-cr?tab=current");

    vi.mocked(getActiveFoodOrder).mockClear();
    expect(await DashboardPizzaCard({ userId: "u", impersonating: true })).toBeNull();
    expect(getActiveFoodOrder).not.toHaveBeenCalled();
  });

  it("stays away quietly when the sign-in has expired", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(listUserIntegrationsCached).mockResolvedValue([integration("papa-johns-cr")]);
    vi.mocked(getActiveFoodOrder).mockRejectedValueOnce(new Refusal("Your Papa John's sign-in has expired"));
    expect(await DashboardPizzaCard({ userId: "u", impersonating: false })).toBeNull();
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });
});

describe("daysAway", () => {
  it("says today, tomorrow, or in how many days, against the shop's today", () => {
    expect(daysAway("2026-12-20", "2026-12-20")).toBe("Today");
    expect(daysAway("2026-12-21", "2026-12-20")).toBe("Tomorrow");
    expect(daysAway("2026-12-23", "2026-12-20")).toBe("In 3 days");
    expect(daysAway("2027-01-02", "2026-12-30")).toBe("In 3 days");
  });
});
