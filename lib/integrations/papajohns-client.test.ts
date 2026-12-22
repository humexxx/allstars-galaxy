import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Refusal } from "@/lib/errors/refusal";

import {
  getAddresses,
  getDeliveryStore,
  getActiveOrders,
  getMenu,
  getPastOrders,
  getPoints,
  getRewards,
  confirmCode,
  PapaJohnsError,
  OrderUnconfirmed,
  notifySinpePayment,
  placeOrder,
  priceCart,
  refreshSession,
  requestCode,
  type OrderRequest,
} from "./papajohns-client";

const API = "https://api.papajohns.cr";
const fetchMock = vi.fn();

function answer(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status });
}

const lastUrl = (): URL => new URL(fetchMock.mock.calls.at(-1)![0] as string);
const lastInit = (): RequestInit => fetchMock.mock.calls.at(-1)![1] as RequestInit;
const lastBody = (): Record<string, unknown> => JSON.parse(lastInit().body as string);

beforeEach(() => {
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

const SESSION = { idToken: "id-token", email: "j@example.com" };

const target = (n: number): string =>
  ((fetchMock.mock.calls[n]![1] as RequestInit).headers as Record<string, string>)["X-Amz-Target"];
const bodyOf = (n: number): Record<string, unknown> => JSON.parse((fetchMock.mock.calls[n]![1] as RequestInit).body as string);

describe("requestCode", () => {
  it("asks the API whose account the email is, then has Cognito email the code", async () => {
    fetchMock
      .mockResolvedValueOnce(answer(200, { username: "user-123" }))
      .mockResolvedValueOnce(answer(200, { ChallengeName: "CUSTOM_CHALLENGE", Session: "sess" }));

    expect(await requestCode(API, "client-1", " J@Example.com ")).toEqual({ username: "user-123", session: "sess" });

    expect(fetchMock.mock.calls[0]![0]).toBe(`${API}/v1/users/sign_in`);
    expect(bodyOf(0)).toEqual({ email: "j@example.com" });
    expect(target(1)).toBe("AWSCognitoIdentityProviderService.InitiateAuth");
    expect(bodyOf(1)).toEqual({ AuthFlow: "CUSTOM_AUTH", ClientId: "client-1", AuthParameters: { USERNAME: "user-123" } });
  });

  it("refuses an email with no account, without asking Cognito", async () => {
    fetchMock.mockResolvedValueOnce(answer(404, { message: "not found" }));
    await expect(requestCode(API, "c", "nobody@example.com")).rejects.toThrow(Refusal);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("is the provider breaking when no code was sent", async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { username: "u" })).mockResolvedValueOnce(answer(200, { AuthenticationResult: {} }));
    await expect(requestCode(API, "c", "j@example.com")).rejects.toThrow(PapaJohnsError);
    fetchMock.mockResolvedValueOnce(answer(200, {}));
    await expect(requestCode(API, "c", "j@example.com")).rejects.toThrow(/without an account/);
  });
});

describe("confirmCode", () => {
  const CHALLENGE = { username: "user-123", session: "sess" };

  it("answers the challenge with the code and keeps the session and the token that renews it", async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { AuthenticationResult: { IdToken: "id", AccessToken: "x", RefreshToken: "rt" } }));
    expect(await confirmCode("client-1", CHALLENGE, "J@Example.com", "123456")).toEqual({
      ok: true,
      session: { idToken: "id", email: "j@example.com" },
      refreshToken: "rt",
    });
    expect(target(0)).toBe("AWSCognitoIdentityProviderService.RespondToAuthChallenge");
    expect(bodyOf(0)).toEqual({
      ChallengeName: "CUSTOM_CHALLENGE",
      ClientId: "client-1",
      Session: "sess",
      ChallengeResponses: { USERNAME: "user-123", ANSWER: "123456" },
    });
  });

  it("hands back the next session for a wrong code with tries left, as the site retries it", async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { ChallengeName: "CUSTOM_CHALLENGE", Session: "again" }));
    expect(await confirmCode("c", CHALLENGE, "j@example.com", "000000")).toEqual({
      ok: false,
      retry: { username: "user-123", session: "again" },
    });
  });

  it("refuses a code once Cognito says the tries are over", async () => {
    fetchMock.mockResolvedValueOnce(answer(400, { __type: "NotAuthorizedException" }));
    await expect(confirmCode("c", CHALLENGE, "j@example.com", "000000")).rejects.toThrow(/Ask for a new one/);
  });

  it("is the provider breaking when the answer has no token to renew with", async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { AuthenticationResult: { IdToken: "id" } }));
    await expect(confirmCode("c", CHALLENGE, "j@example.com", "123456")).rejects.toThrow(PapaJohnsError);
  });
});

