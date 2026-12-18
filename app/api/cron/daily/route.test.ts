import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/cron-auth", () => ({ isCronAuthorized: () => true }));
vi.mock("@/lib/services/app-state-service", () => ({
  claimAppStateDay: vi.fn(async () => true),
  getAppStateValue: vi.fn(),
  setAppState: vi.fn(),
}));
vi.mock("@/lib/services/interest-service", () => ({
  applyMonthlyInterest: vi.fn(),
  LAST_INTEREST_RUN_KEY: "last_interest_run",
}));
vi.mock("@/lib/services/snapshot-service", () => ({
  createDailySnapshots: vi.fn(async () => ({ snapshotsCreated: 0 })),
}));
vi.mock("@/lib/services/rapidapi-f1-news-service", () => ({
  refreshF1News: vi.fn(async () => ({ fetched: 0, stored: 0 })),
}));

vi.mock("@/lib/services/sports-refresh-service", () => ({
  refreshSportsFeeds: vi.fn(async () => ({ read: 0, sample: [] })),
}));

import { claimAppStateDay, getAppStateValue, setAppState } from "@/lib/services/app-state-service";
import { applyMonthlyInterest } from "@/lib/services/interest-service";
import { refreshF1News } from "@/lib/services/rapidapi-f1-news-service";
import { createDailySnapshots } from "@/lib/services/snapshot-service";
import { refreshSportsFeeds } from "@/lib/services/sports-refresh-service";

import { GET } from "./route";

const OCT_1 = new Date("2026-10-01T06:00:00Z");
const OCT_16 = new Date("2026-10-16T06:00:00Z");

