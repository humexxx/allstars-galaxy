import type { userIntegrations } from "@/db/schema";
import type { IntegrationKey } from "@/lib/integrations/catalog";

export type UserIntegrationRow = typeof userIntegrations.$inferSelect;

/**
 * An integration the account added, as the browser sees it: never the sealed
 * credential, only whether there is one and whose account it is.
 */
export type UserIntegration = {
  id: string;
  key: IntegrationKey;
  accountEmail: string | null;
  connected: boolean;
  lastBookedAt: string | null;
  createdAt: string;
};

export type BookingServiceOption = {
  id: string;
  name: string;
  category: string;
  minutes: number;
  price: number;
};

export type BookingEmployeeOption = { id: string; name: string };

export type BookingSlot = { hour: string; price: number };

/** One day at the shop: every open time, and each barber's own. A barber with none is off or full. */
export type BookingDay = {
  slots: BookingSlot[];
  barbers: (BookingEmployeeOption & { slots: BookingSlot[] })[];
};

export type BookingConfirmation = {
  bookingId: string | null;
  serviceName: string;
  employeeName: string | null;
  day: string;
  hour: string;
  price: number;
};