describe("refreshSession", () => {
  it("gets a session from the stored token, with no code", async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { AuthenticationResult: { IdToken: "fresh" } }));
    expect(await refreshSession("client-1", "rt", "J@Example.com")).toEqual({
      session: { idToken: "fresh", email: "j@example.com" },
      refreshToken: null,
    });
    expect(bodyOf(0)).toEqual({ AuthFlow: "REFRESH_TOKEN_AUTH", ClientId: "client-1", AuthParameters: { REFRESH_TOKEN: "rt" } });
  });

  it("hands back a rotated refresh token, so it can replace the stored one", async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { AuthenticationResult: { IdToken: "fresh", RefreshToken: "rt2" } }));
    expect((await refreshSession("c", "rt", "j@example.com")).refreshToken).toBe("rt2");
  });

  it("tells the owner to connect again once the token is refused", async () => {
    fetchMock.mockResolvedValueOnce(answer(400, { __type: "NotAuthorizedException", message: "Refresh Token has expired" }));
    await expect(refreshSession("c", "rt", "j@example.com")).rejects.toThrow(/Connect your account again/);
  });

  it("treats anything else as the provider breaking", async () => {
    fetchMock.mockResolvedValueOnce(answer(500, { __type: "InternalErrorException" }));
    await expect(refreshSession("c", "rt", "j@example.com")).rejects.toThrow(PapaJohnsError);
  });
});

describe("getAddresses", () => {
  it("reads the saved addresses with the account's token, skipping one without coordinates", async () => {
    fetchMock.mockResolvedValueOnce(
      answer(200, [
        {
          id: 7,
          name: "Casa",
          text_address: "Calle 1, Heredia",
          latitude: "9.99",
          longitude: "-84.11",
          commune: "Heredia",
          region: "Costa Rica",
          apartment_details: "Casa 4",
          dispatch_note: "Portón negro",
        },
        { id: 8, text_address: "Somewhere" },
      ])
    );
    const addresses = await getAddresses(API, SESSION);
    expect(lastUrl().pathname).toBe("/v1/addresses");
    expect((lastInit().headers as Record<string, string>).Authorization).toBe("Bearer id-token");
    expect(addresses).toEqual([
      {
        id: 7,
        label: "Casa",
        textAddress: "Calle 1, Heredia",
        latitude: 9.99,
        longitude: -84.11,
        commune: "Heredia",
        region: "Costa Rica",
        apartmentDetails: "Casa 4",
        dispatchNote: "Portón negro",
      },
    ]);
  });
});

