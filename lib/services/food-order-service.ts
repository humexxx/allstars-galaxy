import "server-only";

import { and, eq, isNull, lt, or } from "drizzle-orm";

import { db } from "@/db";
import { userIntegrations } from "@/db/schema";
import { Refusal } from "@/lib/errors/refusal";
import * as papajohns from "@/lib/integrations/papajohns-client";
import type { IntegrationKey } from "@/lib/integrations/catalog";
import { definition, openCredentials, readStoredSignIn } from "@/lib/services/integrations-service";
import { sealSecret } from "@/lib/integrations/secret-box";
import type { FoodOrderSettingsData, PlaceFoodOrderData, QuoteFoodOrderData } from "@/schemas/integrations";
import type {
  FoodOrderConfirmation,
  FoodOrderQuote,
  FoodOrderSettings,
  FoodOrderSetup,
} from "@/types/integrations";

/**
 * The Papa John's integration: one saved order (pizzas, sides, the address it
 * goes to and how it is paid at the door), priced live at the store that
 * delivers there, and placed with the owner's own account.
 *
 * Placing is fail-closed: it needs `PAPAJOHNS_ORDERS_ENABLED=true` on the
 * server, so a copy of the app that is only being tried out can price and
 * confirm an order but never send one.
 */

/** How long after an order was sent the same account may not send another. */
export const ORDER_COOLDOWN_MS = 2 * 60_000;

type PapaJohnsProvider = Extract<ReturnType<typeof definition>["provider"], { kind: "papajohns-order" }>;

const EMPTY: FoodOrderSettings = { addressId: null, lines: [], payment: "cash" };

function provider(key: IntegrationKey): PapaJohnsProvider {
  const p = definition(key).provider;
  if (p.kind !== "papajohns-order") throw new Refusal("This integration does not take food orders");
  return p;
}

export function ordersEnabled(): boolean {
  return process.env.PAPAJOHNS_ORDERS_ENABLED === "true";
}

/** The stored settings, or the empty order when there are none or they no longer parse. */
export function readSettings(raw: unknown): FoodOrderSettings {
  if (!raw || typeof raw !== "object") return EMPTY;
  const r = raw as Partial<FoodOrderSettings>;
  const lines = Array.isArray(r.lines)
    ? r.lines.filter(
        (l): l is FoodOrderSettings["lines"][number] =>
          !!l &&
          ["PizzaVariant", "ComplementVariant", "Complement"].includes(l.type) &&
          Number.isInteger(l.id) &&
          Number.isInteger(l.quantity) &&
          l.quantity > 0
      )
    : [];
  return {
    addressId: typeof r.addressId === "number" ? r.addressId : null,
    lines,
    payment: r.payment === "card" ? "card" : "cash",
  };
}

async function signIn(userId: string, key: IntegrationKey): Promise<{
  p: PapaJohnsProvider;
  rowId: string;
  lastOrderedAt: Date | null;
  settings: FoodOrderSettings;
  session: papajohns.PapaJohnsSession;
}> {
  const p = provider(key);
  const { row, email, password } = await openCredentials(userId, key);
  const stored = readStoredSignIn(password);
  if (!stored) throw new Refusal("Papa John's now signs in with a code sent to your email. Connect your account again");
  const { session, refreshToken } = await papajohns.refreshSession(p.cognitoClientId, stored.refreshToken, email);
  if (refreshToken) {
    // Best-effort: losing this write costs a new code next time, never this order.
    try {
      await db
        .update(userIntegrations)
        .set({ credentialsSealed: sealSecret(JSON.stringify({ ...stored, refreshToken })), updatedAt: new Date() })
        // Only over the sign-in just read: a disconnect or reconnect meanwhile wins.
        .where(and(eq(userIntegrations.id, row.id), eq(userIntegrations.credentialsSealed, row.credentialsSealed ?? "")));
    } catch (err) {
      console.error("[integrations] could not keep the rotated sign-in:", err);
    }
  }
  return { p, rowId: row.id, lastOrderedAt: row.lastBookedAt, settings: readSettings(row.settings), session };
}

/** The saved address, falling back to the account's first one. */
function pickAddress(addresses: papajohns.PapaJohnsAddress[], id: number | null): papajohns.PapaJohnsAddress | null {
  return addresses.find((a) => a.id === id) ?? addresses[0] ?? null;
}

/** Addresses, the saved order, the store that delivers and its menu, read with the owner's account. */
export async function getFoodOrderSetup(userId: string, key: IntegrationKey): Promise<FoodOrderSetup> {
  const { p, settings, session } = await signIn(userId, key);
  const addresses = await papajohns.getAddresses(p.apiBase, session);
  const address = pickAddress(addresses, settings.addressId);
  const store = address ? await papajohns.getDeliveryStore(p.apiBase, address) : null;
  const menu = store ? await papajohns.getMenu(p.apiBase, store.id) : [];
  return {
    addresses: addresses.map(({ id, label, textAddress }) => ({ id, label, textAddress })),
    settings: { ...settings, addressId: address?.id ?? null },
    store: store
      ? {
          name: store.name,
          open: store.deliveryOpen,
          waitMinutes: store.deliveryWaitMinutes,
          cash: store.acceptsCash,
          card: store.acceptsCardOnDelivery,
        }
      : null,
    menu: menu.map(({ productId, name, category, options }) => ({ productId, name, category, options })),
  };
}

