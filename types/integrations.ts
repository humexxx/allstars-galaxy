import type { userIntegrations } from "@/db/schema";
import type { DeliveryHours } from "@/lib/integrations/store-hours";
import type { IntegrationKey } from "@/lib/integrations/catalog";
import type { UpcomingAppointmentData } from "@/schemas/integrations";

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

/**
 * What the app remembers of a booking it made. The shop's own record is the
 * truth. `taskId` is the task written on that day's board, when the account
 * has the board.
 */
export type UpcomingAppointment = UpcomingAppointmentData;

/**
 * An appointment the shop has on record for the account that is over: its
 * time has passed, or it was cancelled. Read from the shop, never stored.
 */
export type PastAppointment = {
  id: string;
  day: string;
  hour: string;
  /** The shop's names for what was booked; empty when it kept none. */
  services: string[];
  /** Who cut, when a barber was chosen and the shop still lists them. */
  barber: string | null;
  /** Booked for whichever barber was free: the shop does not record who it was. */
  anyBarber: boolean;
  /** How it ended, when the shop says it did not happen. */
  cancelled: "by-you" | "late" | "by-shop" | null;
};

/** A code confirmed: connected, or wrong with tries left (a new sealed challenge to answer). */
export type ConfirmCodeResult =
  | { status: "connected"; integration: UserIntegration }
  | { status: "wrong-code"; challenge: string };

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

/** An order kept by name, to order again in one step or make the usual one. */
export type FoodFavorite = { id: string; name: string; lines: FoodOrderLine[] };

/** What the Papa John's integration remembers: the usual order, where it goes, the favourites. */
export type FoodOrderSettings = {
  addressId: number | null;
  lines: FoodOrderLine[];
  /** At the door in cash or by card, or by SINPE Móvil from the owner's bank app. */
  payment: "cash" | "card" | "sinpe";
  favorites: FoodFavorite[];
};

/** A delivery address; its coordinates place it on the map. */
export type FoodOrderAddress = { id: number; label: string; textAddress: string; latitude: number; longitude: number };

/** The account's Papa Points and the rewards nearest to them, cheapest first. */
export type FoodPoints = {
  total: number;
  pending: number;
  rewards: { id: number; name: string; points: number; image: string | null }[];
};

/** Where an order under way stands, in the order Papa John's moves it along. */
export type FoodOrderStage = "received" | "cooking" | "ready" | "on-the-way" | "scheduled";

/** An order under way at Papa John's: where it stands and when it was made. */
export type ActiveFoodOrder = {
  id: string;
  createdAt: string;
  stage: FoodOrderStage;
  /** The kitchen said it is running late. */
  delayed: boolean;
  items: { name: string; quantity: number }[];
  total: number | null;
  /** When the store promised it by: the order time plus its promise. */
  expectedAt: string | null;
  /** The delivery service's page following the courier. */
  trackingUrl: string | null;
};

/** A past order at Papa John's, wherever it was placed. */
export type PastFoodOrder = {
  id: string;
  createdAt: string;
  total: number | null;
  status: string;
  items: { name: string; quantity: number }[];
};

export type FoodMenuOption = { type: FoodOrderLine["type"]; id: number; label: string; price: number };

export type FoodMenuProduct = { productId: number; name: string; category: string; options: FoodMenuOption[] };

/** Everything the order card needs, read with the owner's account. */
export type FoodOrderSetup = {
  addresses: FoodOrderAddress[];
  settings: FoodOrderSettings;
  /** The store that delivers to the chosen address, or null when none does. */
  store: {
    name: string;
    open: boolean;
    waitMinutes: number | null;
    cash: boolean;
    card: boolean;
    sinpe: boolean;
    phone: string;
    address: string;
    latitude: number;
    longitude: number;
    hours: DeliveryHours[];
  } | null;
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

export type FoodOrderConfirmation = {
  orderId: string | null;
  total: number;
  address: string;
  payment: FoodOrderSettings["payment"];
  /** SINPE only: whether Papa John's took the ID to match the transfer; null when paid at the door. */
  paymentLinked: boolean | null;
};
