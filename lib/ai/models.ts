/**
 * The Claude models an admin can pick for the app, with their list prices.
 *
 * Prices are US dollars per million tokens, as published when this list was
 * written: they turn the token counts each response reports into the spend
 * Settings shows. A cache write costs 1.25× the input price (the 5-minute
 * cache); a cache read has its own price.
 */
export type AiModel = {
  id: string;
  label: string;
  /** One line for the picker. */
  blurb: string;
  inputPerMTok: number;
  outputPerMTok: number;
  cacheReadPerMTok: number;
  /**
   * Whether a safety decline can be retried server-side on another model.
   * Claude Haiku 5.5 has no fallback: sending the parameter does nothing for
   * it but keep a declined request declined.
   */
  fallbacks: boolean;
  /** The web search tool this model takes: the filtered variant needs a 4.6+ Opus or Sonnet. */
  webSearch: "web_search_20260209" | "web_search_20250305";
};

export const AI_MODELS: readonly AiModel[] = [
  {
    id: "claude-opus-5-5",
    label: "Claude Opus 5.5",
    blurb: "The most careful planner. $4 in / $20 out per million tokens.",
    inputPerMTok: 4,
    outputPerMTok: 20,
    cacheReadPerMTok: 0.2,
    fallbacks: true,
    webSearch: "web_search_20260209",
  },
  {
    id: "claude-sonnet-5-5",
    label: "Claude Sonnet 5.5",
    blurb: "Fast and capable, at half Opus's price. $2 in / $10 out.",
    inputPerMTok: 2,
    outputPerMTok: 10,
    cacheReadPerMTok: 0.2,
    fallbacks: true,
    webSearch: "web_search_20260209",
  },
  {
    id: "claude-haiku-5-5",
    label: "Claude Haiku 5.5",
    blurb: "The cheapest, for simple edits. $0.10 in / $0.50 out.",
    inputPerMTok: 0.1,
    outputPerMTok: 0.5,
    cacheReadPerMTok: 0.01,
    fallbacks: false,
    webSearch: "web_search_20250305",
  },
];

/** How much the model reasons before it answers: less is faster and cheaper. */
export const AI_EFFORTS = [
  { id: "low", label: "Low", blurb: "Fastest. Enough for reading, matching and filling in forms." },
  { id: "medium", label: "Medium", blurb: "Thinks a step further before answering, and takes longer." },
  { id: "high", label: "High", blurb: "The most careful, and the slowest and dearest." },
] as const;

export type AiEffort = (typeof AI_EFFORTS)[number]["id"];

export const AI_EFFORT_IDS = AI_EFFORTS.map((e) => e.id) as [AiEffort, ...AiEffort[]];

export const DEFAULT_AI_EFFORT: AiEffort = "low";

export function aiEffort(id: string | null | undefined): AiEffort {
  return AI_EFFORTS.find((e) => e.id === id)?.id ?? DEFAULT_AI_EFFORT;
}

/** Web search is billed per search on top of the tokens its results add. */
export const WEB_SEARCH_USD = 0.01;

/** What answers until an admin picks another: nothing the assistants do needs long reasoning. */
export const DEFAULT_AI_MODEL = "claude-haiku-5-5";

export const AI_MODEL_IDS = AI_MODELS.map((m) => m.id) as [string, ...string[]];

/** What the plan's API credit gives each month (Max 5x). */
export const MONTHLY_AI_CREDIT_USD = 100;

/**
 * What one granted account may spend in any 24 hours. The credit is the
 * owner's and each request can run to several model calls, so a granted
 * account (or a stolen session of one) gets a ceiling. Admins are not held
 * to it.
 */
export const DAILY_AI_LIMIT_USD = 5;

export function aiModel(id: string | null | undefined): AiModel {
  return (
    AI_MODELS.find((m) => m.id === id) ?? AI_MODELS.find((m) => m.id === DEFAULT_AI_MODEL) ?? AI_MODELS[0]
  );
}

/** What the app asks a model to do: each can be given its own model and effort in Settings. */
export const AI_FEATURES = [
  { id: "plans-assistant", label: "Plans assistant" },
  { id: "trading-assistant", label: "Trading assistant" },
  { id: "travel-assistant", label: "Travel assistant" },
  { id: "sports-assistant", label: "Sports assistant" },
  { id: "plan-sheet", label: "Spreadsheet check" },
] as const;

export type AiFeature = (typeof AI_FEATURES)[number]["id"];

export const AI_FEATURE_IDS = AI_FEATURES.map((f) => f.id) as [AiFeature, ...AiFeature[]];

export type AiFeatureModels = Partial<Record<AiFeature, string>>;

export type AiFeatureEfforts = Partial<Record<AiFeature, AiEffort>>;

/** The model a feature answers with: its own when one was picked, else the app's. */
export function featureModel(
  settings: { model: string; featureModels: AiFeatureModels },
  feature: AiFeature
): AiModel {
  return aiModel(settings.featureModels[feature] ?? settings.model);
}

/** The effort a feature answers at: its own when one was picked, else the app's. */
export function featureEffort(
  settings: { effort: AiEffort; featureEfforts?: AiFeatureEfforts },
  feature: AiFeature
): AiEffort {
  return settings.featureEfforts?.[feature] ?? settings.effort;
}

/**
 * The rates a response is booked at. A model outside the list (a safety
 * fallback's) is priced as the dearest one, so the spend shown never runs low.
 */
export function aiRates(id: string): AiModel {
  return AI_MODELS.find((m) => m.id === id) ?? AI_MODELS[0];
}

export type AiTokenUsage = {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
  server_tool_use?: { web_search_requests?: number | null } | null;
};

/** A response's cost in dollars, from the usage it reports. */
export function aiCost(model: AiModel, usage: AiTokenUsage): number {
  const written = usage.cache_creation_input_tokens ?? 0;
  const read = usage.cache_read_input_tokens ?? 0;
  return (
    (usage.input_tokens * model.inputPerMTok +
      written * model.inputPerMTok * 1.25 +
      read * model.cacheReadPerMTok +
      usage.output_tokens * model.outputPerMTok) /
      1_000_000 +
    (usage.server_tool_use?.web_search_requests ?? 0) * WEB_SEARCH_USD
  );
}