export async function saveFoodOrderSettings(userId: string, data: FoodOrderSettingsData): Promise<FoodOrderSettings> {
  provider(data.key);
  const { row } = await openCredentials(userId, data.key);
  const settings: FoodOrderSettings = { addressId: data.addressId, lines: data.lines, payment: data.payment };
  await db.update(userIntegrations).set({ settings, updatedAt: new Date() }).where(eq(userIntegrations.id, row.id));
  return settings;
}

type Prepared = {
  quote: FoodOrderQuote;
  rowId: string;
  lastOrderedAt: Date | null;
  p: PapaJohnsProvider;
  session: papajohns.PapaJohnsSession;
  store: papajohns.PapaJohnsStore;
  address: papajohns.PapaJohnsAddress;
  cart: papajohns.PricedCart;
};

/** Prices the saved order, or `order` in its place when it is changed for this time only. */
async function prepare(userId: string, key: IntegrationKey, order?: FoodOrderSettings): Promise<Prepared> {
  const signedIn = await signIn(userId, key);
  const { p, rowId, lastOrderedAt, session } = signedIn;
  const settings = order ?? signedIn.settings;
  if (!settings.lines.length) throw new Refusal("Set up your usual order first");
  const addresses = await papajohns.getAddresses(p.apiBase, session);
  const address = addresses.find((a) => a.id === settings.addressId);
  if (!address) throw new Refusal("Your saved address is no longer on your Papa John's account. Pick one again");
  const store = await papajohns.getDeliveryStore(p.apiBase, address);
  if (!store) throw new Refusal("No Papa John's delivers to that address right now");
  if (!store.deliveryOpen) throw new Refusal(`${store.name} is not delivering right now`);
  if (settings.payment === "cash" && !store.acceptsCash) throw new Refusal(`${store.name} does not take cash at the door`);
  if (settings.payment === "card" && !store.acceptsCardOnDelivery) {
    throw new Refusal(`${store.name} does not bring a card machine. Pick cash`);
  }
  const cart = await papajohns.priceCart(p.apiBase, store.id, settings.lines);
  return {
    rowId,
    lastOrderedAt,
    p,
    session,
    store,
    address,
    cart,
    quote: {
      lines: cart.lines.map(({ type, id, quantity, name, detail, total }) => ({ type, id, quantity, name, detail, total })),
      subtotal: cart.subtotal,
      delivery: cart.delivery,
      discount: cart.discount,
      total: cart.total,
      storeName: store.name,
      address: address.textAddress,
      payment: settings.payment,
      waitMinutes: store.deliveryWaitMinutes,
    },
  };
}

/** The order priced right now, for the owner to confirm. Sends nothing. */
export async function quoteFoodOrder(userId: string, data: QuoteFoodOrderData): Promise<FoodOrderQuote> {
  return (await prepare(userId, data.key, data.order)).quote;
}

/**
 * Prices the order again and places it only at the total the owner saw: a
 * price that moved in between is a refusal, never a surprise charge.
 *
 * The row is stamped before the order leaves, and only while no order left
 * in the last `ORDER_COOLDOWN_MS`: a second click, a second tab or a retry
 * after an unconfirmed order cannot send it twice. A plain refusal from Papa
 * John's puts the stamp back; an unconfirmed order keeps it.
 */
export async function placeFoodOrder(
  userId: string,
  data: PlaceFoodOrderData,
  now: Date = new Date()
): Promise<FoodOrderConfirmation> {
  if (!ordersEnabled()) {
    throw new Refusal("Ordering is switched off on this server (PAPAJOHNS_ORDERS_ENABLED). Nothing was sent");
  }
  const prepared = await prepare(userId, data.key, data.order);
  if (prepared.cart.total !== data.expectedTotal) {
    throw new Refusal("The price changed since you confirmed it. Check the new total and confirm again");
  }
  const user = await papajohns.getMe(prepared.p.apiBase, prepared.session);
  if (!user.phone) throw new Refusal("Your Papa John's account has no phone number. Add one on papajohns.cr first");

  const claimed = await db
    .update(userIntegrations)
    .set({ lastBookedAt: now, updatedAt: now })
    .where(
      and(
        eq(userIntegrations.id, prepared.rowId),
        or(
          isNull(userIntegrations.lastBookedAt),
          lt(userIntegrations.lastBookedAt, new Date(now.getTime() - ORDER_COOLDOWN_MS))
        )
      )
    )
    .returning({ id: userIntegrations.id });
  if (!claimed.length) {
    throw new Refusal("An order left this account less than two minutes ago. Check papajohns.cr before ordering again");
  }

  let placed: papajohns.PlacedOrder;
  try {
    placed = await papajohns.placeOrder(prepared.p.apiBase, {
      session: prepared.session,
      user,
      store: prepared.store,
      address: prepared.address,
      cart: prepared.cart,
      paymentMethod: prepared.quote.payment,
    });
  } catch (err) {
    if (err instanceof Refusal && !(err instanceof papajohns.OrderUnconfirmed)) {
      await db
        .update(userIntegrations)
        .set({ lastBookedAt: prepared.lastOrderedAt, updatedAt: now })
        .where(eq(userIntegrations.id, prepared.rowId));
    }
    throw err;
  }

  return { orderId: placed.orderId, total: placed.total ?? prepared.cart.total, address: prepared.address.textAddress };
}
