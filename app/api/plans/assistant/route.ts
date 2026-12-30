import { z } from "zod";

import { assistantMessagesSchema, readAssistantRequest } from "@/lib/ai/assistant/body";
import { assistantClient } from "@/lib/ai/assistant/converse";
import { openAssistant } from "@/lib/ai/assistant/gate";
import { streamAssistantTurn } from "@/lib/ai/assistant/respond";
import { featureEffort, featureModel } from "@/lib/ai/models";
import { converse } from "@/lib/plans/assistant/converse";
import { getAiSettings, recordAiUsage } from "@/lib/services/ai-service";
import { listUserPlans } from "@/lib/services/finance-plan-service";
import { planOperationContext } from "@/lib/services/finance-plan-operations";
import { idSchema } from "@/schemas/common";
import type { PlansAssistantEvent, PlansAssistantMessage } from "@/types/plans-assistant";

/**
 * The plans assistant's conversation, streamed back as NDJSON — one
 * `PlansAssistantEvent` per line: text as it is written, a status while a
 * tool runs, a proposal card, then the turn to keep.
 *
 * A route rather than a server action because it streams. Auth is the same
 * gate the actions use, and every read and write underneath is scoped to the
 * effective user, so an admin impersonating someone plans that person's money.
 */

// A reply that reads two plans and proposes a whole new one takes a while.
export const maxDuration = 120;

const bodySchema = z.object({
  messages: assistantMessagesSchema,
  /** Sent when the page changed since the last message, or on the first one. */
  context: z.object({ planId: idSchema.nullable() }).optional(),
});

export async function POST(request: Request): Promise<Response> {
  const gate = await openAssistant("plans", "plans assistant");
  if (!gate.ok) return gate.response;
  const { ctx } = gate;
  const body = await readAssistantRequest(request, bodySchema);
  if (!body.ok) return body.response;

  const [context, settings] = await Promise.all([
    planOperationContext(ctx.effectiveUserId),
    getAiSettings(),
  ]);
  const model = featureModel(settings, "plans-assistant");
  const history = body.data.messages as PlansAssistantMessage[];
  const added: PlansAssistantMessage[] = [];
  if (body.data.context) {
    added.push({ role: "system", content: await contextNote(context.userId, context.today, body.data.context.planId) });
  }

  return streamAssistantTurn<PlansAssistantEvent>({
    added,
    signal: request.signal,
    tag: "plans-assistant",
    run: (send) =>
      converse({
        client: assistantClient(),
        model,
        effort: featureEffort(settings, "plans-assistant"),
        context,
        history,
        added,
        send,
        // The spend is the real account's, never the impersonated one's.
        record: (usage, answeredBy) =>
          recordAiUsage({ userId: ctx.realUser.id, feature: "plans-assistant", model: answeredBy, usage }),
        signal: request.signal,
      }),
  });
}

/** Today on the reader's calendar, and the plan they are looking at. */
async function contextNote(userId: string, today: Date, planId: string | null): Promise<string> {
  const plan = planId ? (await listUserPlans(userId)).find((p) => p.id === planId) : undefined;
  const page = plan
    ? `The user has the plan "${plan.name}" (id ${plan.id}) open.`
    : "The user is on the list of their plans.";
  return `Today is ${today.toISOString().slice(0, 10)}. ${page}`;
}
