import { afterEach, describe, expect, it, vi } from "vitest";

const results: unknown[][] = [];
const calls = { values: [] as unknown[], set: [] as unknown[], joins: 0 };

function chain(rows: unknown[]) {
  const c: Record<string, unknown> = {};
  for (const m of ["from", "where", "orderBy", "returning"]) c[m] = vi.fn(() => c);
  c.innerJoin = vi.fn(() => {
    calls.joins += 1;
    return c;
  });
  c.values = vi.fn((v: unknown) => {
    calls.values.push(v);
    return c;
  });
  c.set = vi.fn((v: unknown) => {
    calls.set.push(v);
    return c;
  });
  c.then = (ok: (r: unknown[]) => unknown) => Promise.resolve(rows).then(ok);
  return c;
}

vi.mock("@/db", () => ({
  db: {
    select: vi.fn(() => chain(results.shift() ?? [])),
    insert: vi.fn(() => chain(results.shift() ?? [])),
    update: vi.fn(() => chain(results.shift() ?? [])),
    execute: vi.fn(async () => []),
    transaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => {
      const { db } = await import("@/db");
      return cb(db);
    }),
  },
}));

import { db } from "@/db";
import { Refusal } from "@/lib/errors/refusal";

import {
  createIntegrationRequest,
  listAllIntegrationRequests,
  listMyIntegrationRequests,
  setIntegrationRequestStatus,
} from "./integration-requests-service";

const USER = "00000000-0000-4000-8000-000000000001";
const AT = new Date("2026-12-20T10:00:00.000Z");
const ROW = {
  id: "r1",
  userId: USER,
  name: "Uber Eats",
  purpose: "Order dinner",
  url: "https://ubereats.com",
  status: "new" as const,
  createdAt: AT,
  updatedAt: AT,
};

afterEach(() => {
  results.length = 0;
  calls.values.length = 0;
  calls.set.length = 0;
  calls.joins = 0;
  vi.clearAllMocks();
});

describe("createIntegrationRequest", () => {
  const data = { name: "Uber Eats", purpose: "Order dinner", url: "https://ubereats.com" };

  it("stores it for the user and returns it with an ISO date", async () => {
    results.push([{ total: 4 }], [ROW]);
    const request = await createIntegrationRequest(USER, data);
    expect(calls.values).toEqual([{ userId: USER, ...data }]);
    expect(request).toEqual({
      id: "r1",
      name: "Uber Eats",
      purpose: "Order dinner",
      url: "https://ubereats.com",
      status: "new",
      createdAt: "2026-12-20T10:00:00.000Z",
    });
  });

  it("refuses a sixth suggestion within a day and stores nothing", async () => {
    results.push([{ total: 5 }]);
    await expect(createIntegrationRequest(USER, data)).rejects.toBeInstanceOf(Refusal);
    expect(db.insert).not.toHaveBeenCalled();
  });
});

describe("listMyIntegrationRequests", () => {
  it("maps the user's rows", async () => {
    results.push([ROW]);
    const mine = await listMyIntegrationRequests(USER);
    expect(mine).toHaveLength(1);
    expect(mine[0].createdAt).toBe("2026-12-20T10:00:00.000Z");
    expect(mine[0]).not.toHaveProperty("userId");
  });
});

describe("listAllIntegrationRequests", () => {
  it("joins who sent each one", async () => {
    results.push([{ request: ROW, userName: "Jason", userEmail: "j@example.com" }]);
    const all = await listAllIntegrationRequests();
    expect(calls.joins).toBe(1);
    expect(all[0]).toMatchObject({ id: "r1", userId: USER, userName: "Jason", userEmail: "j@example.com" });
  });
});

describe("setIntegrationRequestStatus", () => {
  it("sets the status and stamps updatedAt", async () => {
    results.push([{ ...ROW, status: "planned" }]);
    const updated = await setIntegrationRequestStatus({ id: "r1", status: "planned" });
    expect(updated?.status).toBe("planned");
    expect(calls.set[0]).toMatchObject({ status: "planned" });
    expect((calls.set[0] as { updatedAt: unknown }).updatedAt).toBeInstanceOf(Date);
  });

  it("returns null when no row has that id", async () => {
    results.push([]);
    expect(await setIntegrationRequestStatus({ id: "r9", status: "done" })).toBeNull();
  });
});

describe("the daily guard under parallel calls", () => {
  it("counts and inserts inside one transaction that first takes the account's lock", async () => {
    results.push([{ total: 0 }], [{ id: "r1", userId: "u1", name: "Uber Eats", purpose: null, url: null, status: "new", createdAt: new Date(), updatedAt: new Date() }]);
    await createIntegrationRequest("u1", { name: "Uber Eats" } as never);
    expect(db.transaction).toHaveBeenCalledTimes(1);
    expect(db.execute).toHaveBeenCalledTimes(1);
  });
});
