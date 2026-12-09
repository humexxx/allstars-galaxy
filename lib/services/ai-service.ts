import "server-only";

import { eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { aiSettings, aiUsage } from "@/db/schema";
import {
  AI_FEATURE_IDS,
  AI_MODEL_IDS,
  aiCost,
  aiEffort,
  aiModel,
  aiRates,
  type AiFeatureModels,
  type AiTokenUsage,
} from "@/lib/ai/models";
import type { UpdateAiSettingsData } from "@/schemas/ai-settings";
import type { AiSettings, AiUsageSummary } from "@/types/ai";

/** The stored per-feature models, less any feature or model since retired. */
function featureModels(stored: Record<string, string> | null | undefined): AiFeatureModels {
  const kept: AiFeatureModels = {};
  for (const feature of AI_FEATURE_IDS) {
    const model = stored?.[feature];
    if (model && AI_MODEL_IDS.includes(model)) kept[feature] = model;
  }
  return kept;
}

/** The app's AI settings, with the defaults filled in when nothing is saved. */
export async function getAiSettings(): Promise<AiSettings> {
  const [row] = await db.select().from(aiSettings).where(eq(aiSettings.id, 1));
  return {
    // A model since retired from the list falls back to the default.
    model: aiModel(row?.model).id,
    effort: aiEffort(row?.effort),
    featureModels: featureModels(row?.featureModels),
    apiKeyExpiresOn: row?.apiKeyExpiresOn ?? null,
  };
}

export async function updateAiSettings(
  userId: string,
  data: UpdateAiSettingsData
): Promise<AiSettings> {
  const { featureModel, ...fields } = data;
  let models: AiFeatureModels | undefined;
  if (featureModel) {
    models = { ...(await getAiSettings()).featureModels };
    if (featureModel.model === null) delete models[featureModel.feature];
    else models[featureModel.feature] = featureModel.model;
  }
  const values = {
    ...fields,
    ...(models ? { featureModels: models } : {}),
    updatedBy: userId,
    updatedAt: new Date(),
  };
  await db
    .insert(aiSettings)
    .values({ id: 1, ...values })
    .onConflictDoUpdate({ target: aiSettings.id, set: values });
  return getAiSettings();
}

/**
 * One Claude call's spend, under the model the API says answered it. A model
 * not on our list (a safety fallback's) is priced at the default's rates.
 */
export async function recordAiUsage(entry: {
  userId: string;
  feature: string;
  model: string;
  usage: AiTokenUsage;
}): Promise<void> {
  const model = aiRates(entry.model);
  await db.insert(aiUsage).values({
    userId: entry.userId,
    feature: entry.feature,
    model: entry.model,
    inputTokens: entry.usage.input_tokens,
    outputTokens: entry.usage.output_tokens,
    cacheCreationInputTokens: entry.usage.cache_creation_input_tokens ?? 0,
    cacheReadInputTokens: entry.usage.cache_read_input_tokens ?? 0,
    costUsd: aiCost(model, entry.usage).toFixed(6),
  });
}

/**
 * Today's spend and the last six months', on the reader's calendar.
 *
 * Months are calendar months: the plan's credit renews on its own billing
 * day, which no API exposes to an individual account.
 */
export async function getAiUsageSummary(timeZone: string, today: string): Promise<AiUsageSummary> {
  const local = sql`(${aiUsage.createdAt} at time zone ${timeZone})`;
  const thisMonth = today.slice(0, 7);
  const [y, m] = thisMonth.split("-").map(Number);
  const since = new Date(Date.UTC(y, m - 6, 1)).toISOString().slice(0, 10);

  const [months, [day]] = await Promise.all([
    db
      .select({
        month: sql<string>`to_char(date_trunc('month', ${local}), 'YYYY-MM')`,
        costUsd: sql<string>`sum(${aiUsage.costUsd})`,
        requests: sql<number>`count(*)::int`,
      })
      .from(aiUsage)
      .where(sql`${local} >= ${since}::date`)
      // By position: the time zone is a parameter, and Postgres will not
      // match a GROUP BY expression to a SELECT one across two parameters.
      .groupBy(sql`1`)
      .orderBy(sql`1 desc`),
    db
      .select({
        costUsd: sql<string | null>`sum(${aiUsage.costUsd})`,
        requests: sql<number>`count(*)::int`,
      })
      .from(aiUsage)
      .where(sql`${local}::date = ${today}::date`),
  ]);

  const byMonth = months.map((r) => ({
    month: r.month,
    costUsd: Number(r.costUsd),
    requests: r.requests,
  }));
  if (byMonth[0]?.month !== thisMonth) byMonth.unshift({ month: thisMonth, costUsd: 0, requests: 0 });

  return {
    today: { costUsd: Number(day?.costUsd ?? 0), requests: day?.requests ?? 0 },
    months: byMonth,
  };
}