describe("getDeliveryStore", () => {
  const ADDRESS = {
    id: 7,
    label: "Casa",
    textAddress: "Calle 1, Heredia",
    latitude: 9.99,
    longitude: -84.11,
    commune: "Heredia",
    region: "Costa Rica",
    apartmentDetails: "",
    dispatchNote: "",
  };

  it("asks for the store that covers the address and reads how it takes payment", async () => {
    fetchMock.mockResolvedValueOnce(
      answer(200, {
        id: 14,
        name: "Papa Johns Heredia",
        delivery_wait_time: 30,
        delivery_open: true,
        payment_methods: { cash: true, credit: false, web_online: true, sinpe_movil: true },
        phone: "+506 22589999",
        text_address: "Plaza Acacia, Heredia",
        latitude: "9.998311",
        longitude: "-84.144256",
        business_hours: [
          { day: "friday", opening_time: "2000-01-01T11:00:00.000Z", closing_time: "2000-01-01T23:59:59.999Z", dispatch_method: "pj_delivery" },
          { day: "friday", opening_time: "2000-01-01T11:00:00.000Z", closing_time: "2000-01-01T21:00:00.000Z", dispatch_method: "in_store" },
        ],
      })
    );
    const store = await getDeliveryStore(API, ADDRESS);
    expect(lastUrl().pathname).toBe("/v1/stores/delivery");
    expect(lastUrl().searchParams.get("latitude")).toBe("9.99");
    expect(lastUrl().searchParams.get("text_address")).toBe("Calle 1, Heredia");
    expect(store).toEqual({
      id: 14,
      name: "Papa Johns Heredia",
      deliveryOpen: true,
      deliveryWaitMinutes: 30,
      acceptsCash: true,
      acceptsCardOnDelivery: false,
      acceptsSinpe: true,
      phone: "+506 22589999",
      address: "Plaza Acacia, Heredia",
      latitude: 9.998311,
      longitude: -84.144256,
      // Pick-up hours are left out; a close at 23:59 is midnight.
      deliveryHours: [{ day: "friday", opens: "11:00", closes: "24:00" }],
    });
  });

  it("answers null when no store delivers there", async () => {
    fetchMock.mockResolvedValueOnce(answer(404, { code: 1002, description: "NOT_FOUND" }));
    expect(await getDeliveryStore(API, ADDRESS)).toBeNull();
  });
});

describe("getMenu", () => {
  it("lists each pizza with its sizes and crusts, and a side sold as itself", async () => {
    fetchMock.mockResolvedValueOnce(
      answer(200, [
        {
          menuable_id: 57,
          menuable_type: "Pizza",
          menuable: { id: 57, name: "Classic Pepperoni", category: "pizza", product_hide: false },
          variants: [
            { menuable_id: 185, menuable_type: "PizzaVariant", price: 4490, menuable: { size: "medium", crust: "traditional" } },
            { menuable_id: 258, menuable_type: "PizzaVariant", price: 7290, menuable: { size: "family", crust: "stuffed" } },
            { menuable_id: 999, menuable_type: "PizzaVariant", price: 1, menuable: { size: "medium", hidden: true } },
          ],
        },
        { menuable_id: 12, menuable_type: "Complement", price: 2500, menuable: { name: "GARLIC KNOTS", category: "sides" }, variants: [] },
        { menuable_id: 13, menuable_type: "Pizza", menuable: { name: "Hidden", product_hide: true }, variants: [] },
      ])
    );
    const menu = await getMenu(API, 14);
    expect(lastUrl().searchParams.get("store_id")).toBe("14");
    expect(lastUrl().searchParams.get("dispatch_method")).toBe("delivery");
    expect(menu).toEqual([
      {
        productId: 57,
        name: "Classic Pepperoni",
        category: "pizza",
        options: [
          { type: "PizzaVariant", id: 185, label: "Medium · Traditional", price: 4490 },
          { type: "PizzaVariant", id: 258, label: "Large · Stuffed crust", price: 7290 },
        ],
      },
      { productId: 12, name: "Garlic Knots", category: "sides", options: [{ type: "Complement", id: 12, label: "Garlic Knots", price: 2500 }] },
    ]);
  });
});

