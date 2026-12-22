import "server-only";

import { Refusal } from "@/lib/errors/refusal";
import type { DeliveryHours } from "@/lib/integrations/store-hours";

/**
 * Papa John's Costa Rica (papajohns.cr). There is no published API: these
 * are the calls its own web app makes (read from its bundle, December 2026),
 * so a change on their side shows up here as a `PapaJohnsError`.
 *
 *   POST /v1/users/sign_in { email }                  the account's username
 *   Cognito InitiateAuth CUSTOM_AUTH                  emails a code → Session
 *   Cognito RespondToAuthChallenge (the code)         → IdToken, RefreshToken
 *   Cognito InitiateAuth REFRESH_TOKEN_AUTH           a new IdToken, no code
 *   GET  /v1/users/me                                 name, email, phone   (Bearer IdToken)
 *   GET  /v1/addresses                                the account's saved addresses
 *   GET  /v1/users/me                                 its Papa Points (`total_points`)
 *   GET  /v1/loyalties                                the rewards points buy
 *   GET  /v1/orders?page=1                            its past orders (`page` is the list)
 *   GET  /v1/orders/active                            the ones still under way
 *   GET  /v1/stores/delivery?latitude&longitude&…     the store that delivers there
 *   GET  /v1/prices?store_id&dispatch_method          the store's menu, with prices
 *   POST /v1/shopping_carts/prices                    a cart priced: subtotal, delivery, total
 *   POST /v1/orders                                   the order → a job token
 *   GET  /v1/orders_job                               polled (204 while pending) → the order
 *
 * The site's own dispatch method names differ between calls: the cart says
 * `pj_delivery`, the menu says `delivery`.
 */
const COGNITO = "https://cognito-idp.us-east-1.amazonaws.com/";
const TIMEOUT_MS = 15_000;
const POLL_INTERVAL_MS = 1_000;
const POLL_TIMEOUT_MS = 60_000;

export class PapaJohnsError extends Error {}

/** Papa John's refused the session token: renewing it may fix the call. */
export class PapaJohnsAuthError extends PapaJohnsError {}

/**
 * The order was sent and Papa John's never said whether it took it. The owner
 * has to read this: ordering again could send it twice.
 */
export class OrderUnconfirmed extends Refusal {
  constructor() {
    super("Papa John's did not confirm the order, so it may have gone through. Check papajohns.cr before ordering again");
  }
}

export type PapaJohnsSession = { idToken: string; email: string };

export type PapaJohnsAddress = {
  id: number;
  label: string;
  textAddress: string;
  latitude: number;
  longitude: number;
  commune: string;
  region: string;
  apartmentDetails: string;
  dispatchNote: string;
};

export type PapaJohnsStore = {
  id: number;
  name: string;
  deliveryOpen: boolean;
  deliveryWaitMinutes: number | null;
  /** Whether the store takes cash at the door (`cash`) and a card machine at the door (`credit`). */
  acceptsCash: boolean;
  acceptsCardOnDelivery: boolean;
  acceptsSinpe: boolean;
  phone: string;
  address: string;
  latitude: number;
  longitude: number;
  /** When it delivers, weekday by weekday, in the store's own clock. */
  deliveryHours: DeliveryHours[];
};

export type MenuItemType = "PizzaVariant" | "ComplementVariant" | "Complement";

export type PapaJohnsMenuOption = {
  type: MenuItemType;
  id: number;
  /** "Medium · Traditional" for a pizza, the variant's own name otherwise. */
  label: string;
  price: number;
};

export type PapaJohnsMenuProduct = {
  productId: number;
  name: string;
  category: string;
  options: PapaJohnsMenuOption[];
};

export type CartLine = { type: MenuItemType; id: number; quantity: number };

export type PricedLine = CartLine & { name: string; detail: string; total: number };

export type PricedCart = {
  lines: PricedLine[];
  subtotal: number;
  delivery: number;
  discount: number;
  total: number;
  currency: string;
  /** The Papa Points this cart earns once delivered. */
  pointsToEarn: number;
};

export type PlacedOrder = { orderId: string | null; total: number | null };

type Raw = Record<string, unknown>;

