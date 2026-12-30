import { z } from "zod";

import { assistantMessagesSchema, readAssistantRequest } from "@/lib/ai/assistant/body";
import { assistantClient } from "@/lib/ai/assistant/converse";
import { openAssistant } from "@/lib/ai/assistant/gate";
import { streamAssistantTurn } from "@/lib/ai/assistant/respond";
import { featureEffort, featureModel } from "@/lib/ai/models";
import { converse } from "@/lib/trading/assistant/converse";
import { tradingContextNote } from "@/lib/trading/assistant/prompt";
import { getAiSettings, recordAiUsage } from "@/lib/services/ai-service";
import { getRequestTimeZone } from "@/lib/utils/request-today";
import type { TradingAssistantEvent, TradingAssistantMessage } from "@/types/trading-assistant";

/**
 * The trading assistant's conversation, streamed back as NDJSON — one
 * `TradingAssistantEvent` per line: text as it is written, a status while a
 * tool runs, a proposal card, then the turn to keep.
 *
 * A route rather than a server action because it streams. Auth is the same
 * gate the actions use, and every read and write underneath is scoped to the
 * effective user, so an admin impersonating someone keeps that person's journal.
 */

export const maxDuration = 120;

const bodySchema = z.object({
  messages: assistantMessagesSchema,
  /** Sent on the first message: the model is told the date, time and zone. */
  context: z.object({}).optional(),
});

export async function POST(request: Request): Promise<Response> {
  const gate = await openAssistant("trading", "trading assistant");
  if (!gate.ok) return gate.response;
  const { ctx } = gate;
  const body = await readAssistantRequest(request, bodySchema);
  if (!body.ok) return body.response;

  const [timeZone, settings] = await Promise.all([getRequestTimeZone(), getAiSettings()]);
  const model = featureModel(settings, "trading-assistant");
  const history = body.data.messages as TradingAssistantMessage[];
  const added: TradingAssistantMessage[] = [];
  if (body.data.context) added.push({ role: "system", content: tradingContextNote(timeZone, new Date()) });

  return streamAssistantTurn<TradingAssistantEvent>({
    added,
    signal: request.signal,
    tag: "trading-assistant",
    run: (send) =>
      converse({
        client: assistantClient(),
        model,
        effort: featureEffort(settings, "trading-assistant"),
        context: { userId: ctx.effectiveUserId, timeZone },
        history,
        added,
        send,
        // The spend is the real account's, never the impersonated one's.
        record: (usage, answeredBy) =>
          recordAiUsage({ userId: ctx.realUser.id, feature: "trading-assistant", model: answeredBy, usage }),
        signal: request.signal,
      }),
  });
}
