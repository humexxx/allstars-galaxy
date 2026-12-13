import "server-only";

import type Anthropic from "@anthropic-ai/sdk";

import type { AiModel } from "@/lib/ai/models";
import { PLANS_ASSISTANT_TOOLS } from "@/lib/plans/assistant/converse";
import { PLANS_ASSISTANT_SYSTEM } from "@/lib/plans/assistant/prompt";
import { SPORTS_ASSISTANT_SYSTEM } from "@/lib/sports/assistant/prompt";
import { SPORTS_ASSISTANT_TOOLS } from "@/lib/sports/assistant/tools";
import { TRADING_ASSISTANT_TOOLS } from "@/lib/trading/assistant/converse";
import { TRADING_ASSISTANT_SYSTEM } from "@/lib/trading/assistant/prompt";
import { travelAssistantTools } from "@/lib/travel/assistant/converse";
import { TRAVEL_ASSISTANT_SYSTEM } from "@/lib/travel/assistant/prompt";
import type { AppModule } from "@/lib/access/modules";

export const ASSISTANT_KINDS = ["plans", "trading", "travel", "sports"] as const;
export type AssistantKind = (typeof ASSISTANT_KINDS)[number];

type Prefix = { module: AppModule; system: string; tools: (model: AiModel) => Anthropic.Beta.BetaToolUnion[] };

/** Each chat's fixed opening, exactly as its route sends it: what a warm-up writes to the cache. */
export const ASSISTANT_PREFIX: Record<AssistantKind, Prefix> = {
  plans: { module: "plans", system: PLANS_ASSISTANT_SYSTEM, tools: () => PLANS_ASSISTANT_TOOLS },
  trading: { module: "trading", system: TRADING_ASSISTANT_SYSTEM, tools: () => TRADING_ASSISTANT_TOOLS },
  travel: { module: "travel", system: TRAVEL_ASSISTANT_SYSTEM, tools: travelAssistantTools },
  sports: { module: "sports", system: SPORTS_ASSISTANT_SYSTEM, tools: () => SPORTS_ASSISTANT_TOOLS },
};
