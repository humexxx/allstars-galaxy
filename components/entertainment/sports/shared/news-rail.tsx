import { Eyebrow, Text } from "@/components/ui/typography";
import type { NewsStory } from "@/types/sports";

import type { MatchTimeFormat } from "./match-time";
import { NewsRailTrack } from "./news-rail-track";
import { StoryFoot, StoryImage, StoryLink } from "./story-parts";

// The focus ring is an overlay: an inset ring on the card is painted under its
// picture, and the rail would clip an outer one.
const CARD =
  "group relative flex w-44 shrink-0 snap-start flex-col gap-2 rounded-md focus-visible:outline-hidden focus-visible:after:pointer-events-none focus-visible:after:absolute focus-visible:after:inset-0 focus-visible:after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring focus-visible:after:ring-inset";

/** What a card draws: the parts below are client components, so anything more is sent for nothing. */
function drawn(story: NewsStory): NewsStory {
  return { ...story, description: null, about: [], image: story.image && { url: story.image.url } };
}

/**
 * A dashboard card's "Latest news": a rail of small cards, picture over
 * headline. Scroll-snap rather than a carousel library — the card is narrow,
 * a swipe is the gesture people already use here, and it adds no
 * dependency. It steps on by itself (`NewsRailTrack`). A story opens on our own page (F1's wire) or at the source in
 * a new tab (ESPN's).
 */
export function NewsRail({
  sport,
  stories,
  format,
}: {
  /** Names the region: "NBA news". */
  sport: string;
  stories: NewsStory[];
  format: MatchTimeFormat;
}): React.ReactElement | null {
  if (stories.length === 0) return null;
  return (
    <NewsRailTrack
      label={`${sport} news`}
      heading={
        <Eyebrow size="sm" asChild>
          <h3>Latest news</h3>
        </Eyebrow>
      }
    >
      {stories.map(drawn).map((story) => (
        <StoryLink key={story.id} story={story} className={CARD}>
          <StoryImage story={story} sizes="176px" className="aspect-video w-full rounded-md" />
          <Text as="span" variant="small" weight="medium" className="line-clamp-3 leading-snug text-foreground group-hover:underline">
            {story.headline}
          </Text>
          <StoryFoot story={story} day={format.shortDay(story.at)} />
        </StoryLink>
      ))}
    </NewsRailTrack>
  );
}
