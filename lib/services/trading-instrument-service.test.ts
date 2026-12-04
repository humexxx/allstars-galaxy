import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/services/price-service", () => ({ listPriceAssets: async () => [] }));

import { __testing, searchInstruments } from "./trading-instrument-service";

const { asked, BUDGET } = __testing;

const page = (ticker: string): Response =>
  new Response(JSON.stringify({ results: [{ ticker, name: `${ticker} Inc`, market: "stocks" }] }), {
    status: 200,
  });

describe("searchInstruments", () => {
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    asked.since = 0;
    asked.count = 0;
    vi.stubEnv("MASSIVE_API_KEY", "test-key");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    fetchSpy = vi.fn(() => Promise.resolve(page("AAPL")));
    vi.stubGlobal("fetch", fetchSpy);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new Error("fetch is disabled in unit tests"))));
  });

  it("answers a query under two characters without asking the provider", async () => {
    expect(await searchInstruments(" a ")).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("asks the provider for a real query", async () => {
    const found = await searchInstruments("aapl");
    expect(found?.map((i) => i.symbol)).toEqual(["AAPL"]);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("stops asking once the minute's budget is spent, and reads as unavailable", async () => {
    for (let i = 0; i < BUDGET; i++) await searchInstruments(`query ${i}`);
    expect(fetchSpy).toHaveBeenCalledTimes(BUDGET);

    expect(await searchInstruments("one more")).toBeNull();
    expect(fetchSpy).toHaveBeenCalledTimes(BUDGET);
  });

  it("asks again when the minute has passed", async () => {
    for (let i = 0; i < BUDGET; i++) await searchInstruments(`query ${i}`);
    asked.since = Date.now() - 61_000;

    expect(await searchInstruments("later")).not.toBeNull();
    expect(fetchSpy).toHaveBeenCalledTimes(BUDGET + 1);
  });

  it("does not spend the budget when there is no key", async () => {
    vi.stubEnv("MASSIVE_API_KEY", "");
    expect(await searchInstruments("aapl")).toBeNull();
    expect(asked.count).toBe(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
