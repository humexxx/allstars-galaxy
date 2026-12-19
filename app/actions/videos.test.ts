import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/services/module-access-service", () => ({
  requireModuleContext: vi.fn(),
}));

vi.mock("@/lib/services/video-packs-service", () => ({
  addVideoPackChannel: vi.fn(),
  addVideoPackVideo: vi.fn(),
  createVideoPack: vi.fn(),
  deleteVideoPack: vi.fn(),
  removeVideoPackChannel: vi.fn(),
  removeVideoPackVideo: vi.fn(),
  subscribeToVideoPack: vi.fn(),
  unsubscribeFromVideoPack: vi.fn(),
  updateVideoPack: vi.fn(),
}));

import { revalidatePath } from "next/cache";

import { Refusal } from "@/lib/errors/refusal";
import { requireModuleContext } from "@/lib/services/module-access-service";
import {
  addVideoPackChannel,
  addVideoPackVideo,
  createVideoPack,
  deleteVideoPack,
  removeVideoPackChannel,
  removeVideoPackVideo,
  subscribeToVideoPack,
  unsubscribeFromVideoPack,
  updateVideoPack,
} from "@/lib/services/video-packs-service";

import {
  addPackVideoAction,
  addVideoChannelAction,
  createVideoPackAction,
  deleteVideoPackAction,
  removePackVideoAction,
  removeVideoChannelAction,
  subscribeToVideoPackAction,
  unsubscribeFromVideoPackAction,
  updateVideoPackAction,
} from "./videos";

const REAL_USER = "00000000-0000-4000-8000-000000000001";
// The account an admin is acting as: every service call must carry this one.
const EFFECTIVE_USER = "00000000-0000-4000-8000-000000000002";
const PACK = "11111111-1111-4111-8111-111111111111";
const CHANNEL = "UCsBjURrPoezykLs9EqgamOA";
const VIDEO = "dQw4w9WgXcQ";
const VIDEO_LINK = `https://youtu.be/${VIDEO}`;
const PAGE = "/portal/entertainment/videos";

const services = [
  addVideoPackChannel,
  addVideoPackVideo,
  createVideoPack,
  deleteVideoPack,
  removeVideoPackChannel,
  removeVideoPackVideo,
  subscribeToVideoPack,
  unsubscribeFromVideoPack,
  updateVideoPack,
];

function expectNothingDone(): void {
  for (const service of services) expect(service).not.toHaveBeenCalled();
  expect(revalidatePath).not.toHaveBeenCalled();
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(requireModuleContext).mockResolvedValue({
    realUser: { id: REAL_USER } as never,
    realRole: "admin",
    impersonatedUser: { id: EFFECTIVE_USER } as never,
    effectiveUserId: EFFECTIVE_USER,
    isImpersonating: true,
  });
});

const validCalls: [string, () => Promise<{ success: boolean }>][] = [
  ["createVideoPackAction", () => createVideoPackAction({ name: "Dev" })],
  ["updateVideoPackAction", () => updateVideoPackAction(PACK, { name: "Dev" })],
  ["deleteVideoPackAction", () => deleteVideoPackAction(PACK)],
  ["addVideoChannelAction", () => addVideoChannelAction({ packId: PACK, channel: "@fireship" })],
  ["removeVideoChannelAction", () => removeVideoChannelAction({ packId: PACK, channelId: CHANNEL })],
  ["addPackVideoAction", () => addPackVideoAction({ packId: PACK, video: VIDEO_LINK })],
  ["removePackVideoAction", () => removePackVideoAction({ packId: PACK, videoId: VIDEO })],
  ["subscribeToVideoPackAction", () => subscribeToVideoPackAction(PACK)],
  ["unsubscribeFromVideoPackAction", () => unsubscribeFromVideoPackAction(PACK)],
];

