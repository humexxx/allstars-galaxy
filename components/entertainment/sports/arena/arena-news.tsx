"use client";

import type { NewsStory } from "@/types/sports";

import { NewsList } from "../shared/news-list";

/** The stories newest first, led by the newest that is an article rather than a clip. */
export function ArenaNews({ stories }: { stories: NewsStory[] }): React.ReactElement {
  const lead = stories.find((story) => story.kind === "story") ?? null;
  return <NewsList lead={lead} items={stories.filter((story) => story !== lead)} />;
}
