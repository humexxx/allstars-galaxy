import { z } from "zod";

import { assistantMessagesSchema, readAssistantRequest } from "@/lib/ai/assistant/body";
import { assistantClient } from "@/lib/ai/assistant/converse";
import { openAssistant } from "@/lib/ai/assistant/gate";
import { streamAssistantTurn } from "@/lib/ai/assistant/respond";
import { featureEffort, featureModel } from "@/lib/ai/models";
import { getAiSettings, recordAiUsage } from "@/lib/services/ai-service";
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
  messages: assistantMessagesSchema,
  /** Sent when the page changed since the last message, or on the first one. */
  context: z.object({ tripId: idSchema.nullable() }).optional(),
});

export async function POST(request: Request): Promise<Response> {
  const gate = await openAssistant("travel", "travel assistant");
  if (!gate.ok) return gate.response;
  const { ctx } = gate;
  const body = await readAssistantRequest(request, bodySchema);
  if (!body.ok) return body.response;

  const userId = ctx.effectiveUserId;
  const settings = await getAiSettings();
  const model = featureModel(settings, "travel-assistant");
  const history = body.data.messages as TravelAssistantMessage[];
  const added: TravelAssistantMessage[] = [];
  // Read before the stream starts: the cookie is the request's.
  const today = await getRequestTodayIso();
  if (body.data.context) {
    added.push({ role: "system", content: await contextNote(userId, body.data.context.tripId, today) });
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
