import "server-only";

import { z } from "zod";

/**
 * The most one assistant request may carry. A conversation is text and image
 * URLs, never the images themselves, so half a megabyte is a very long one;
 * past it the body is refused before it is parsed or sent on to the model.
 */
export const MAX_ASSISTANT_BODY_BYTES = 512 * 1024;

/**
 * The conversation every assistant route takes. The shapes are the API's to
 * check; this only bounds what one request carries.
 */
export const assistantMessagesSchema = z
  .array(z.looseObject({ role: z.enum(["user", "assistant", "system"]), content: z.unknown() }))
  .min(1)
  .max(400);

export type AssistantBody = { tooLarge: true } | { tooLarge: false; json: unknown };

/**
 * A request's JSON body, read under the ceiling. `json` is null for a body
 * that is not JSON. The declared length is checked first, then the bytes as
 * they arrive: a chunked body declares none.
 */
export async function readAssistantBody(request: Request): Promise<AssistantBody> {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_ASSISTANT_BODY_BYTES) return { tooLarge: true };
  if (!request.body) return { tooLarge: false, json: null };

  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_ASSISTANT_BODY_BYTES) {
      await reader.cancel().catch(() => undefined);
      return { tooLarge: true };
    }
    text += decoder.decode(value, { stream: true });
  }
  text += decoder.decode();

  try {
    return { tooLarge: false, json: JSON.parse(text) as unknown };
  } catch {
    return { tooLarge: false, json: null };
  }
}

/** The answer to a body over the ceiling. */
export function bodyTooLarge(): Response {
  return Response.json(
    { error: "This conversation is too long to send. Start a new one." },
    { status: 413 }
  );
}

export type AssistantRequest<T> = { ok: false; response: Response } | { ok: true; data: T };

/** A chat request's body under the ceiling and in its schema, or the 413 / 400 that refuses it. */
export async function readAssistantRequest<T>(
  request: Request,
  schema: z.ZodType<T>
): Promise<AssistantRequest<T>> {
  const body = await readAssistantBody(request);
  if (body.tooLarge) return { ok: false, response: bodyTooLarge() };
  const parsed = schema.safeParse(body.json);
  if (!parsed.success) {
    return { ok: false, response: Response.json({ error: "Invalid request" }, { status: 400 }) };
  }
  return { ok: true, data: parsed.data };
}
