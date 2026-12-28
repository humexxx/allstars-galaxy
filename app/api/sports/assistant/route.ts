import { z } from "zod";

import { assistantMessagesSchema, readAssistantRequest } from "@/lib/ai/assistant/body";
import { assistantClient, converse } from "@/lib/ai/assistant/converse";
import { openAssistant } from "@/lib/ai/assistant/gate";
import { streamAssistantTurn } from "@/lib/ai/assistant/respond";
import { featureEffort, featureModel } from "@/lib/ai/models";
import { getAiSettings, recordAiUsage } from "@/lib/services/ai-service";
import { sportsContextNote } from "@/lib/sports/assistant/context";
import { SPORTS_ASSISTANT_SYSTEM } from "@/lib/sports/assistant/prompt";
import { runSportsTool, SPORTS_ASSISTANT_TOOLS } from "@/lib/sports/assistant/tools";
import { getRequestTimeZone } from "@/lib/utils/request-today";
import { sportsAssistantContextSchema } from "@/schemas/sports-assistant";
import type { SportsAssistantEvent, SportsAssistantMessage } from "@/types/sports-assistant";

/**
 * The sports assistant's conversation, streamed back as NDJSON — one
 * `SportsAssistantEvent` per line: text as it is written, a status while a
 * tool runs, a page to open or to refresh, then the turn to keep.
 *
 * A route rather than a server action because it streams. Admins only, as
 * Travel's: every message spends the owner's API credit. Every read and write
 * underneath is the effective user's, so an admin impersonating someone sees
 * and changes that person's favourites.
 */

export const maxDuration = 120;

const bodySchema = z.object({
  messages: assistantMessagesSchema,
  /** Sent when the page changed since the last message, or on the first one. */
  context: sportsAssistantContextSchema.optional(),
});

export async function POST(request: Request): Promise<Response> {
  const gate = await openAssistant("sports", "sports assistant");
  if (!gate.ok) return gate.response;
  const { ctx } = gate;
  const body = await readAssistantRequest(request, bodySchema);
  if (!body.ok) return body.response;

  const userId = ctx.effectiveUserId;
  const [settings, timeZone] = await Promise.all([getAiSettings(), getRequestTimeZone()]);
  const model = featureModel(settings, "sports-assistant");
  const history = body.data.messages as SportsAssistantMessage[];
  const added: SportsAssistantMessage[] = [];
  if (body.data.context) {
    added.push({ role: "system", content: await sportsContextNote(userId, timeZone, body.data.context.path) });
  }

  return streamAssistantTurn<SportsAssistantEvent>({
    added,
    signal: request.signal,
    tag: "sports-assistant",
    run: (send) =>
      converse({
        client: assistantClient(),
        model,
        effort: featureEffort(settings, "sports-assistant"),
        system: SPORTS_ASSISTANT_SYSTEM,
        tools: SPORTS_ASSISTANT_TOOLS,
        runTool: (tool) =>
          runSportsTool(
            tool,
            {
              userId,
              role: ctx.realRole,
              isImpersonating: ctx.isImpersonating,
              timeZone,
            },
            send
          ),
        history,
        added,
        send,
        // The spend is the real account's, never the impersonated one's.
        record: (usage, answeredBy) =>
          recordAiUsage({ userId: ctx.realUser.id, feature: "sports-assistant", model: answeredBy, usage }),
        tag: "sports-assistant",
        signal: request.signal,
      }),
  });
}
