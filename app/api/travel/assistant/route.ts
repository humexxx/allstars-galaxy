import { NextResponse } from "next/server";
import { z } from "zod";

import { canUseAssistant } from "@/lib/ai/assistant/access";
import { bodyTooLarge, readAssistantBody } from "@/lib/ai/assistant/body";
import { assistantClient } from "@/lib/ai/assistant/converse";
import { streamAssistantTurn } from "@/lib/ai/assistant/respond";
import { featureEffort, featureModel } from "@/lib/ai/models";
import { getAiSettings, recordAiUsage } from "@/lib/services/ai-service";
import { getEffectiveContext } from "@/lib/services/impersonation";
import { isModuleEnabled } from "@/lib/services/module-access-service";
import { listAssistantTrips } from "@/lib/services/travel-assistant-service";
import { converse } from "@/lib/travel/assistant/converse";
import { getRequestTodayIso } from "@/lib/utils/request-today";
import { idSchema } from "@/schemas/common";
import type { TravelAssistantEvent, TravelAssistantMessage } from "@/types/travel-assistant";

/**
 * The travel assistant's conversation, streamed back as NDJSON — one
 * `TravelAssistantEvent` per line: text as it is written, a status while a
 * tool runs, a proposal card, then the turn to keep.
 *
 * A route rather than a server action because it streams. Auth is the same
 * gate the actions use, and every read and write underneath is scoped to the
 * effective user, so an admin impersonating someone plans that person's trips.
 */

// A reply that reads two trips and proposes a whole holiday takes a while.
export const maxDuration = 120;

const bodySchema = z.object({
  // Shapes are the API's to check; this only bounds what one request carries.
  messages: z
    .array(z.looseObject({ role: z.enum(["user", "assistant", "system"]), content: z.unknown() }))
    .min(1)
    .max(400),
  /** Sent when the page changed since the last message, or on the first one. */
  context: z.object({ tripId: idSchema.nullable() }).optional(),
});

export async function POST(request: Request): Promise<Response> {
  const ctx = await getEffectiveContext();
  if (!ctx) return NextResponse.json({ error: "Sign in again" }, { status: 401 });
  if (!(await isModuleEnabled(ctx.effectiveUserId, "travel"))) {
    return NextResponse.json({ error: "This module is not enabled for your account" }, { status: 403 });
  }
  if (!(await canUseAssistant(ctx))) {
    return NextResponse.json({ error: "The travel assistant is not available" }, { status: 403 });
  }

  const body = await readAssistantBody(request);
  if (body.tooLarge) return bodyTooLarge();
  const parsed = bodySchema.safeParse(body.json);
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });

  const userId = ctx.effectiveUserId;
  const settings = await getAiSettings();
  const model = featureModel(settings, "travel-assistant");
  const history = parsed.data.messages as TravelAssistantMessage[];
  const added: TravelAssistantMessage[] = [];
  // Read before the stream starts: the cookie is the request's.
  const today = await getRequestTodayIso();
  if (parsed.data.context) {
    added.push({ role: "system", content: await contextNote(userId, parsed.data.context.tripId, today) });
  }

  return streamAssistantTurn<TravelAssistantEvent>({
    added,
    signal: request.signal,
    tag: "travel-assistant",
    run: (send) =>
      converse({
        client: assistantClient(),
        model,
        effort: featureEffort(settings, "travel-assistant"),
        userId,
        today,
        history,
        added,
        send,
        // The spend is the real account's, never the impersonated one's.
        record: (usage, answeredBy) =>
          recordAiUsage({ userId: ctx.realUser.id, feature: "travel-assistant", model: answeredBy, usage }),
        signal: request.signal,
      }),
  });
}

/** Today on the reader's calendar, and what they are looking at. */
async function contextNote(userId: string, tripId: string | null, today: string): Promise<string> {
  const trip = tripId ? (await listAssistantTrips(userId)).find((t) => t.id === tripId) : undefined;
  const page = trip
    ? `The user has the trip "${trip.title}" (id ${trip.id}) open.`
    : "The user is on the list of their trips.";
  return `Today is ${today}. ${page}`;
}