const str = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const num = (v: unknown): number => {
  const n = typeof v === "string" ? Number(v) : v;
  return typeof n === "number" && Number.isFinite(n) ? n : 0;
};
const obj = (v: unknown): Raw | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Raw) : null);
const list = (v: unknown): Raw[] => (Array.isArray(v) ? v.flatMap((x) => (obj(x) ? [x as Raw] : [])) : []);

/** `PAPAJOHNS_API_BASE_URL` points it at a stand-in (local testing); production leaves it unset. */
function base(apiBase: string): string {
  return (process.env.PAPAJOHNS_API_BASE_URL || apiBase).replace(/\/$/, "");
}

async function call(input: string, init: RequestInit = {}): Promise<{ status: number; body: unknown }> {
  let res: Response;
  try {
    res = await fetch(input, {
      ...init,
      headers: { Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}), ...init.headers },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (err) {
    throw new PapaJohnsError(`Papa John's did not answer: ${err instanceof Error ? err.message : String(err)}`);
  }
  const text = await res.text();
  let body: unknown = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

function ok(r: { status: number; body: unknown }, what: string): unknown {
  if (r.status < 200 || r.status >= 300 || r.body === null) {
    const message = str(obj(r.body)?.message);
    const Failure = r.status === 401 || r.status === 403 ? PapaJohnsAuthError : PapaJohnsError;
    throw new Failure(`Papa John's ${what} answered ${r.status}${message ? `: ${message}` : ""}`);
  }
  return r.body;
}

function authed(session: PapaJohnsSession): HeadersInit {
  return { Authorization: `Bearer ${session.idToken}`, "X-USER-EMAIL": session.email };
}

async function cognito(target: string, payload: Raw): Promise<{ status: number; body: Raw | null; type: string }> {
  const r = await call(process.env.PAPAJOHNS_COGNITO_URL || COGNITO, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-amz-json-1.1",
      "X-Amz-Target": `AWSCognitoIdentityProviderService.${target}`,
    },
    body: JSON.stringify(payload),
  });
  const body = obj(r.body);
  return { status: r.status, body, type: str(body?.__type) };
}

/** A code on its way to the account's email: what `confirmCode` needs to finish the sign-in. */
export type PapaJohnsChallenge = { username: string; session: string };

/** What a finished sign-in leaves: a session to use now and the token that renews it. */
export type PapaJohnsSignIn = { session: PapaJohnsSession; refreshToken: string };

/**
 * The site has no passwords: an account signs in with a code emailed to it.
 * This is its first step, both halves of it: the API names the account behind
 * the email, then Cognito starts the challenge that sends the code.
 */
export async function requestCode(apiBase: string, clientId: string, email: string): Promise<PapaJohnsChallenge> {
  const address = email.trim().toLowerCase();
  const r = await call(`${base(apiBase)}/v1/users/sign_in`, { method: "POST", body: JSON.stringify({ email: address }) });
  if (r.status === 404 || r.status === 422) throw new Refusal("Papa John's has no account with that email");
  const raw = obj(ok(r, "sign-in")) ?? {};
  const username = str(raw.username) || str(obj(raw.user)?.username) || str(obj(raw.data)?.username);
  if (!username) throw new PapaJohnsError("Papa John's sign-in answered without an account");

  const c = await cognito("InitiateAuth", { AuthFlow: "CUSTOM_AUTH", ClientId: clientId, AuthParameters: { USERNAME: username } });
  if (/UserNotFound|NotAuthorized|UserNotConfirmed/.test(c.type)) throw new Refusal("Papa John's has no account with that email");
  const session = str(c.body?.Session);
  if (c.status !== 200 || str(c.body?.ChallengeName) !== "CUSTOM_CHALLENGE" || !session) {
    throw new PapaJohnsError(`Papa John's did not send a code (${c.status} ${c.type})`.trim());
  }
  return { username, session };
}

/**
 * The second step: the emailed code. A wrong code with tries left comes back
 * as `retry`, with the session Cognito moved on to, the way the site lets the
 * code be typed again. Out of tries, or an expired code, is a `Refusal`.
 */