async function run(): Promise<Record<string, unknown>> {
  const response = await GET(
    new NextRequest("http://localhost/api/cron/daily", {
      headers: { authorization: "Bearer test" },
    })
  );
  return (await response.json()) as Record<string, unknown>;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("GET /api/cron/daily — monthly interest", () => {
  it("claims and compounds in one call, and writes no separate record", async () => {
    vi.setSystemTime(OCT_1);
    vi.mocked(getAppStateValue).mockResolvedValue("2026-09-01T06:00:00.000Z");
    vi.mocked(applyMonthlyInterest).mockResolvedValueOnce({
      applied: true,
      month: "2026-10",
      processed: 3,
      closed: 0,
    });

    const body = await run();

    expect(body.interestApplied).toBe(true);
    expect(body.interestResult).toEqual({ processed: 3, closed: 0 });
    expect(applyMonthlyInterest).toHaveBeenCalledWith(OCT_1);
    // A record written after the compounding committed could fail on its own
    // and leave the month open for the next run to compound again.
    const recordWrites = vi
      .mocked(setAppState)
      .mock.calls.filter(([key]) => key === "last_interest_run");
    expect(recordWrites).toEqual([]);
  });

  it("compounds nothing when the month was already claimed", async () => {
    // A retry, a double fire, or the admin's manual snapshot got there first.
    vi.setSystemTime(OCT_16);
    vi.mocked(getAppStateValue).mockResolvedValue("2026-10-01T06:00:00.000Z");
    vi.mocked(applyMonthlyInterest).mockResolvedValueOnce({
      applied: false,
      month: "2026-10",
    });

    const body = await run();

    expect(body.interestApplied).toBe(false);
    expect(body.interestResult).toBeNull();
    expect(body.failedOperations).toEqual([]);
  });

  it("with nothing on record, does not start the first month mid-month", async () => {
    vi.setSystemTime(OCT_16);
    vi.mocked(getAppStateValue).mockResolvedValue(null);

    const body = await run();

    expect(applyMonthlyInterest).not.toHaveBeenCalled();
    expect(body.interestApplied).toBe(false);
  });

  it("with nothing on record, starts on the 1st", async () => {
    vi.setSystemTime(OCT_1);
    vi.mocked(getAppStateValue).mockResolvedValue(null);
    vi.mocked(applyMonthlyInterest).mockResolvedValueOnce({
      applied: true,
      month: "2026-10",
      processed: 0,
      closed: 0,
    });

    const body = await run();

    expect(applyMonthlyInterest).toHaveBeenCalledWith(OCT_1);
    expect(body.interestApplied).toBe(true);
  });

  it("records a failure under its own key, never as the month's run", async () => {
    vi.setSystemTime(OCT_1);
    vi.mocked(getAppStateValue).mockResolvedValue("2026-09-01T06:00:00.000Z");
    vi.mocked(applyMonthlyInterest).mockRejectedValueOnce(new Error("lock timeout"));

    const body = await run();

    expect(body.failedOperations).toEqual(["monthly_interest"]);
    expect(setAppState).toHaveBeenCalledWith(
      "last_interest_error",
      OCT_1.toISOString(),
      "lock timeout"
    );
  });
});

describe("GET /api/cron/daily — F1 news", () => {
  const stored = (values: Record<string, string | null>): void => {
    vi.mocked(getAppStateValue).mockImplementation(async (key) => values[key] ?? null);
  };

  beforeEach(() => {
    vi.mocked(applyMonthlyInterest).mockResolvedValue({ applied: false, month: "2026-10" });
    vi.stubEnv("RAPIDAPI_KEY", "test-key");
  });

  it("claims nothing without a key: the day stays free for the run that follows one", async () => {
    vi.stubEnv("RAPIDAPI_KEY", "");
    vi.setSystemTime(OCT_16);
    stored({ last_interest_run: "2026-10-01T06:00:00.000Z" });

    await run();

    expect(claimAppStateDay).not.toHaveBeenCalled();
    expect(refreshF1News).not.toHaveBeenCalled();
    expect(setAppState).not.toHaveBeenCalledWith("last_f1_news_run", expect.anything());
  });

  it("spends no RapidAPI request when today's refresh already ran", async () => {
    vi.setSystemTime(OCT_16);
    stored({ last_interest_run: "2026-10-01T06:00:00.000Z", last_f1_news_run: "2026-10-16T00:00:04.000Z" });

    const body = await run();

    expect(refreshF1News).not.toHaveBeenCalled();
    expect(body.f1News).toEqual({ fetched: 0, stored: 0, skipped: true });
    expect(body.failedOperations).toEqual([]);
  });

  it("refreshes on a new UTC day, and stamps the run only once it succeeded", async () => {
    vi.setSystemTime(OCT_16);
    stored({ last_interest_run: "2026-10-01T06:00:00.000Z", last_f1_news_run: "2026-10-15T00:00:04.000Z" });
    vi.mocked(refreshF1News).mockResolvedValueOnce({ fetched: 25, stored: 3 });

    const body = await run();

    expect(refreshF1News).toHaveBeenCalledTimes(1);
    expect(body.f1News).toEqual({ fetched: 25, stored: 3 });
    expect(setAppState).toHaveBeenCalledWith("last_f1_news_run", OCT_16.toISOString());
  });

  it("claims the day before asking, and spends nothing when the day is already claimed", async () => {
    vi.setSystemTime(OCT_16);
    stored({ last_interest_run: "2026-10-01T06:00:00.000Z", last_f1_news_run: "2026-10-15T00:00:04.000Z" });
    // A run that failed earlier today holds the claim and stamped no success.
    vi.mocked(claimAppStateDay).mockResolvedValueOnce(false);

    const body = await run();

    expect(claimAppStateDay).toHaveBeenCalledWith("last_f1_news_attempt", OCT_16);
    expect(refreshF1News).not.toHaveBeenCalled();
    expect(body.f1News).toEqual({ fetched: 0, stored: 0, skipped: true });
    expect(body.failedOperations).toEqual([]);
  });

  it("records a failure under its own key, never as the day's successful run", async () => {
    vi.setSystemTime(OCT_16);
    stored({ last_interest_run: "2026-10-01T06:00:00.000Z", last_f1_news_run: "2026-10-15T00:00:04.000Z" });
    vi.mocked(refreshF1News).mockRejectedValueOnce(new Error("rapidapi f1 503 on /news"));

    const body = await run();

    expect(body.failedOperations).toEqual(["f1_news"]);
    expect(refreshF1News).toHaveBeenCalledTimes(1);
    expect(setAppState).toHaveBeenCalledWith("last_f1_news_error", OCT_16.toISOString(), "rapidapi f1 503 on /news");
    expect(vi.mocked(setAppState).mock.calls.some(([key]) => key === "last_f1_news_run")).toBe(false);
  });
});

describe("GET /api/cron/daily — sports feeds", () => {
  beforeEach(() => {
    vi.setSystemTime(OCT_16);
    vi.mocked(getAppStateValue).mockResolvedValue("2026-10-01T06:00:00.000Z");
    vi.mocked(applyMonthlyInterest).mockResolvedValue({ applied: false, month: "2026-10" });
  });

  it("reads the feeds once and reports what the read found", async () => {
    vi.mocked(refreshSportsFeeds).mockResolvedValueOnce({ read: 17, sample: ["padel"] });

    const body = await run();

    expect(refreshSportsFeeds).toHaveBeenCalledTimes(1);
    expect(body.sportsFeeds).toEqual({ read: 17, sample: ["padel"] });
    // A provider answering with its sample is reported, not a failed run.
    expect(body.failedOperations).toEqual([]);
    expect(body.success).toBe(true);
  });

  it("records a read that throws by name, with nothing read, and no provider text in the answer", async () => {
    vi.mocked(refreshSportsFeeds).mockRejectedValueOnce(new Error("jolpica 429 at api.jolpi.ca"));

    const body = await run();

    expect(body.failedOperations).toEqual(["sports_feeds"]);
    expect(body.success).toBe(false);
    expect(body.sportsFeeds).toEqual({ read: 0, sample: [] });
    expect(JSON.stringify(body)).not.toContain("jolpica");
  });

  it("does not hold back the money steps: they have run before the feeds are read", async () => {
    const order: string[] = [];
    vi.mocked(createDailySnapshots).mockImplementationOnce(async () => {
      order.push("snapshots");
      return { snapshotsCreated: 4 } as Awaited<ReturnType<typeof createDailySnapshots>>;
    });
    vi.mocked(refreshSportsFeeds).mockImplementationOnce(async () => {
      order.push("sports");
      throw new Error("timed out");
    });

    const body = await run();

    expect(order).toEqual(["snapshots", "sports"]);
    expect(body.snapshotsCreated).toBe(4);
    expect(body.failedOperations).toEqual(["sports_feeds"]);
  });

  it("still reads the feeds after an earlier step failed", async () => {
    vi.mocked(createDailySnapshots).mockRejectedValueOnce(new Error("lock timeout"));
    vi.mocked(refreshSportsFeeds).mockResolvedValueOnce({ read: 17, sample: [] });

    const body = await run();

    expect(body.failedOperations).toEqual(["daily_snapshots"]);
    expect(body.sportsFeeds).toEqual({ read: 17, sample: [] });
  });
});