describe("the videos module gate", () => {
  it.each(validCalls)("%s asks for the videos module", async (_name, call) => {
    vi.mocked(createVideoPack).mockResolvedValue({ id: PACK });

    await expect(call()).resolves.toMatchObject({ success: true });

    expect(requireModuleContext).toHaveBeenCalledTimes(1);
    expect(requireModuleContext).toHaveBeenCalledWith("videos");
  });

  it.each(validCalls)("%s does nothing for an account the gate refuses", async (_name, call) => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(requireModuleContext).mockRejectedValue(new Error("Module disabled"));

    await expect(call()).resolves.toEqual({ success: false, error: "Action failed" });

    expectNothingDone();
    quiet.mockRestore();
  });

  // Bad input must not be an answer an account without the module can get.
  it.each<[string, () => Promise<unknown>]>([
    ["createVideoPackAction", () => createVideoPackAction({ name: "" })],
    ["updateVideoPackAction", () => updateVideoPackAction("nope", { name: "Dev" })],
    ["deleteVideoPackAction", () => deleteVideoPackAction("nope")],
    ["addVideoChannelAction", () => addVideoChannelAction({ packId: PACK, channel: "" })],
    ["removeVideoChannelAction", () => removeVideoChannelAction({ packId: PACK, channelId: "nope" })],
    ["addPackVideoAction", () => addPackVideoAction({ packId: PACK, video: "" })],
    ["removePackVideoAction", () => removePackVideoAction({ packId: PACK, videoId: "nope" })],
    ["subscribeToVideoPackAction", () => subscribeToVideoPackAction("nope")],
    ["unsubscribeFromVideoPackAction", () => unsubscribeFromVideoPackAction("nope")],
  ])("%s checks the gate before it reads its input", async (_name, call) => {
    await call();

    expect(requireModuleContext).toHaveBeenCalledWith("videos");
  });
});