describe("priceCart", () => {
  it("prices the lines for delivery as the site's cart does", async () => {
    fetchMock.mockResolvedValueOnce(
      answer(200, {
        currency: "CRC",
        subtotal: 8980,
        delivery: 1900,
        discount: 0,
        total: 10880,
        points_to_earn: 21,
        items: [
          { menuable_type: "PizzaVariant", menuable_id: 185, name: "Classic Pepperoni", quantity: 2, total: 8980, size: "medium", crust: "traditional" },
        ],
      })
    );
    const cart = await priceCart(API, 14, [{ type: "PizzaVariant", id: 185, quantity: 2 }]);
    expect(lastBody()).toEqual({
      shopping_cart: {
        store_id: 14,
        dispatch_method: "pj_delivery",
        items: [{ menuable_type: "PizzaVariant", menuable_id: 185, quantity: 2 }],
      },
    });
    expect(cart).toEqual({
      lines: [{ type: "PizzaVariant", id: 185, quantity: 2, name: "Classic Pepperoni", detail: "Medium · Traditional", total: 8980 }],
      subtotal: 8980,
      delivery: 1900,
      discount: 0,
      total: 10880,
      currency: "CRC",
      pointsToEarn: 21,
    });
  });

  it("does not read a cart without a total as free", async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { items: [], sub_total: 8980, grand_total: 10880 }));
    await expect(priceCart(API, 14, [{ type: "PizzaVariant", id: 185, quantity: 2 }])).rejects.toThrow(/without a total/);
  });

  it("refuses a cart the store will not price", async () => {
    fetchMock.mockResolvedValueOnce(answer(400, { code: 1007, message: "Provided parameters doesn't validate" }));
    await expect(priceCart(API, 14, [{ type: "PizzaVariant", id: 1, quantity: 1 }])).rejects.toThrow(Refusal);
  });
});

const REQUEST: OrderRequest = {
    session: SESSION,
    user: { name: "Jason", email: "j@example.com", phone: "88888888" },
    store: {
      id: 14,
      name: "Heredia",
      deliveryOpen: true,
      deliveryWaitMinutes: 30,
      acceptsCash: true,
      acceptsCardOnDelivery: false,
      acceptsSinpe: true,
      phone: "",
      address: "",
      latitude: 0,
      longitude: 0,
      deliveryHours: [],
    },
    address: {
      id: 7,
      label: "Casa",
      textAddress: "Calle 1, Heredia",
      latitude: 9.99,
      longitude: -84.11,
      commune: "Heredia",
      region: "Costa Rica",
      apartmentDetails: "Casa 4",
      dispatchNote: "Portón negro",
    },
    cart: {
      lines: [{ type: "PizzaVariant", id: 185, quantity: 2, name: "Classic Pepperoni", detail: "Medium · Traditional", total: 8980 }],
      subtotal: 8980,
      delivery: 1900,
      discount: 0,
      total: 10880,
      currency: "CRC",
      pointsToEarn: 21,
    },
    paymentMethod: "cash",
  };
const SINPE_REQUEST: OrderRequest = { ...REQUEST, paymentMethod: "sinpe" };

