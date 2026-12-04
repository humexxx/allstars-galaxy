import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({ db: { insert: vi.fn() } }));

import { db } from "@/db";

import { refreshF1News } from "./rapidapi-f1-news-service";

const ORIGINAL = process.env.RAPIDAPI_KEY;

afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.RAPIDAPI_KEY;
  else process.env.RAPIDAPI_KEY = ORIGINAL;
  vi.unstubAllGlobals();
});

describe("refreshF1News", () => {
  it("skips quietly when no key is configured — the feed is optional", async () => {
    delete process.env.RAPIDAPI_KEY;
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);

    await expect(refreshF1News()).resolves.toEqual({ fetched: 0, stored: 0, skipped: true });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each([
    ["a payload of another shape", { message: "You have exceeded the quota" }],
    ["an empty window", { data: [] }],
    ["articles without an id or a headline", [{ description: "no id" }]],
  ])("throws on %s, so the cron records an error and not a run", async (_label, payload) => {
    process.env.RAPIDAPI_KEY = "test-key";
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify(payload), { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);

    await expect(refreshF1News()).rejects.toThrow("no articles parsed");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(db.insert).not.toHaveBeenCalled();
  });
});
