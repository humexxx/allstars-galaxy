import { z } from "zod";

import { idSchema } from "./common";

export const videoPackSchema = z.object({
  name: z.string().trim().min(1, "Give the pack a name").max(60, "Keep the name under 60 characters"),
  description: z
    .string()
    .trim()
    .max(200, "Keep the description under 200 characters")
    .nullish()
    .transform((value) => value || null),
  isShared: z.boolean().default(false),
});
export type VideoPackData = z.infer<typeof videoPackSchema>;
export type VideoPackInput = z.input<typeof videoPackSchema>;

export const addVideoChannelSchema = z.object({
  packId: idSchema,
  /** A channel's address, its @handle or its id, as the reader pasted it. */
  channel: z.string().trim().min(2, "Paste the channel's link or @handle").max(200, "That is too long for a channel link"),
});
export type AddVideoChannelData = z.infer<typeof addVideoChannelSchema>;

export const addPackVideoSchema = z.object({
  packId: idSchema,
  /** A video's address on YouTube, as the reader pasted it. */
  video: z.string().trim().min(8, "Paste the video's link").max(300, "That is too long for a video link"),
});
export type AddPackVideoData = z.infer<typeof addPackVideoSchema>;

export const removePackVideoSchema = z.object({
  packId: idSchema,
  videoId: z.string().regex(/^[\w-]{11}$/, "Video not found"),
});
export type RemovePackVideoData = z.infer<typeof removePackVideoSchema>;

export const removeVideoChannelSchema = z.object({
  packId: idSchema,
  channelId: z.string().regex(/^UC[\w-]{22}$/, "Channel not found"),
});
export type RemoveVideoChannelData = z.infer<typeof removeVideoChannelSchema>;
