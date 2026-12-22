import "server-only";

import { randomUUID } from "node:crypto";
import { cache } from "react";

import { and, eq, isNull, lt, or } from "drizzle-orm";

import { db } from "@/db";
import { userIntegrations } from "@/db/schema";
import { Refusal } from "@/lib/errors/refusal";
import * as papajohns from "@/lib/integrations/papajohns-client";
import type { IntegrationKey } from "@/lib/integrations/catalog";
import { definition, openCredentials, readStoredSignIn, storedSignIn } from "@/lib/services/integrations-service";
import { sealSecret } from "@/lib/integrations/secret-box";
import {
  MAX_FOOD_FAVORITES,
  type FoodOrderSettingsData,
  type PlaceFoodOrderData,
  type QuoteFoodOrderData,
  type RemoveFoodFavoriteData,
  type SaveFoodFavoriteData,
} from "@/schemas/integrations";
import type {
  ActiveFoodOrder,
  FoodFavorite,
  FoodOrderConfirmation,
  FoodOrderQuote,
  FoodOrderSettings,
  FoodOrderSetup,
  FoodOrderStage,
  FoodPoints,
  PastFoodOrder,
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

const EMPTY: FoodOrderSettings = { addressId: null, lines: [], payment: "cash", favorites: [] };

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
    payment: r.payment === "card" || r.payment === "sinpe" ? r.payment : "cash",
    favorites: readFavorites((raw as { favorites?: unknown }).favorites),
  };
}

const isLine = (l: unknown): l is FoodOrderSettings["lines"][number] => {
  const x = l as FoodOrderSettings["lines"][number] | null;
  return (
    !!x &&
    ["PizzaVariant", "ComplementVariant", "Complement"].includes(x.type) &&
    Number.isInteger(x.id) &&
    Number.isInteger(x.quantity) &&
    x.quantity > 0
  );
};

function readFavorites(raw: unknown): FoodFavorite[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((f): FoodFavorite[] => {
    if (!f || typeof f !== "object") return [];
    const { id, name, lines } = f as Record<string, unknown>;
    if (typeof id !== "string" || typeof name !== "string" || !Array.isArray(lines)) return [];
    const kept = lines.filter(isLine);
    return kept.length ? [{ id, name, lines: kept }] : [];
  });
}

/**
 * Opens the stored sign-in and renews it into a session, once per request:
 * a page reads its order, points and history in parallel, and three renewals
 * of one refresh token at once would race a pool that rotates its tokens.
 */
const signIn = cache(signInOnce);

/** A stored session token is used only while it has this long left, so it outlasts the request. */
const SESSION_MARGIN_MS = 5 * 60_000;

type SignedIn = {
  p: PapaJohnsProvider;
  rowId: string;
  lastOrderedAt: Date | null;
  settings: FoodOrderSettings;
  session: papajohns.PapaJohnsSession;
  /** The session is a stored token, not one renewed by this request. */
  reused: boolean;
};

async function signInOnce(userId: string, key: IntegrationKey, renew = false): Promise<SignedIn> {
  const p = provider(key);
  const { row, email, password } = await openCredentials(userId, key);
  const stored = readStoredSignIn(password);
  if (!stored) throw new Refusal("Papa John's now signs in with a code sent to your email. Connect your account again");
  const base = { p, rowId: row.id, lastOrderedAt: row.lastBookedAt, settings: readSettings(row.settings) };
  if (!renew && stored.idToken && stored.idTokenExpiresAt && stored.idTokenExpiresAt - SESSION_MARGIN_MS > Date.now()) {
    return { ...base, reused: true, session: { idToken: stored.idToken, email: email.trim().toLowerCase() } };
  }
  const { session, refreshToken } = await papajohns.refreshSession(p.cognitoClientId, stored.refreshToken, email);
  const next = storedSignIn(refreshToken ?? stored.refreshToken, stored.username, session.idToken);
  if (refreshToken || next.idToken) {
    // Best-effort: losing this write costs a renewal (or, rotated, a new code) next time, never this order.
    // Two requests renewing at once each have a working session; the first write wins the compare below.
    try {
      await db
        .update(userIntegrations)
        .set({ credentialsSealed: sealSecret(JSON.stringify(next)), updatedAt: new Date() })
        // Only over the sign-in just read: a disconnect or reconnect meanwhile wins.
        .where(and(eq(userIntegrations.id, row.id), eq(userIntegrations.credentialsSealed, row.credentialsSealed ?? "")));
    } catch (err) {
      console.error("[integrations] could not keep the renewed sign-in:", err);
    }
  }
  return { ...base, reused: false, session };
}