describe("placeOrder", () => {

  it("posts a cash-at-the-door order and follows its job until the order exists", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(answer(200, { token: "job-1" }))
      .mockResolvedValueOnce(answer(204))
      .mockResolvedValueOnce(answer(200, { id: 991, total: 10880 }));
    const pending = placeOrder(API, REQUEST);
    await vi.runAllTimersAsync();
    expect(await pending).toEqual({ orderId: "991", total: 10880 });

    const [postUrl, postInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(new URL(postUrl).pathname).toBe("/v1/orders");
    const body = JSON.parse(postInit.body as string);
    expect(body.online_payment).toBe(false);
    expect(body.order).toMatchObject({
      store_id: 14,
      dispatch_method: "pj_delivery",
      payment_method: "cash",
      user_address: "Calle 1, Heredia",
      user_phone: "88888888",
      items_attributes: [{ menuable_type: "PizzaVariant", menuable_id: 185, quantity: 2 }],
    });
    const [jobUrl, jobInit] = fetchMock.mock.calls[2] as [string, RequestInit];
    expect(new URL(jobUrl).pathname).toBe("/v1/orders_job");
    expect((jobInit.headers as Record<string, string>)["X-JOB-AUTHORIZATION"]).toBe("job-1");
  });

  it("refuses when the store rejects the order", async () => {
    fetchMock.mockResolvedValueOnce(answer(422, { message: "Store closed" }));
    await expect(placeOrder(API, REQUEST)).rejects.toThrow(/Store closed/);
  });

  it("reports a job that fails", async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { token: "job-1" })).mockResolvedValueOnce(answer(400, { message: "No stock" }));
    await expect(placeOrder(API, REQUEST)).rejects.toThrow(/No stock/);
  });

  it("keeps following the job through a dropped answer and a busy server", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(answer(200, { token: "job-1" }))
      .mockRejectedValueOnce(new Error("socket hang up"))
      .mockResolvedValueOnce(answer(503, { message: "busy" }))
      .mockResolvedValueOnce(answer(200, { id: 991, total: 10880 }));
    const pending = placeOrder(API, REQUEST);
    await vi.runAllTimersAsync();
    expect(await pending).toEqual({ orderId: "991", total: 10880 });
  });

  it("says the order may have gone through when the job never answers", async () => {
    vi.useFakeTimers();
    fetchMock.mockResolvedValueOnce(answer(200, { token: "job-1" })).mockImplementation(async () => answer(204));
    const pending = placeOrder(API, REQUEST);
    const outcome = expect(pending).rejects.toBeInstanceOf(OrderUnconfirmed);
    await vi.runAllTimersAsync();
    await outcome;
  });

  it("says the order may have gone through when the post itself is lost", async () => {
    fetchMock.mockRejectedValueOnce(new Error("timeout"));
    await expect(placeOrder(API, REQUEST)).rejects.toBeInstanceOf(OrderUnconfirmed);
  });
});

describe("getPoints", () => {
  it("reads the total, and what is still being confirmed", async () => {
    fetchMock.mockResolvedValueOnce(
      answer(200, { total_points: 30, sailplay_information: { total_points: 30, unconfirmed_points: 12 } })
    );
    expect(await getPoints(API, SESSION)).toEqual({ total: 30, pending: 12 });
    expect(lastUrl().pathname).toBe("/v1/users/me");
  });

  it("falls back to the loyalty record's total", async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { sailplay_information: { total_points: 7 } }));
    expect(await getPoints(API, SESSION)).toEqual({ total: 7, pending: 0 });
  });
});

describe("getRewards", () => {
  it("keeps what each costs, the menu item it is and its photo, cheapest first, leaving hidden ones out", async () => {
    fetchMock.mockResolvedValueOnce(
      answer(200, [
        {
          id: 2,
          name: "10 unidades",
          category: "side",
          points: 80,
          menuable_id: 31,
          menuable_type: "ComplementVariant",
          pictures: [{ category: "main", url: "https://x/a.jpg", thumbnails: { small: "https://x/a-s.jpg" } }],
        },
        { id: 1, name: "Brownie 4 unidades", category: "dessert", points: 40, menuable_id: 9, menuable_type: "Complement", pictures: [] },
        { id: 3, name: "Hidden", points: 10, product_hide: true },
        { id: 4, name: "Free", points: 0 },
      ])
    );
    expect(await getRewards(API, SESSION)).toEqual([
      { id: 1, name: "Brownie 4 unidades", category: "dessert", item: { type: "Complement", id: 9 }, points: 40, image: null },
      { id: 2, name: "10 unidades", category: "side", item: { type: "ComplementVariant", id: 31 }, points: 80, image: "https://x/a-s.jpg" },
    ]);
  });
});

