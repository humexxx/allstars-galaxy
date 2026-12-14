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
  /** Bookings made from here that are still ahead, soonest first. */
  upcoming: UpcomingAppointment[];
  createdAt: string;
};

/** What the app remembers of a booking it made. The shop's own record is the truth. */
export type UpcomingAppointment = {
  bookingId: string | null;
  serviceName: string;
  employeeName: string | null;
  day: string;
  hour: string;
  price: number;
  /** The task written on that day's board, when the account has the board. */
  taskId: string | null;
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
  /** Whether a task for it was written on that day's board. */
  onBoard: boolean;
};

/** A line of a Papa John's order: a pizza size and crust, or a side, by its menu id. */
export type FoodOrderLine = {
  type: "PizzaVariant" | "ComplementVariant" | "Complement";
  id: number;
  quantity: number;
};

/** What the Papa John's integration remembers: the usual order and where it goes. */
export type FoodOrderSettings = {
  addressId: number | null;
  lines: FoodOrderLine[];
  payment: "cash" | "card";
};

export type FoodOrderAddress = { id: number; label: string; textAddress: string };

export type FoodMenuOption = { type: FoodOrderLine["type"]; id: number; label: string; price: number };

export type FoodMenuProduct = { productId: number; name: string; category: string; options: FoodMenuOption[] };

/** Everything the order card needs, read with the owner's account. */
export type FoodOrderSetup = {
  addresses: FoodOrderAddress[];
  settings: FoodOrderSettings;
  /** The store that delivers to the chosen address, or null when none does. */
  store: { name: string; open: boolean; waitMinutes: number | null; cash: boolean; card: boolean } | null;
  menu: FoodMenuProduct[];
};

/** The order priced at the store, as the confirmation shows it. */
export type FoodOrderQuote = {
  lines: (FoodOrderLine & { name: string; detail: string; total: number })[];
  subtotal: number;
  delivery: number;
  discount: number;
  total: number;
  storeName: string;
  address: string;
  payment: FoodOrderSettings["payment"];
  waitMinutes: number | null;
};

export type FoodOrderConfirmation = { orderId: string | null; total: number; address: string };