export async function confirmCode(
  clientId: string,
  challenge: PapaJohnsChallenge,
  email: string,
  code: string
): Promise<({ ok: true } & PapaJohnsSignIn) | { ok: false; retry: PapaJohnsChallenge }> {
  const c = await cognito("RespondToAuthChallenge", {
    ChallengeName: "CUSTOM_CHALLENGE",
    ClientId: clientId,
    Session: challenge.session,
    ChallengeResponses: { USERNAME: challenge.username, ANSWER: code },
  });
  const next = str(c.body?.Session);
  if (c.status === 200 && str(c.body?.ChallengeName) === "CUSTOM_CHALLENGE" && next) {
    return { ok: false, retry: { username: challenge.username, session: next } };
  }
  if (/NotAuthorized|CodeMismatch|ExpiredCode|InvalidParameter/.test(c.type) || c.body?.ChallengeName) {
    throw new Refusal("Papa John's did not accept that code. Ask for a new one");
  }
  const result = obj(c.body?.AuthenticationResult);
  const idToken = str(result?.IdToken);
  const refreshToken = str(result?.RefreshToken);
  if (c.status !== 200 || !idToken || !refreshToken) {
    throw new PapaJohnsError(`Papa John's sign-in answered ${c.status} ${c.type} without a session`.replace(/\s+/g, " "));
  }
  return { ok: true, session: { idToken, email: email.trim().toLowerCase() }, refreshToken };
}

/**
 * A session from the token a sign-in left, with no code asked. The token
 * lasts as long as Papa John's set it to; once it is refused the owner signs
 * in again. A new refresh token in the answer replaces the stored one.
 */
export async function refreshSession(
  clientId: string,
  refreshToken: string,
  email: string
): Promise<{ session: PapaJohnsSession; refreshToken: string | null }> {
  const c = await cognito("InitiateAuth", {
    AuthFlow: "REFRESH_TOKEN_AUTH",
    ClientId: clientId,
    AuthParameters: { REFRESH_TOKEN: refreshToken },
  });
  if (/NotAuthorized|UserNotFound/.test(c.type)) {
    throw new Refusal("Your Papa John's sign-in has expired. Connect your account again");
  }
  const idToken = str(obj(c.body?.AuthenticationResult)?.IdToken);
  if (c.status !== 200 || !idToken) throw new PapaJohnsError(`Papa John's sign-in answered ${c.status} ${c.type}`.trim());
  // A pool that rotates its tokens answers with a new one and stops taking the old.
  const rotated = str(obj(c.body?.AuthenticationResult)?.RefreshToken);
  return { session: { idToken, email: email.trim().toLowerCase() }, refreshToken: rotated && rotated !== refreshToken ? rotated : null };
}

export type PapaJohnsUser = { name: string; email: string; phone: string };

export async function getMe(apiBase: string, session: PapaJohnsSession): Promise<PapaJohnsUser> {
  const raw = ok(await call(`${base(apiBase)}/v1/users/me`, { headers: authed(session) }), "account");
  const u = obj(obj(raw)?.user) ?? obj(raw) ?? {};
  return { name: str(u.name).trim(), email: str(u.email) || session.email, phone: str(u.phone) };
}

function toAddress(a: Raw): PapaJohnsAddress | null {
  const nested = obj(a.address) ?? {};
  const pick = (k: string): unknown => a[k] ?? nested[k];
  const id = num(a.id);
  const textAddress = str(pick("text_address")) || str(pick("formatted_address"));
  const latitude = num(pick("latitude"));
  const longitude = num(pick("longitude"));
  if (!id || !textAddress || !latitude || !longitude) return null;
  return {
    id,
    label: str(pick("name")) || str(pick("alias")) || textAddress,
    textAddress,
    latitude,
    longitude,
    commune: str(pick("commune")),
    region: str(pick("region")),
    apartmentDetails: str(a.apartment_details) || str(nested.apartment_details),
    dispatchNote: str(a.dispatch_note) || str(nested.dispatch_note),
  };
}

/** The account's Papa Points, as the site shows them: the total, and what is still being confirmed. */
export type PapaJohnsPoints = { total: number; pending: number };

