import { describe, expect, it, vi } from "vitest";

import { aiModel } from "@/lib/ai/models";

import { ASSISTANT_EFFORT, warmAssistant } from "./converse";
import { claimWarmUp, releaseWarmUp } from "./warm-claim";

describe("claimWarmUp", () => {
  it("warms a prefix once, then again only when the cache would have let go", () => {
    const t0 = 1_000_000;
    expect(claimWarmUp("plans", "m-claim", t0)).toBe(true);
    expect(claimWarmUp("plans", "m-claim", t0 + 60_000)).toBe(false);
    expect(claimWarmUp("travel", "m-claim", t0 + 60_000)).toBe(true);
    expect(claimWarmUp("plans", "m-claim", t0 + 5 * 60_000)).toBe(true);
  });

  it("can be tried again at once after a failed warm-up", () => {
    expect(claimWarmUp("sports", "m-release", 0)).toBe(true);
    releaseWarmUp("sports", "m-release");
    expect(claimWarmUp("sports", "m-release", 1)).toBe(true);
  });
});

describe("warmAssistant", () => {
  it("asks for no output and marks the system prompt as the cache point, at the chats' own effort", async () => {
    const usage = { input_tokens: 3, output_tokens: 0, cache_creation_input_tokens: 5000 };
    const create = vi.fn().mockResolvedValue({ usage });
    const client = { beta: { messages: { create } } } as never;
    const tools = [{ name: "echo", description: "Echo", input_schema: { type: "object" as const } }];

    expect(await warmAssistant({ client, model: aiModel("claude-haiku-5-5"), system: "You echo.", tools })).toBe(usage);
    expect(create).toHaveBeenCalledWith({
      model: "claude-haiku-5-5",
      max_tokens: 0,
      output_config: { effort: ASSISTANT_EFFORT },
      system: [{ type: "text", text: "You echo.", cache_control: { type: "ephemeral" } }],
      tools,
      messages: [{ role: "user", content: "warmup" }],
    });
  });
});
