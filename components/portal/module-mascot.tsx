import type { ReactElement } from "react";

import { ContextAvatar, type ContextAvatarProps } from "@/components/portal/context-avatar";
import { PageMascot } from "@/components/portal/page-mascot";
import { getEffectiveContext } from "@/lib/services/impersonation";
import { getUserPreferences } from "@/lib/services/user-preferences-service";

/**
 * The module mascot for whoever is signed in, drawn as the character they
 * picked, or nothing when they turned it off. Reads the preference itself, so mount it inside a `<Suspense
 * fallback={null}>` after the page content and the page never waits on it.
 */
export async function ModuleMascot(props: ContextAvatarProps): Promise<ReactElement | null> {
  const ctx = await getEffectiveContext();
  if (!ctx) return null;
  const { showContextAvatar, mascotCharacter } = await getUserPreferences(ctx.effectiveUserId);
  return showContextAvatar ? <PageMascot><ContextAvatar {...props} character={mascotCharacter} /></PageMascot> : null;
}