export async function getPoints(apiBase: string, session: PapaJohnsSession): Promise<PapaJohnsPoints> {
  const raw = ok(await call(`${base(apiBase)}/v1/users/me`, { headers: authed(session) }), "account");
  const u = obj(obj(raw)?.user) ?? obj(raw) ?? {};
  const sailplay = obj(u.sailplay_information) ?? {};
  return { total: num(u.total_points) || num(sailplay.total_points), pending: num(sailplay.unconfirmed_points) };
}

/**
 * A reward bought with points: what it costs, its photo, and the menu item it
 * is (`item`), since a variant's own name is only its size ("4 unidades") and a
 * pizza's is empty.
 */
export type PapaJohnsReward = {
  id: number;
  name: string;
  category: string;
  item: { type: string; id: number } | null;
  points: number;
  image: string | null;
};

/** The rewards on offer, cheapest first; the site lists them under "Papa Points". */
export async function getRewards(apiBase: string, session: PapaJohnsSession): Promise<PapaJohnsReward[]> {
  const raw = ok(await call(`${base(apiBase)}/v1/loyalties`, { headers: authed(session) }), "rewards");
  return list(Array.isArray(raw) ? raw : obj(raw)?.loyalties)
    .flatMap((r): PapaJohnsReward[] => {
      const id = num(r.id);
      const points = num(r.points);
      if (!id || !points || r.product_hide === true) return [];
      const pictures = list(r.pictures);
      const picture = pictures.find((p) => str(p.category) === "main") ?? pictures[0];
      const thumbnails = obj(picture?.thumbnails);
      const image = str(thumbnails?.small) || str(picture?.url) || null;
      const itemId = num(r.menuable_id);
      const itemType = str(r.menuable_type);
      return [
        {
          id,
          name: str(r.name).trim(),
          category: str(r.category),
          item: itemId && itemType ? { type: itemType, id: itemId } : null,
          points,
          image,
        },
      ];
    })
    .sort((a, b) => a.points - b.points);
}

/** One order the account placed, wherever it placed it: date, total, and what it held. */
export type PapaJohnsPastOrder = {
  id: string;
  /** ISO instant the order was made. */
  createdAt: string;
  total: number | null;
  status: string;
  items: { name: string; quantity: number }[];
  /**
   * The delivery service's own word for the trip (`external_delivery_order`):
   * "delivered" while the store's `status` can stay at "prepared" for good.
   */
  deliveryState: string;
  /** Minutes the store promised the order in (`promise_time`), when it says. */
  promiseMinutes: number | null;
  /** The delivery service's page following the courier, when there is one. */
  trackingUrl: string | null;
};

function itemName(i: Raw): string {
  const nested = obj(i.menuable) ?? obj(i.product) ?? obj(i.variant) ?? {};
  return (str(i.name) || str(i.product_name) || str(nested.name) || str(obj(nested.product)?.name)).trim();
}

/** A link only when it is an https page: it is put in front of the owner as a button. */
function safeUrl(value: string): string | null {
  try {
    return new URL(value).protocol === "https:" ? value : null;
  } catch {
    return null;
  }
}

function toPastOrder(o: Raw): PapaJohnsPastOrder | null {
  const createdAt = str(o.created_at) || str(o.createdAt);
  if (!createdAt || Number.isNaN(Date.parse(createdAt))) return null;
  const lines = list(o.order_items ?? o.items ?? obj(o.shopping_cart)?.items ?? o.shopping_cart_items);
  const total = num(o.total_price) || num(o.total) || num(o.totalPrice);
  return {
    id: str(o.id) || createdAt,
    createdAt: new Date(createdAt).toISOString(),
    total: total || null,
    status: str(o.status) || str(o.state),
    deliveryState: str(obj(o.external_delivery_order)?.state),
    promiseMinutes: num(o.promise_time) || null,
    trackingUrl: safeUrl(str(obj(o.external_delivery_order)?.external_tracking_link)),
    items: lines.flatMap((i) => {
      const name = itemName(i);
      return name ? [{ name, quantity: num(i.quantity) || 1 }] : [];
    }),
  };
}

/**
 * The account's orders still under way, as the site asks for them
 * (`orders/active`, with the account's email as it sends it). Nothing under
 * way answers 204 or an empty list.
 */