/**
 * Runs `read` with the owner's session. A stored token Papa John's revoked
 * before it expired is renewed once and the read tried again, rather than
 * failing every request until the token would have run out.
 */
async function withSignIn<T>(userId: string, key: IntegrationKey, read: (signedIn: SignedIn) => Promise<T>): Promise<T> {
  const signedIn = await signIn(userId, key);
  try {
    return await read(signedIn);
  } catch (err) {
    if (!signedIn.reused || !(err instanceof papajohns.PapaJohnsAuthError)) throw err;
    return read(await signIn(userId, key, true));
  }
}

/** The saved address, falling back to the account's first one. */
function pickAddress(addresses: papajohns.PapaJohnsAddress[], id: number | null): papajohns.PapaJohnsAddress | null {
  return addresses.find((a) => a.id === id) ?? addresses[0] ?? null;
}

/** Addresses, the saved order, the store that delivers and its menu, read with the owner's account. */
export async function getFoodOrderSetup(userId: string, key: IntegrationKey): Promise<FoodOrderSetup> {
  return withSignIn(userId, key, async ({ p, settings, session }) => {
    const addresses = await papajohns.getAddresses(p.apiBase, session);
    const address = pickAddress(addresses, settings.addressId);
    const store = address ? await papajohns.getDeliveryStore(p.apiBase, address) : null;
    const menu = store ? await papajohns.getMenu(p.apiBase, store.id) : [];
    return {
      addresses: addresses.map(({ id, label, textAddress, latitude, longitude }) => ({ id, label, textAddress, latitude, longitude })),
      settings: { ...settings, addressId: address?.id ?? null },
      store: store
        ? {
            name: store.name,
            open: store.deliveryOpen,
            waitMinutes: store.deliveryWaitMinutes,
            cash: store.acceptsCash,
            card: store.acceptsCardOnDelivery,
            sinpe: store.acceptsSinpe,
            phone: store.phone,
            address: store.address,
            latitude: store.latitude,
            longitude: store.longitude,
            hours: store.deliveryHours,
          }
        : null,
      menu: menu.map(({ productId, name, category, options }) => ({ productId, name, category, options })),
    };
  });
}

export async function saveFoodOrderSettings(userId: string, data: FoodOrderSettingsData): Promise<FoodOrderSettings> {
  provider(data.key);
  const { row } = await openCredentials(userId, data.key);
  // The favourites ride along in the same jsonb: a save of the usual order keeps them.
  return changeSettings(row.id, (current) => ({
    addressId: data.addressId,
    lines: data.lines,
    payment: data.payment,
    favorites: current.favorites,
  }));
}

/**
 * Changes the row's settings under a row lock: read, change, write, in one
 * transaction. Two saves at once (two tabs, two devices) otherwise both read
 * the same jsonb and the second write drops the first's change. `change`
 * returning null writes nothing.
 */
