import { describe, expect, it, vi } from "vitest";

import * as schema from "./schema";

describe("database client", () => {
  it("never queues a second query on a busy connection: the transaction pooler loses its answer", async () => {
    vi.stubEnv("SKIP_ENV_VALIDATION", "1");
    const { client } = await vi.importActual<typeof import("./index")>("./index");
    expect((client.options as unknown as { max_pipeline: number }).max_pipeline).toBe(0);
    expect(client.options.prepare).toBe(false);
    await client.end({ timeout: 1 });
  });

  it("opens a connection without the driver's type lookup, a round trip of its own", async () => {
    vi.stubEnv("SKIP_ENV_VALIDATION", "1");
    const { client } = await vi.importActual<typeof import("./index")>("./index");
    expect(client.options.fetch_types).toBe(false);
  });

  it("reads and writes every array column without the driver's array parsers", () => {
    const columns = [
      { column: schema.users.disabledModules, filled: ["a", "b c"] },
      { column: schema.users.enabledFeatures, filled: ["ai"] },
      { column: schema.transactions.withdrawalTransactionIds, filled: ["x", "y"] },
      { column: schema.roadPaths.scheduleDays, filled: [1, 3] },
      { column: schema.userSportsTeamFilters.teamIds, filled: ["17", 'quo"te'] },
    ];
    for (const { column, filled } of columns) {
      for (const value of [[], filled]) {
        const sent = column.mapToDriverValue(value as never);
        expect(typeof sent).toBe("string");
        expect(column.mapFromDriverValue(sent as never)).toEqual(value);
      }
    }
  });
});