describe("createVideoPackAction", () => {
  it("creates the pack for the effective account and revalidates the page", async () => {
    vi.mocked(createVideoPack).mockResolvedValue({ id: PACK });

    const result = await createVideoPackAction({ name: "  Dev  ", description: "", isShared: true });

    expect(result).toEqual({ success: true, data: { id: PACK } });
    expect(createVideoPack).toHaveBeenCalledWith(EFFECTIVE_USER, { name: "Dev", description: null, isShared: true });
    expect(revalidatePath).toHaveBeenCalledWith(PAGE);
  });

  it("keeps a new pack private unless it is asked to be shared", async () => {
    vi.mocked(createVideoPack).mockResolvedValue({ id: PACK });

    await createVideoPackAction({ name: "Dev" });

    expect(createVideoPack).toHaveBeenCalledWith(EFFECTIVE_USER, { name: "Dev", description: null, isShared: false });
  });

  it("returns the schema's message for a blank name", async () => {
    await expect(createVideoPackAction({ name: "   " })).resolves.toEqual({
      success: false,
      error: "Give the pack a name",
    });
    expectNothingDone();
  });

  it("returns the schema's message for a name past 60 characters", async () => {
    await expect(createVideoPackAction({ name: "x".repeat(61) })).resolves.toEqual({
      success: false,
      error: "Keep the name under 60 characters",
    });
    expectNothingDone();
  });

  it("hands the service's refusal to the reader and does not revalidate", async () => {
    vi.mocked(createVideoPack).mockRejectedValue(new Refusal("You can have up to 12 packs. Remove one to add another."));

    await expect(createVideoPackAction({ name: "Dev" })).resolves.toEqual({
      success: false,
      error: "You can have up to 12 packs. Remove one to add another.",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("hides any other failure behind 'Action failed'", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(createVideoPack).mockRejectedValue(new Error('duplicate key value violates "video_packs_pkey"'));

    await expect(createVideoPackAction({ name: "Dev" })).resolves.toEqual({ success: false, error: "Action failed" });
    quiet.mockRestore();
  });
});

describe("updateVideoPackAction", () => {
  it("updates the pack as the effective account and revalidates the page", async () => {
    const result = await updateVideoPackAction(PACK, { name: "Dev", description: " Daily ", isShared: true });

    expect(result).toEqual({ success: true });
    expect(updateVideoPack).toHaveBeenCalledWith(PACK, EFFECTIVE_USER, {
      name: "Dev",
      description: "Daily",
      isShared: true,
    });
    expect(revalidatePath).toHaveBeenCalledWith(PAGE);
  });

  it("answers 'Pack not found' to an id that is not one", async () => {
    await expect(updateVideoPackAction("1 OR 1=1", { name: "Dev" })).resolves.toEqual({
      success: false,
      error: "Pack not found",
    });
    expectNothingDone();
  });

  it("returns the schema's message for a description past 200 characters", async () => {
    await expect(updateVideoPackAction(PACK, { name: "Dev", description: "x".repeat(201) })).resolves.toEqual({
      success: false,
      error: "Keep the description under 200 characters",
    });
    expectNothingDone();
  });

  it("hands on the service's refusal of somebody else's pack", async () => {
    vi.mocked(updateVideoPack).mockRejectedValue(new Refusal("Pack not found"));

    await expect(updateVideoPackAction(PACK, { name: "Dev" })).resolves.toEqual({
      success: false,
      error: "Pack not found",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("deleteVideoPackAction", () => {
  it("deletes the pack as the effective account and revalidates the page", async () => {
    await expect(deleteVideoPackAction(PACK)).resolves.toEqual({ success: true });

    expect(deleteVideoPack).toHaveBeenCalledWith(PACK, EFFECTIVE_USER);
    expect(revalidatePath).toHaveBeenCalledWith(PAGE);
  });

  it("answers 'Pack not found' to an id that is not one", async () => {
    await expect(deleteVideoPackAction("")).resolves.toEqual({ success: false, error: "Pack not found" });
    expectNothingDone();
  });
});

describe("addVideoChannelAction", () => {
  it("adds the pasted channel as the effective account and returns what YouTube resolved", async () => {
    const channel = { channelId: CHANNEL, title: "Fireship", handle: "@fireship", avatarUrl: null };
    vi.mocked(addVideoPackChannel).mockResolvedValue(channel);

    const result = await addVideoChannelAction({ packId: PACK, channel: "  youtube.com/@fireship  " });

    expect(result).toEqual({ success: true, data: channel });
    expect(addVideoPackChannel).toHaveBeenCalledWith(PACK, EFFECTIVE_USER, "youtube.com/@fireship");
    expect(revalidatePath).toHaveBeenCalledWith(PAGE);
  });

  it("returns the schema's message when nothing was pasted", async () => {
    await expect(addVideoChannelAction({ packId: PACK, channel: " " })).resolves.toEqual({
      success: false,
      error: "Paste the channel's link or @handle",
    });
    expectNothingDone();
  });

  it("returns the schema's message for a link past 200 characters", async () => {
    await expect(addVideoChannelAction({ packId: PACK, channel: `@${"x".repeat(200)}` })).resolves.toEqual({
      success: false,
      error: "That is too long for a channel link",
    });
    expectNothingDone();
  });

  it("refuses a pack id that is not one before reaching the service", async () => {
    const result = await addVideoChannelAction({ packId: "nope", channel: "@fireship" });

    expect(result.success).toBe(false);
    expectNothingDone();
  });

  it("hands on the refusal of a channel YouTube does not have", async () => {
    vi.mocked(addVideoPackChannel).mockRejectedValue(new Refusal("YouTube has no channel there."));

    await expect(addVideoChannelAction({ packId: PACK, channel: "@nobody" })).resolves.toEqual({
      success: false,
      error: "YouTube has no channel there.",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("removeVideoChannelAction", () => {
  it("removes the channel as the effective account and revalidates the page", async () => {
    await expect(removeVideoChannelAction({ packId: PACK, channelId: CHANNEL })).resolves.toEqual({ success: true });

    expect(removeVideoPackChannel).toHaveBeenCalledWith(PACK, EFFECTIVE_USER, CHANNEL);
    expect(revalidatePath).toHaveBeenCalledWith(PAGE);
  });

  it("returns the schema's message for a channel id that is not one", async () => {
    await expect(removeVideoChannelAction({ packId: PACK, channelId: "fireship" })).resolves.toEqual({
      success: false,
      error: "Channel not found",
    });
    expectNothingDone();
  });

  it("refuses a pack id that is not one before reaching the service", async () => {
    const result = await removeVideoChannelAction({ packId: "nope", channelId: CHANNEL });

    expect(result.success).toBe(false);
    expectNothingDone();
  });
});

describe("addPackVideoAction", () => {
  it("adds the pasted video as the effective account and returns the title YouTube gave", async () => {
    vi.mocked(addVideoPackVideo).mockResolvedValue({ title: "100 seconds of tests" });

    const result = await addPackVideoAction({ packId: PACK, video: `  ${VIDEO_LINK}  ` });

    expect(result).toEqual({ success: true, data: { title: "100 seconds of tests" } });
    expect(addVideoPackVideo).toHaveBeenCalledTimes(1);
    expect(addVideoPackVideo).toHaveBeenCalledWith(PACK, EFFECTIVE_USER, VIDEO_LINK);
    expect(revalidatePath).toHaveBeenCalledWith(PAGE);
  });

  it("returns the schema's message when nothing was pasted", async () => {
    await expect(addPackVideoAction({ packId: PACK, video: " " })).resolves.toEqual({
      success: false,
      error: "Paste the video's link",
    });
    expectNothingDone();
  });

  it("returns the schema's message for a link past 300 characters", async () => {
    await expect(addPackVideoAction({ packId: PACK, video: VIDEO_LINK.padEnd(301, "x") })).resolves.toEqual({
      success: false,
      error: "That is too long for a video link",
    });
    expectNothingDone();
  });

  it("refuses a pack id that is not one before reaching the service", async () => {
    const result = await addPackVideoAction({ packId: "nope", video: VIDEO_LINK });

    expect(result.success).toBe(false);
    expectNothingDone();
  });

  it.each([
    "Pack not found",
    "That video is already in this pack",
    "YouTube has no public video there. Check the link.",
  ])("hands on the service's refusal '%s' and does not revalidate", async (message) => {
    vi.mocked(addVideoPackVideo).mockRejectedValue(new Refusal(message));

    await expect(addPackVideoAction({ packId: PACK, video: VIDEO_LINK })).resolves.toEqual({
      success: false,
      error: message,
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("hides any other failure behind 'Action failed'", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.mocked(addVideoPackVideo).mockRejectedValue(new Error('violates "video_pack_videos_pack_id_fkey"'));

    await expect(addPackVideoAction({ packId: PACK, video: VIDEO_LINK })).resolves.toEqual({
      success: false,
      error: "Action failed",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
    quiet.mockRestore();
  });
});

describe("removePackVideoAction", () => {
  it("removes the video as the effective account and revalidates the page", async () => {
    await expect(removePackVideoAction({ packId: PACK, videoId: VIDEO })).resolves.toEqual({ success: true });

    expect(removeVideoPackVideo).toHaveBeenCalledTimes(1);
    expect(removeVideoPackVideo).toHaveBeenCalledWith(PACK, EFFECTIVE_USER, VIDEO);
    expect(revalidatePath).toHaveBeenCalledWith(PAGE);
  });

  it("returns the schema's message for a video id that is not one", async () => {
    await expect(removePackVideoAction({ packId: PACK, videoId: VIDEO_LINK })).resolves.toEqual({
      success: false,
      error: "Video not found",
    });
    expectNothingDone();
  });

  it("refuses a pack id that is not one before reaching the service", async () => {
    const result = await removePackVideoAction({ packId: "nope", videoId: VIDEO });

    expect(result.success).toBe(false);
    expectNothingDone();
  });

  it("hands on the service's refusal of somebody else's pack", async () => {
    vi.mocked(removeVideoPackVideo).mockRejectedValue(new Refusal("Pack not found"));

    await expect(removePackVideoAction({ packId: PACK, videoId: VIDEO })).resolves.toEqual({
      success: false,
      error: "Pack not found",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("subscribeToVideoPackAction", () => {
  it("subscribes the effective account and revalidates the page", async () => {
    await expect(subscribeToVideoPackAction(PACK)).resolves.toEqual({ success: true });

    expect(subscribeToVideoPack).toHaveBeenCalledWith(PACK, EFFECTIVE_USER);
    expect(revalidatePath).toHaveBeenCalledWith(PAGE);
  });

  it("answers 'Pack not found' to an id that is not one", async () => {
    await expect(subscribeToVideoPackAction("nope")).resolves.toEqual({ success: false, error: "Pack not found" });
    expectNothingDone();
  });

  it("hands on the refusal of a pack that is not shared", async () => {
    vi.mocked(subscribeToVideoPack).mockRejectedValue(new Refusal("Pack not found"));

    await expect(subscribeToVideoPackAction(PACK)).resolves.toEqual({ success: false, error: "Pack not found" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("unsubscribeFromVideoPackAction", () => {
  it("unsubscribes the effective account and revalidates the page", async () => {
    await expect(unsubscribeFromVideoPackAction(PACK)).resolves.toEqual({ success: true });

    expect(unsubscribeFromVideoPack).toHaveBeenCalledWith(PACK, EFFECTIVE_USER);
    expect(revalidatePath).toHaveBeenCalledWith(PAGE);
  });

  it("answers 'Pack not found' to an id that is not one", async () => {
    await expect(unsubscribeFromVideoPackAction("nope")).resolves.toEqual({ success: false, error: "Pack not found" });
    expectNothingDone();
  });
});