async function changeSettings(
  rowId: string,
  change: (current: FoodOrderSettings) => FoodOrderSettings | null
): Promise<FoodOrderSettings> {
  return db.transaction(async (tx) => {
    const [locked] = await tx
      .select({ settings: userIntegrations.settings })
      .from(userIntegrations)
      .where(eq(userIntegrations.id, rowId))
      .for("update");
    const current = readSettings(locked?.settings);
    const next = change(current);
    if (!next) return current;
    await tx.update(userIntegrations).set({ settings: next, updatedAt: new Date() }).where(eq(userIntegrations.id, rowId));
    return next;
  });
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
async function prepare(userId: string, key: IntegrationKey, order?: Omit<FoodOrderSettings, "favorites">): Promise<Prepared> {
  return withSignIn(userId, key, async (signedIn) => {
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
    if (settings.payment === "sinpe" && !store.acceptsSinpe) throw new Refusal(`${store.name} does not take SINPE Móvil`);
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
  });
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
  const sinpe = prepared.quote.payment === "sinpe";
  if (sinpe && !data.sinpeId) throw new Refusal("Enter the ID you paid with, so Papa John's can match your SINPE transfer");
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

  let paymentLinked: boolean | null = null;
  if (sinpe && data.sinpeId) {
    const { number } = data.sinpeId;
    paymentLinked = placed.orderId
      ? await papajohns.notifySinpePayment(prepared.p.apiBase, prepared.session, placed.orderId, number).then(
          () => true,
          (err: unknown) => {
            console.error("[papajohns] SINPE payment not linked:", err instanceof Error ? err.message : "unknown error");
            return false;
          }
        )
      : false;
  }

  return {
    orderId: placed.orderId,
    total: placed.total ?? prepared.cart.total,
    address: prepared.address.textAddress,
    payment: prepared.quote.payment,
    paymentLinked,
  };
}

/**
/**
 * Keeps an order by name, newest first. A favourite with the same name is
 * replaced rather than doubled; past MAX_FOOD_FAVORITES the account removes
 * one first.
 */
export async function saveFoodFavorite(userId: string, data: SaveFoodFavoriteData): Promise<FoodFavorite[]> {
  provider(data.key);
  const { row } = await openCredentials(userId, data.key);
  const saved = await changeSettings(row.id, (current) => {
    const others = current.favorites.filter((f) => f.name.toLocaleLowerCase() !== data.name.toLocaleLowerCase());
    if (others.length >= MAX_FOOD_FAVORITES) {
      throw new Refusal(`You keep ${MAX_FOOD_FAVORITES} favourites at most. Remove one first`);
    }
    return { ...current, favorites: [{ id: randomUUID(), name: data.name, lines: data.lines }, ...others] };
  });
  return saved.favorites;
}

export async function removeFoodFavorite(userId: string, data: RemoveFoodFavoriteData): Promise<FoodFavorite[]> {
  provider(data.key);
  const { row } = await openCredentials(userId, data.key);
  const saved = await changeSettings(row.id, (current) => {
    const favorites = current.favorites.filter((f) => f.id !== data.id);
    return favorites.length === current.favorites.length ? null : { ...current, favorites };
  });
  return saved.favorites;
}

const CATEGORY_NAME: Record<string, string> = { pizza: "A pizza", side: "A side", dessert: "A dessert", drink: "A drink" };

/**
 * What a reward is, in words: its menu item's product and option from the
 * store's menu ("Brownie · 4 unidades"), else its own name when it is one
 * ("Brownie 4 unidades"), else its category with whatever name it has.
 */
export function rewardName(reward: papajohns.PapaJohnsReward, menu: FoodOrderSetup["menu"]): string {
  if (reward.item) {
    for (const product of menu) {
      const option = product.options.find((o) => o.type === reward.item?.type && o.id === reward.item.id);
      if (option) return option.label ? `${product.name} · ${option.label}` : product.name;
    }
  }
  const named = reward.name && !/^\d/.test(reward.name);
  if (named) return reward.name;
  const kind = CATEGORY_NAME[reward.category] ?? "A reward";
  return reward.name ? `${kind} · ${reward.name}` : kind;
}

/** How many rewards the points card names: the ones just reached and the next ones. */
const REWARDS_SHOWN = 3;

/**
 * The Papa Points the saved order earns, priced at the store that delivers
 * to its address right now, or `null` when there is no saved order to price.
 */
export async function getUsualOrderPoints(userId: string, key: IntegrationKey): Promise<number | null> {
  return withSignIn(userId, key, async ({ p, settings, session }) => {
    if (!settings.lines.length) return null;
    const addresses = await papajohns.getAddresses(p.apiBase, session);
    const address = pickAddress(addresses, settings.addressId);
    const store = address ? await papajohns.getDeliveryStore(p.apiBase, address) : null;
    if (!store) return null;
    return (await papajohns.priceCart(p.apiBase, store.id, settings.lines)).pointsToEarn || null;
  });
}

/**
 * The account's Papa Points and the rewards around them: the dearest ones it
 * can already have, then the next it is saving for, at most three.
 */
export async function getFoodPoints(
  userId: string,
  key: IntegrationKey,
  menu: FoodOrderSetup["menu"] = [],
  { all = false }: { all?: boolean } = {}
): Promise<FoodPoints> {
  return withSignIn(userId, key, async ({ p, session }) => {
    const [points, rewards] = await Promise.all([
      papajohns.getPoints(p.apiBase, session),
      papajohns.getRewards(p.apiBase, session).catch((): papajohns.PapaJohnsReward[] => []),
    ]);
    const reached = rewards.filter((r) => r.points <= points.total);
    const ahead = rewards.filter((r) => r.points > points.total);
    // The points tab lists them all, cheapest first; the side card the few around the balance.
    const shown = all ? rewards : [...reached.slice(-1), ...ahead].slice(0, REWARDS_SHOWN);
    return {
      total: points.total,
      pending: points.pending,
      rewards: shown.map((r) => ({ id: r.id, name: rewardName(r, menu), points: r.points, image: r.image })),
    };
  });
}

/** What the history tab lists at most: the first page of the account's orders. */
/** How many of the account's orders the history reads. */
export const FOOD_ORDERS_SHOWN = 20;
const ORDERS_SHOWN = FOOD_ORDERS_SHOWN;

/**
 * The account's orders at Papa John's, newest first, from its own record;
 * nothing is stored. The history list leaves out an order the store has not
 * closed (one delivered and eaten stayed "prepared"), so the orders still
 * listed as under way are read too and merged in, each once.
 */
export async function getPastFoodOrders(userId: string, key: IntegrationKey): Promise<PastFoodOrder[]> {
  return withSignIn(userId, key, async ({ p, session }) => {
    const [past, open] = await Promise.all([
      papajohns.getPastOrders(p.apiBase, session),
      papajohns.getActiveOrders(p.apiBase, session).catch((): papajohns.PapaJohnsPastOrder[] => []),
    ]);
    const seen = new Set(past.map((o) => o.id));
    return [...past, ...open.filter((o) => !seen.has(o.id))]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, ORDERS_SHOWN)
      .map(({ id, createdAt, total, status, items }) => ({ id, createdAt, total, status, items }));
  });
}

