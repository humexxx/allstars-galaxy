import { describe, expect, it, vi } from "vitest";

describe("database client", () => {
  it("never queues a second query on a busy connection: the transaction pooler loses its answer", async () => {
    vi.stubEnv("SKIP_ENV_VALIDATION", "1");
    const { client } = await vi.importActual<typeof import("./index")>("./index");
    expect((client.options as unknown as { max_pipeline: number }).max_pipeline).toBe(0);
    expect(client.options.prepare).toBe(false);
    await client.end({ timeout: 1 });
  });
});
