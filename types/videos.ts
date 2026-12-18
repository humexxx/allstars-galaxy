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
};

export type Video = {
  /** YouTube's id, which its player and its address are built from. */
  id: string;
  title: string;
  channelId: string;
  channelTitle: string;
  /** ISO instant. */
  publishedAt: string;
  thumbnailUrl: string;
  /** A YouTube Short: vertical, under three minutes. */
  isShort: boolean;
  /** The reader's packs this video's channel is in. */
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
