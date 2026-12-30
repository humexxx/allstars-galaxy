import { isValidElement, type ReactElement, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

import type { NewsStory } from "@/types/sports";

vi.mock("./news-rail-track", () => ({ NewsRailTrack: () => null }));
vi.mock("./story-parts", () => ({ StoryLink: () => null, StoryImage: () => null, StoryFoot: () => null }));

import type { MatchTimeFormat } from "./match-time";
import { NewsRail } from "./news-rail";

const STORY: NewsStory = {
  id: "1",
  headline: "Pacers win in overtime",
  description: "A long standfirst.",
  href: "https://www.espn.com/nba/1",
  external: true,
  image: { url: "https://a.espncdn.com/photo/1.jpg", alt: "A long caption" },
  at: "2026-12-28T04:00:00Z",
  kind: "story",
  about: ["Indiana Pacers"],
};

describe("NewsRail", () => {
  it("hands its client parts only what a card draws", () => {
    const rail = NewsRail({
      sport: "NBA",
      stories: [STORY],
      format: { shortDay: () => "Dec 28" } as unknown as MatchTimeFormat,
    }) as ReactElement<{ children: ReactNode }>;

    const [card] = rail.props.children as ReactNode[];
    if (!isValidElement<{ story: NewsStory }>(card)) throw new Error("no card");
    expect(card.props.story).toEqual({ ...STORY, description: null, about: [], image: { url: STORY.image!.url } });
  });
});