export async function getActiveOrders(apiBase: string, session: PapaJohnsSession): Promise<PapaJohnsPastOrder[]> {
  const r = await call(`${base(apiBase)}/v1/orders/active`, { headers: authed(session) });
  if (r.status === 204 || r.status === 404) return [];
  const raw = ok(r, "active orders");


  const rows = Array.isArray(raw) ? list(raw) : obj(raw)?.id ? [obj(raw) as Raw] : list(obj(raw)?.orders ?? obj(raw)?.page ?? obj(raw)?.data);
  return rows.flatMap((o) => toPastOrder(o) ?? []).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/**
 * The account's past orders, newest first, as its "Mis pedidos" pages them
 * (`page` is the list). The site reads each order's date, total and items;
 * those are read the same way, under the names the API has used for them.
 */
export async function getPastOrders(apiBase: string, session: PapaJohnsSession, page = 1): Promise<PapaJohnsPastOrder[]> {
  const raw = ok(await call(`${base(apiBase)}/v1/orders?page=${page}`, { headers: authed(session) }), "orders");
  const rows = Array.isArray(raw) ? list(raw) : list(obj(raw)?.page ?? obj(raw)?.orders ?? obj(raw)?.data);
  return rows
    .flatMap((o) => toPastOrder(o) ?? [])
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getAddresses(apiBase: string, session: PapaJohnsSession): Promise<PapaJohnsAddress[]> {
  const raw = ok(await call(`${base(apiBase)}/v1/addresses`, { headers: authed(session) }), "addresses");
  const rows = Array.isArray(raw) ? list(raw) : list(obj(raw)?.addresses ?? obj(raw)?.page ?? obj(raw)?.data);
  return rows.flatMap((a) => toAddress(a) ?? []);
}

/** "2000-01-01T11:00:00.000Z" is 11:00 on the store's own clock: the date and the zone mean nothing. */
function clock(v: unknown): string | null {
  const m = /T(\d{2}):(\d{2})/.exec(str(v));
  if (!m) return null;
  return m[1] === "23" && m[2] === "59" ? "24:00" : `${m[1]}:${m[2]}`;
}

function toStore(s: Raw): PapaJohnsStore {
  const methods = obj(s.payment_methods) ?? {};
  const wait = num(s.delivery_wait_time);
  return {
    id: num(s.id),
    name: str(s.name),
    deliveryOpen: s.delivery_open !== false,
    deliveryWaitMinutes: wait || null,
    acceptsCash: methods.cash === true,
    acceptsCardOnDelivery: methods.credit === true,
    acceptsSinpe: methods.sinpe_movil === true || methods.sinpeMovil === true,
    phone: str(s.phone),
    address: str(s.text_address),
    latitude: num(s.latitude),
    longitude: num(s.longitude),
    deliveryHours: list(s.business_hours).flatMap((h) => {
      if (str(h.dispatch_method) && str(h.dispatch_method) !== "pj_delivery") return [];
      const opens = clock(h.opening_time);
      const closes = clock(h.closing_time);
      return opens && closes ? [{ day: str(h.day), opens, closes }] : [];
    }),
  };
}

/** The store that delivers to this address, or `null` when none does. */
export async function getDeliveryStore(apiBase: string, address: PapaJohnsAddress): Promise<PapaJohnsStore | null> {
  const query = new URLSearchParams({
    latitude: String(address.latitude),
    longitude: String(address.longitude),
    formatted_address: address.textAddress,
    text_address: address.textAddress,
    commune: address.commune,
    region: address.region,
  });
  const r = await call(`${base(apiBase)}/v1/stores/delivery?${query}`);
  if (r.status === 404) return null;
  const raw = obj(ok(r, "delivery store"));
  const store = obj(raw?.store) ?? raw;
  if (!store || !num(store.id)) return null;
  return toStore(store);
}

const SIZE: Record<string, string> = {
  personal: "Personal",
  individual: "Individual",
  medium: "Medium",
  family: "Large",
  extra_large: "Extra large",
};
const CRUST: Record<string, string> = {
  traditional: "Traditional",
  parmesan: "Parmesan crust",
  stuffed: "Stuffed crust",
  thin: "Thin",
  original: "Thin artisan",
};

const titleCase = (s: string): string =>
  s
    .toLocaleLowerCase("es")
    .replace(/(^|[\s-])(\p{L})/gu, (_, sep: string, c: string) => sep + c.toLocaleUpperCase("es"));

function pizzaLabel(size: string, crust: string): string {
  return [SIZE[size] ?? titleCase(size.replace(/_/g, " ")), CRUST[crust] ?? titleCase(crust.replace(/_/g, " "))]
    .filter(Boolean)
    .join(" · ");
}

/** The store's delivery menu: pizzas and sides, each with the sizes it is sold in. */
export async function getMenu(apiBase: string, storeId: number): Promise<PapaJohnsMenuProduct[]> {
  const query = new URLSearchParams({ store_id: String(storeId), dispatch_method: "delivery" });
  const rows = list(ok(await call(`${base(apiBase)}/v1/prices?${query}`), "menu"));
  return rows.flatMap((row) => {
    const product = obj(row.menuable) ?? {};
    if (product.product_hide === true) return [];
    const name = titleCase(str(product.name).trim());
    const variants = list(row.variants);
    const options: PapaJohnsMenuOption[] = variants.length
      ? variants.flatMap((v) => {
          const m = obj(v.menuable) ?? {};
          const type = str(v.menuable_type);
          const id = num(v.menuable_id);
          if (!id || m.hidden === true || (type !== "PizzaVariant" && type !== "ComplementVariant")) return [];
          const label = type === "PizzaVariant" ? pizzaLabel(str(m.size), str(m.crust)) : titleCase(str(m.name) || str(m.size) || name);
          return [{ type, id, label, price: num(v.price) }];
        })
      : str(row.menuable_type) === "Complement" && num(row.menuable_id)
        ? [{ type: "Complement" as const, id: num(row.menuable_id), label: name, price: num(row.price) }]
        : [];
    if (!options.length) return [];
    return [{ productId: num(row.menuable_id), name, category: str(product.category), options }];
  });
}

/** Prices the cart at the store, delivery included, the way the site's cart does. */
export async function priceCart(apiBase: string, storeId: number, lines: CartLine[]): Promise<PricedCart> {
  const r = await call(`${base(apiBase)}/v1/shopping_carts/prices`, {
    method: "POST",
    headers: { "X-PLATFORM": "web" },
    body: JSON.stringify({
      shopping_cart: {
        store_id: storeId,
        dispatch_method: "pj_delivery",
        items: lines.map((l) => ({ menuable_type: l.type, menuable_id: l.id, quantity: l.quantity })),
      },
    }),
  });
  if (r.status === 400 || r.status === 422) {
    throw new Refusal(`Papa John's would not price this order: ${str(obj(r.body)?.message) || "an item is no longer sold"}`);
  }
  const body = obj(ok(r, "cart"));
  if (!body) throw new PapaJohnsError("Papa John's priced the cart without a body");
  const priced = list(body.items);
  const total = num(body.total);
  if (total <= 0) throw new PapaJohnsError("Papa John's priced the cart without a total");
  return {
    lines: lines.map((l) => {
      const p = priced.find((x) => str(x.menuable_type) === l.type && num(x.menuable_id) === l.id) ?? {};
      const size = str(p.size);
      return {
        ...l,
        name: titleCase(str(p.name)) || `Item ${l.id}`,
        detail: size ? pizzaLabel(size, str(p.crust)) : "",
        total: num(p.total),
      };
    }),
    subtotal: num(body.subtotal),
    delivery: num(body.delivery),
    discount: num(body.discount),
    total,
    currency: str(body.currency) || "CRC",
    pointsToEarn: num(body.points_to_earn),
  };
}

export type OrderRequest = {
  session: PapaJohnsSession;
  user: PapaJohnsUser;
  store: PapaJohnsStore;
  address: PapaJohnsAddress;
  cart: PricedCart;
  paymentMethod: "cash" | "card" | "sinpe";
  notes?: string;
};

/** What papajohns.cr sends for each way of paying; SINPE Móvil is its one online payment used here. */
const PAYMENT_METHOD: Record<OrderRequest["paymentMethod"], string> = { cash: "cash", card: "card", sinpe: "sinpeMovil" };

/**
 * Places the order and waits for Papa John's to accept it: the post answers
 * a job token, and the job answers 204 until the order exists. No money
 * passes through here: it is paid at the door, or by a SINPE transfer the
 * owner makes from their own bank app.
 *
 * Once the post has left, only a plain refusal from Papa John's means the
 * order does not exist. Everything else is `OrderUnconfirmed`.
 */
export async function placeOrder(apiBase: string, req: OrderRequest): Promise<PlacedOrder> {
  try {
    return await sendOrder(apiBase, req);
  } catch (err) {
    if (err instanceof Refusal) throw err;
    console.error("[papajohns] order left unconfirmed:", err);
    throw new OrderUnconfirmed();
  }
}

async function sendOrder(apiBase: string, req: OrderRequest): Promise<PlacedOrder> {
  const r = await call(`${base(apiBase)}/v1/orders`, {
    method: "POST",
    headers: authed(req.session),
    body: JSON.stringify({
      order: {
        user_email: req.user.email,
        user_name: req.user.name,
        user_phone: req.user.phone,
        store_id: req.store.id,
        dispatch_method: "pj_delivery",
        user_address: req.address.textAddress,
        apartment_details: req.address.apartmentDetails,
        dispatch_note: req.address.dispatchNote,
        delivery_latitude: req.address.latitude,
        delivery_longitude: req.address.longitude,
        payment_method: PAYMENT_METHOD[req.paymentMethod],
        notes: req.notes ?? "",
        accept_poll: false,
        privacy_policies: true,
        items_attributes: req.cart.lines.map((l) => ({
          menuable_type: l.type,
          menuable_id: l.id,
          quantity: l.quantity,
          name: l.name,
          variant_name: l.detail,
          with_loyalty: false,
        })),
      },
      online_payment: req.paymentMethod === "sinpe",
    }),
  });
  if (r.status === 400 || r.status === 409 || r.status === 422) {
    throw new Refusal(`Papa John's refused the order: ${str(obj(r.body)?.message) || `status ${r.status}`}`);
  }
  const token = str(obj(ok(r, "order"))?.token);
  if (!token) throw new PapaJohnsError("Papa John's took the order without a job token, so it cannot be followed");
  return pollOrder(apiBase, req.session, token);
}

/**
 * Gives Papa John's the ID a SINPE transfer was made with, so it matches the
 * transfer to the order, the way papajohns.cr does. It goes in the query
 * string because that is where Papa John's reads it; it is never logged.
 */
export async function notifySinpePayment(
  apiBase: string,
  session: PapaJohnsSession,
  orderId: string,
  clientId: string
): Promise<void> {
  const query = new URLSearchParams({ client_id: clientId, source_news: "webhooks", reference_id: "-1" });
  const r = await call(`${base(apiBase)}/v1/orders/${encodeURIComponent(orderId)}/payments/sinpe_movil/notification?${query}`, {
    method: "POST",
    headers: authed(session),
  });
  if (r.status < 200 || r.status >= 300) throw new PapaJohnsError(`Papa John's SINPE notification answered ${r.status}`);
}

async function pollOrder(apiBase: string, session: PapaJohnsSession, token: string): Promise<PlacedOrder> {
  const deadline = Date.now() + POLL_TIMEOUT_MS;
  for (;;) {
    const r = await call(`${base(apiBase)}/v1/orders_job`, {
      headers: { "X-JOB-AUTHORIZATION": token, "X-USER-EMAIL": session.email },
    }).catch(() => null);
    const pending = !r || r.status === 204 || r.status === 429 || r.status >= 500;
    if (r && !pending) {
      if (r.status >= 400) {
        const message = str(obj(r.body)?.message);
        throw new Refusal(`Papa John's did not accept the order${message ? `: ${message}` : ""}`);
      }
      const raw = obj(r.body) ?? {};
      const order = obj(raw.order) ?? raw;
      return { orderId: str(order.id) || str(order.external_id) || null, total: num(order.total) || null };
    }
    if (Date.now() >= deadline) throw new OrderUnconfirmed();
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
}
