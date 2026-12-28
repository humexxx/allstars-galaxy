import { AiKeyExpiryNotice } from "@/components/portal/ai-key-expiry-notice";
import { keyExpiryWarning } from "@/lib/ai/key-expiry";
import { getAiSettingsCached } from "@/lib/services/ai-service";
import { getRequestTodayIso } from "@/lib/utils/request-today";

/**
 * The key-expiry reminder an admin is due, if any. It reads the database, so
 * the layout renders it in its own Suspense boundary instead of awaiting it:
 * awaited there, every portal page's first byte waited for it.
 */
export async function AiKeyExpiryGate(): Promise<React.ReactElement | null> {
  const [{ apiKeyExpiresOn }, today] = await Promise.all([getAiSettingsCached(), getRequestTodayIso()]);
  const warning = keyExpiryWarning(apiKeyExpiresOn, today);
  if (!warning || !apiKeyExpiresOn) return null;
  return <AiKeyExpiryNotice warning={warning} expiresOn={apiKeyExpiresOn} />;
}