describe("getPastOrders", () => {
  it("reads the page of orders, newest first, with their items and totals", async () => {
    fetchMock.mockResolvedValueOnce(
      answer(200, {
        page: [
          { id: 1, created_at: "2026-11-01T20:00:00Z", total_price: 10880, state: "delivered", order_items: [{ name: "Pepperoni", quantity: 2 }] },
          { id: 2, created_at: "2026-12-05T19:30:00Z", total: 7500, items: [{ menuable: { name: "Breadsticks" } }] },
          { id: 3, created_at: "not a date" },
        ],
        total_count: 3,
      })
    );
    const orders = await getPastOrders(API, SESSION);
    expect(lastUrl().searchParams.get("page")).toBe("1");
    expect(orders).toEqual([
      {
        id: "2",
        createdAt: "2026-12-05T19:30:00.000Z",
        total: 7500,
        status: "",
        items: [{ name: "Breadsticks", quantity: 1 }],
        deliveryState: "",
        promiseMinutes: null,
        trackingUrl: null,
      },
      {
        id: "1",
        createdAt: "2026-11-01T20:00:00.000Z",
        total: 10880,
        status: "delivered",
        items: [{ name: "Pepperoni", quantity: 2 }],
        deliveryState: "",
        promiseMinutes: null,
        trackingUrl: null,
      },
    ]);
  });

  it("reads an empty history as none", async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { page: [], total_count: 0 }));
    expect(await getPastOrders(API, SESSION)).toEqual([]);
  });
});

describe("getActiveOrders", () => {
  it("reads the orders under way, newest first, whether they come as a list or as one", async () => {
    fetchMock.mockResolvedValueOnce(
      answer(200, [
        {
          id: 7,
          created_at: "2026-12-20T23:10:00Z",
          status: "cooking",
          promise_time: 30,
          external_delivery_order: { state: "assigned" },
          order_items: [{ name: "Pepperoni", quantity: 1 }],
        },
        { id: 8, created_at: "2026-12-20T23:40:00Z", status: "created" },
      ])
    );
    expect((await getActiveOrders(API, SESSION)).map((o) => [o.id, o.status])).toEqual([
      ["8", "created"],
      ["7", "cooking"],
    ]);
    expect(lastUrl().pathname).toBe("/v1/orders/active");
    fetchMock.mockResolvedValueOnce(answer(200, { id: 9, created_at: "2026-12-20T23:10:00Z", status: "in_transit" }));
    expect((await getActiveOrders(API, SESSION))[0]).toMatchObject({ id: "9", status: "in_transit" });
  });

  it("reads nothing under way as none", async () => {
    fetchMock.mockResolvedValueOnce(answer(204));
    expect(await getActiveOrders(API, SESSION)).toEqual([]);
    fetchMock.mockResolvedValueOnce(answer(200, []));
    expect(await getActiveOrders(API, SESSION)).toEqual([]);
  });
});

describe("SINPE Móvil", () => {
  it("sends a SINPE order as papajohns.cr does: an online payment named sinpeMovil", async () => {
    vi.useFakeTimers();
    fetchMock
      .mockResolvedValueOnce(answer(200, { token: "job-1" }))
      .mockResolvedValueOnce(answer(200, { id: 992, total: 10880 }));
    const pending = placeOrder(API, { ...SINPE_REQUEST });
    await vi.runAllTimersAsync();
    await pending;
    const body = JSON.parse((fetchMock.mock.calls[0] as [string, RequestInit])[1].body as string);
    expect(body.online_payment).toBe(true);
    expect(body.order.payment_method).toBe("sinpeMovil");
    vi.useRealTimers();
  });

  it("gives Papa John's the ID the transfer was made with, for that order", async () => {
    fetchMock.mockResolvedValueOnce(answer(200, {}));
    await notifySinpePayment(API, SESSION, "992", "01-2345-6789");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const u = new URL(url);
    expect(u.pathname).toBe("/v1/orders/992/payments/sinpe_movil/notification");
    expect(u.searchParams.get("client_id")).toBe("01-2345-6789");
    expect(u.searchParams.get("reference_id")).toBe("-1");
    expect(init.method).toBe("POST");
  });

  it("fails without echoing the ID when Papa John's refuses", async () => {
    fetchMock.mockResolvedValueOnce(answer(422, { message: "bad" }));
    const failure = notifySinpePayment(API, SESSION, "992", "01-2345-6789");
    await expect(failure).rejects.toThrow("Papa John's SINPE notification answered 422");
    await expect(notifySinpePayment(API, SESSION, "992", "01-2345-6789").catch((e: Error) => e.message)).resolves.not.toContain("2345");
  });
});
