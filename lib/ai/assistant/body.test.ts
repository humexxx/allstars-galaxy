import { describe, expect, it } from "vitest";

import {
  assistantMessagesSchema,
  bodyTooLarge,
  MAX_ASSISTANT_BODY_BYTES,
  readAssistantBody,
  readAssistantRequest,
} from "./body";

const request = (body: BodyInit | null, headers: Record<string, string> = {}): Request =>
  new Request("http://localhost/api/sports/assistant", {
    method: "POST",
    body,
    headers,
    ...(body instanceof ReadableStream ? { duplex: "half" } : {}),
  } as RequestInit);

describe("readAssistantBody", () => {
  it("parses a body under the ceiling", async () => {
    expect(await readAssistantBody(request(JSON.stringify({ messages: ["hola ñ"] })))).toEqual({
      tooLarge: false,
      json: { messages: ["hola ñ"] },
    });
  });

  it("reads a body that is not JSON, or no body at all, as null", async () => {
    expect(await readAssistantBody(request("not json"))).toEqual({ tooLarge: false, json: null });
    expect(await readAssistantBody(request(null))).toEqual({ tooLarge: false, json: null });
  });

  it("refuses on the declared length alone, before reading a byte", async () => {
    const declared = request("{}", { "content-length": String(MAX_ASSISTANT_BODY_BYTES + 1) });
    expect(await readAssistantBody(declared)).toEqual({ tooLarge: true });
    expect(declared.bodyUsed).toBe(false);
  });

  it("refuses a body past the ceiling that declared no length", async () => {
    const chunk = new TextEncoder().encode("a".repeat(64 * 1024));
    let sent = 0;
    const stream = new ReadableStream<Uint8Array>({
      pull(controller): void {
        sent += 1;
        if (sent > 20) controller.close();
        else controller.enqueue(chunk);
      },
    });
    expect(await readAssistantBody(request(stream))).toEqual({ tooLarge: true });
    // Stopped at the ceiling, not read to the end.
    expect(sent).toBeLessThan(20);
  });

  it("answers 413", () => {
    expect(bodyTooLarge().status).toBe(413);
  });
});

describe("readAssistantRequest", () => {
  const messages = [{ role: "user", content: "hola" }];

  it("hands back what the schema read", async () => {
    expect(await readAssistantRequest(request(JSON.stringify(messages)), assistantMessagesSchema)).toEqual({
      ok: true,
      data: messages,
    });
  });

  it.each([
    [413, request("{}", { "content-length": String(MAX_ASSISTANT_BODY_BYTES + 1) })],
    [400, request("not json")],
    [400, request("[]")],
  ])("answers %i to a body it refuses", async (status, refused) => {
    const read = await readAssistantRequest(refused, assistantMessagesSchema);
    expect(read.ok ? null : read.response.status).toBe(status);
  });
});
