import { afterEach, describe, expect, it, vi } from "vitest";

import { lookUpExchangeRate } from "./exchange-rate-service";

afterEach(() => vi.unstubAllGlobals());

const answer = (body: unknown, ok = true): void => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok, json: async () => body }));
};

describe("lookUpExchangeRate", () => {
  it("is one between a currency and itself, without asking anybody", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    expect(await lookUpExchangeRate("USD", "USD")).toBe(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("reads the rate the source gives", async () => {
    answer({ rates: { USD: 1.0692 } });
    expect(await lookUpExchangeRate("EUR", "USD")).toBe(1.0692);
  });

  it("is null when the source fails, omits the currency or sends nonsense", async () => {
    answer({ rates: { GBP: 0.8 } });
    expect(await lookUpExchangeRate("EUR", "USD")).toBeNull();
    answer({ rates: { USD: "1.07" } });
    expect(await lookUpExchangeRate("EUR", "USD")).toBeNull();
    answer({}, false);
    expect(await lookUpExchangeRate("EUR", "USD")).toBeNull();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect(await lookUpExchangeRate("EUR", "USD")).toBeNull();
  });
});
