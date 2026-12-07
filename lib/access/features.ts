/**
 * What an admin can grant to one account on top of its modules. The opposite
 * default from a module: a feature costs the owner something, so everyone
 * starts without it and what is stored is the list turned ON
 * (`users.enabled_features`). An admin has every feature without asking.
 */
export const APP_FEATURES = [
  {
    key: "ai",
    label: "AI assistants",
    description: "The assistant in Plans, Trading, Travel and Sports. Every message spends the app's API credit.",
  },
] as const;

export type AppFeature = (typeof APP_FEATURES)[number]["key"];

export const APP_FEATURE_KEYS = APP_FEATURES.map((f) => f.key) as [AppFeature, ...AppFeature[]];

export function isAppFeature(value: string): value is AppFeature {
  return APP_FEATURE_KEYS.includes(value as AppFeature);
}

/** Stored values read back: anything that is no longer a feature is dropped. */
export function parseEnabledFeatures(value: readonly string[] | null | undefined): AppFeature[] {
  return (value ?? []).filter(isAppFeature);
}
