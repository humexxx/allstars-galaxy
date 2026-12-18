"use server";

import { revalidatePath } from "next/cache";

import { safe, type ActionResult } from "@/lib/actions/safe";
import { requireModuleContext } from "@/lib/services/module-access-service";
import {
  addVideoPackChannel,
  createVideoPack,
  deleteVideoPack,
  removeVideoPackChannel,
  subscribeToVideoPack,
  unsubscribeFromVideoPack,
  updateVideoPack,
} from "@/lib/services/video-packs-service";
import { idSchema } from "@/schemas/common";
import {
  addVideoChannelSchema,
  removeVideoChannelSchema,
  videoPackSchema,
  type AddVideoChannelData,
  type RemoveVideoChannelData,
  type VideoPackInput,
} from "@/schemas/videos";
import type { VideoChannel } from "@/types/videos";

const PAGE = "/portal/entertainment/videos";
const NOT_FOUND = "Pack not found";

export async function createVideoPackAction(input: VideoPackInput): Promise<ActionResult<{ id: string }>> {
  return safe("videos", async () => {
    const ctx = await requireModuleContext("videos");
    const parsed = videoPackSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    const pack = await createVideoPack(ctx.effectiveUserId, parsed.data);
    revalidatePath(PAGE);
    return { success: true, data: pack };
  });
}

export async function updateVideoPackAction(id: string, input: VideoPackInput): Promise<ActionResult> {
  return safe("videos", async () => {
    const ctx = await requireModuleContext("videos");
    if (!idSchema.safeParse(id).success) return { success: false, error: NOT_FOUND };
    const parsed = videoPackSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    await updateVideoPack(id, ctx.effectiveUserId, parsed.data);
    revalidatePath(PAGE);
    return { success: true };
  });
}

export async function deleteVideoPackAction(id: string): Promise<ActionResult> {
  return safe("videos", async () => {
    const ctx = await requireModuleContext("videos");
    if (!idSchema.safeParse(id).success) return { success: false, error: NOT_FOUND };
    await deleteVideoPack(id, ctx.effectiveUserId);
    revalidatePath(PAGE);
    return { success: true };
  });
}

export async function addVideoChannelAction(input: AddVideoChannelData): Promise<ActionResult<VideoChannel>> {
  return safe("videos", async () => {
    const ctx = await requireModuleContext("videos");
    const parsed = addVideoChannelSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    const channel = await addVideoPackChannel(parsed.data.packId, ctx.effectiveUserId, parsed.data.channel);
    revalidatePath(PAGE);
    return { success: true, data: channel };
  });
}

export async function removeVideoChannelAction(input: RemoveVideoChannelData): Promise<ActionResult> {
  return safe("videos", async () => {
    const ctx = await requireModuleContext("videos");
    const parsed = removeVideoChannelSchema.safeParse(input);
    if (!parsed.success) return { success: false, error: parsed.error.issues[0].message };
    await removeVideoPackChannel(parsed.data.packId, ctx.effectiveUserId, parsed.data.channelId);
    revalidatePath(PAGE);
    return { success: true };
  });
}

export async function subscribeToVideoPackAction(id: string): Promise<ActionResult> {
  return safe("videos", async () => {
    const ctx = await requireModuleContext("videos");
    if (!idSchema.safeParse(id).success) return { success: false, error: NOT_FOUND };
    await subscribeToVideoPack(id, ctx.effectiveUserId);
    revalidatePath(PAGE);
    return { success: true };
  });
}

export async function unsubscribeFromVideoPackAction(id: string): Promise<ActionResult> {
  return safe("videos", async () => {
    const ctx = await requireModuleContext("videos");
    if (!idSchema.safeParse(id).success) return { success: false, error: NOT_FOUND };
    await unsubscribeFromVideoPack(id, ctx.effectiveUserId);
    revalidatePath(PAGE);
    return { success: true };
  });
}
