import { beforeEach, describe, expect, it, vi } from "vitest";

const getAiSettingsCached = vi.fn();
vi.mock("@/lib/services/ai-service", () => ({ getAiSettingsCached: () => getAiSettingsCached() }));
vi.mock("@/lib/utils/request-today", () => ({ getRequestTodayIso: async () => "2026-10-19" }));
vi.mock("@/components/portal/ai-key-expiry-notice", () => ({ AiKeyExpiryNotice: () => null }));

import { AiKeyExpiryGate } from "./ai-key-expiry-gate";

beforeEach(() => getAiSettingsCached.mockReset());

describe("AiKeyExpiryGate", () => {
  it("renders nothing without a date, or while the date is far off", async () => {
    getAiSettingsCached.mockResolvedValue({ apiKeyExpiresOn: null });
    expect(await AiKeyExpiryGate()).toBeNull();
    getAiSettingsCached.mockResolvedValue({ apiKeyExpiresOn: "2027-10-19" });
    expect(await AiKeyExpiryGate()).toBeNull();
  });

  it("hands the notice the date and its warning when one is due", async () => {
    getAiSettingsCached.mockResolvedValue({ apiKeyExpiresOn: "2026-10-24" });
    const notice = await AiKeyExpiryGate();
    expect(notice?.props).toMatchObject({
      expiresOn: "2026-10-24",
      warning: { stage: expect.stringContaining("2026-10-24") },
    });
  });
});