/**
 * Papa John's own words for where an order stands (its site's status list),
 * and the stage each is shown as. Anything not here is over (fulfilled,
 * failed, canceled, payment_failed) or not an order under way.
 */
const STAGES: Record<string, FoodOrderStage> = {
  created: "received",
  approved: "received",
  pending_online_payment: "received",
  creation_scheduled: "scheduled",
  for_later: "scheduled",
  cooking: "cooking",
  prepared: "cooking",
  kitchen_delay: "cooking",
  ready: "ready",
  in_transit: "on-the-way",
};

/** The delivery service's words for a trip that is over, and for one on the road. */
const DELIVERY_OVER = new Set(["delivered", "canceled", "cancelled", "failed", "returned", "rejected"]);
const DELIVERY_ON_ROAD = new Set(["picked_up", "on_route", "in_route", "in_transit", "dispatched", "delivering", "on_the_way"]);

/**
 * How long past its promised time an order is still shown as under way. The
 * store does not always close it: an order eaten hours ago stayed "prepared".
 */
const STALE_AFTER_PROMISE_MS = 2 * 60 * 60_000;
const DEFAULT_PROMISE_MINUTES = 45;

/**
 * The account's latest order still under way, or null: what the dashboard
 * shows. The delivery service's state wins over the store's status (it says
 * "delivered" while the store's stays "prepared"), and an order long past
 * its promised time is over whatever either says.
 */
export async function getActiveFoodOrder(
  userId: string,
  key: IntegrationKey,
  now: Date = new Date()
): Promise<ActiveFoodOrder | null> {
  return withSignIn(userId, key, async ({ p, session }) => {
    const orders = await papajohns.getActiveOrders(p.apiBase, session);
    for (const order of orders) {
      if (DELIVERY_OVER.has(order.deliveryState)) continue;
      const promised = (order.promiseMinutes ?? DEFAULT_PROMISE_MINUTES) * 60_000;
      if (now.getTime() - Date.parse(order.createdAt) > promised + STALE_AFTER_PROMISE_MS) continue;
      const stage = DELIVERY_ON_ROAD.has(order.deliveryState) ? "on-the-way" : STAGES[order.status];
      if (!stage) continue;
      return {
        id: order.id,
        createdAt: order.createdAt,
        stage,
        delayed: order.status === "kitchen_delay",
        items: order.items,
        total: order.total,
        expectedAt: order.promiseMinutes ? new Date(Date.parse(order.createdAt) + order.promiseMinutes * 60_000).toISOString() : null,
        trackingUrl: order.trackingUrl,
      };
    }
    return null;
  });
}
