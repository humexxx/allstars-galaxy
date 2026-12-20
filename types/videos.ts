/** A YouTube channel in a pack. */
export type VideoChannel = {
  /** YouTube's id for the channel ("UC…"). */
  channelId: string;
  title: string;
  /** "@fireship", when the channel has one. */
  handle: string | null;
  avatarUrl: string | null;
};

/** How a pack relates to the account looking at it. */
export type VideoPackRole = "owner" | "subscriber" | "none";

export type VideoPack = {
  id: string;
  name: string;
  description: string | null;
  /** Other accounts may find it and subscribe. */
  isShared: boolean;
  role: VideoPackRole;
  /** Who made it; null on the owner's own packs. */
  ownerName: string | null;
  subscribers: number;
  channels: VideoChannel[];
  /** Single videos its owner added by hand, newest addition first. */
  videos: PackVideo[];
};

/** One video put in a pack by hand, as opposed to arriving from a channel. */
export type PackVideo = {
  /** YouTube's id. */
  videoId: string;
  title: string;
  channelTitle: string;
  isShort: boolean;
  /** ISO instant it was added to the pack: its date in the feed. */
  addedAt: string;
};

export type Video = {
  /** YouTube's id, which its player and its address are built from. */
  id: string;
  title: string;
  /** Null for a video added by hand: YouTube names its channel but not the channel's id. */
  channelId: string | null;
  channelTitle: string;
  /** ISO instant the video entered the feed: when its channel uploaded it, or when it was added to a pack by hand. */
  publishedAt: string;
  thumbnailUrl: string;
  /** A YouTube Short: vertical, under three minutes. */
  isShort: boolean;
  /** Added to a pack by hand, so `publishedAt` is the day it was added. */
  saved: boolean;
  /** The reader's packs it shows in: its channel's, and any it was added to by hand. */
  packIds: string[];
};

/** Everything the Videos page shows. */
export type VideosOverview = {
  /** The reader's own packs, then the ones subscribed to. */
  packs: VideoPack[];
  /** Shared by others and not subscribed to yet. */
  discover: VideoPack[];
  /** Newest first, across every pack. */
  videos: Video[];
  /** Channels whose list did not load this time. */
  unavailable: string[];
};

/** The dashboard card: the newest full videos and how many are today's. */
export type DashboardVideos = {
  videos: Video[];
  newToday: number;
};
